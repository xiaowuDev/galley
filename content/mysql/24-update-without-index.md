运营改一个商品的标签，语句只影响了一行。另一位同事改另一件商品，却一直在等。看 SQL，两个商品的主键都不同，怎么还会碰在一起？

这次我在隔离的 MySQL 8.4.11 实例里做了一个实验。引擎是 InnoDB，隔离级别是 REPEATABLE READ。下面的表、数据和结果用于说明这组条件下的行为，其他版本、索引、执行计划和数据分布可能得到不同锁范围。

## 先建一张没有 sku 索引的表

```sql
CREATE TABLE lab_catalog (
  id BIGINT PRIMARY KEY,
  sku VARCHAR(20) NOT NULL,
  label VARCHAR(20) NOT NULL
) ENGINE=InnoDB;

INSERT INTO lab_catalog VALUES
  (1, 'a', 'old'),
  (2, 'b', 'old'),
  (3, 'c', 'old');
```

会话 A 按 sku 更新，保持事务打开。

```sql
SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ;
START TRANSACTION;
UPDATE lab_catalog SET label = 'new' WHERE sku = 'b';
-- 匹配 id = 2。暂时不要提交。
```

会话 B 更新另一行。

```sql
UPDATE lab_catalog SET label = 'other' WHERE id = 1;
-- 本次实验中等待
```

A 的条件只匹配 id 2，B 改的是 id 1。可 A 没有可供 sku 定位的索引，执行时需要扫描。锁定写操作涉及扫描到的索引记录，受影响行数并不等同于扫描或锁定的记录数。

```mermaid
sequenceDiagram
  participant A as 会话 A
  participant DB as InnoDB
  participant B as 会话 B
  A->>DB: 开始事务，按无索引 sku 更新
  DB-->>A: 更新 id 2，事务未结束
  B->>DB: 更新 id 1
  Note over B,DB: 本次实验中等待
  A->>DB: ROLLBACK
  DB-->>B: 继续执行
```

## 看见的是哪些锁

在第三个会话中检查。

```sql
SELECT INDEX_NAME, LOCK_TYPE, LOCK_MODE, LOCK_STATUS, LOCK_DATA
FROM performance_schema.data_locks
WHERE OBJECT_SCHEMA = DATABASE()
  AND OBJECT_NAME = 'lab_catalog';
```

本次实验观察到一条表级 `IX` 意向锁，以及主键索引上多个 `RECORD` 锁，包含 id 1、2、3 和 supremum 伪记录。会话 B 等待后，A 回滚，B 随即继续。

这组结果表明，扫描范围造成了广泛阻塞。表级 `IX` 意向锁与「获得表级 X 锁」是不同信息。其他隔离级别下，不匹配记录的锁释放时机也可能不同，不能把这一组输出当成所有 UPDATE 的固定结论。

```mermaid
flowchart LR
  A["按 sku 更新"] --> B["没有可用 sku 索引"]
  B --> C["扫描主键索引记录"]
  C --> D["锁范围随扫描和隔离级别变化"]
  D --> E["其他事务可能等待"]
```

## 加上唯一索引再试

实验结束后，先确认两个会话的事务都已结束。示例数据里的 sku 唯一，因此可以添加唯一索引。

```sql
ALTER TABLE lab_catalog ADD UNIQUE KEY uk_sku (sku);
```

重新让 A 按 sku 更新 `b` 并保持事务打开，再让 B 更新 id 1。本次实验里，B 可以完成。A 的锁信息包括二级索引 `uk_sku` 上的 `X,REC_NOT_GAP` 和主键 id 2 上的 `X,REC_NOT_GAP`。

这里的结果建立在「唯一索引完整等值命中」和这组数据之上。加了索引不保证所有条件都只锁一条。非唯一索引、范围条件、缺失键和不同隔离级别可能涉及不同范围。索引选择也要通过实际执行计划确认。

```sql
EXPLAIN UPDATE lab_catalog
SET label = 'new'
WHERE sku = 'b';
```

## 排查时先还原等待关系

如果线上发现更新阻塞，先找正在等待的事务和持锁事务，记录 SQL、事务开始时间、隔离级别、索引和计划。可查询 Performance Schema 的 `data_locks` 与 `data_lock_waits`，同时排查长事务。

```mermaid
flowchart TD
  A["更新等待"] --> B["找到等待者与阻塞者"]
  B --> C["核对索引、条件和执行计划"]
  C --> D["核对隔离级别与事务时长"]
  D --> E["在隔离环境复现并调整"]
  E --> F["验证并发结果与写入成本"]
```

生产环境中，处理阻塞事务、建立索引或调整隔离级别都需要结合业务影响。索引会增加写入和存储成本，唯一约束还会改变允许的数据。先确认 sku 在业务上是否应该唯一，再决定具体改法。

[MySQL 8.4 手册 · 语句设置的锁](https://dev.mysql.com/doc/refman/8.4/en/innodb-locks-set.html) · [事务隔离级别](https://dev.mysql.com/doc/refman/8.4/en/innodb-transaction-isolation-levels.html) · [锁等待信息](https://dev.mysql.com/doc/refman/8.4/en/innodb-information-schema-understanding-innodb-locking.html)
