一次数据处理中台的任务领取，查询条件明明只写了 `score = 20`，为什么另一个事务插入 `score = 15` 也会等？

刚看到这种情况时，我习惯盯着 WHERE 条件看：15 不等于 20，按理说不应该有关联。后来把索引记录和实际锁信息放在一起看，才明白数据库保护的不一定只有已经存在、而且满足条件的那几行。

本文用一个测试库复现三件事：唯一键命中、唯一键未命中，以及非唯一索引等值查询。实验环境是 MySQL 8.4.11、InnoDB。锁的具体边界会受版本、隔离级别、数据和执行计划影响，下面的结果是这组数据的观察，不是一张可以套用到所有 SQL 的万能锁图。

## 准备一张任务表

```sql
CREATE TABLE lab_lock_range (
  id INT PRIMARY KEY,
  score INT NOT NULL,
  KEY idx_score (score)
) ENGINE=InnoDB;

INSERT INTO lab_lock_range VALUES
  (10, 10), (20, 20), (30, 20), (40, 40);
```

使用两个独立会话 A、B；观察锁时可以再开一个会话 C。A 每次实验都从新事务开始，结束后回滚；B 的测试插入也回滚，避免改变下一次实验的数据。

```sql
-- 会话 A
SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ;

-- 会话 B：为了让实验尽快结束，等待一秒后超时
SET SESSION innodb_lock_wait_timeout = 1;
```

生产环境不要直接照搬这组持锁实验。查看 `performance_schema` 需要相应权限，实验时也要确保连接的是测试库。

## 主键命中：锁住已有记录

```sql
-- 会话 A
START TRANSACTION;
SELECT * FROM lab_lock_range WHERE id = 20 FOR UPDATE;
```

A 保持事务打开。B 更新 id 30 可以继续；更新 id 20 会等待，在这次实验的配置下最终报锁等待超时。B 的每次测试都需要启动事务并在结束后回滚。

```sql
-- 会话 B，分别尝试，执行后各自 ROLLBACK
START TRANSACTION;
UPDATE lab_lock_range SET score = score WHERE id = 30;
ROLLBACK;

START TRANSACTION;
UPDATE lab_lock_range SET score = score WHERE id = 20;
-- 等待一秒后，可能收到 ERROR 1205
ROLLBACK;
```

会话 C 查看 A 持有的锁：

```sql
SELECT INDEX_NAME, LOCK_MODE, LOCK_DATA
FROM performance_schema.data_locks
WHERE OBJECT_SCHEMA = DATABASE()
  AND OBJECT_NAME = 'lab_lock_range'
  AND LOCK_TYPE = 'RECORD';
```

本次看到主键索引上 `X,REC_NOT_GAP`、`LOCK_DATA = 20`。这对应命中记录的排他记录锁。实验结束后 A 执行 `ROLLBACK` 释放锁。

## 主键不存在：锁的是插入位置

换一个事务，A 查一个不存在的主键 25。

```sql
-- 会话 A
START TRANSACTION;
SELECT * FROM lab_lock_range WHERE id = 25 FOR UPDATE;
-- 返回空结果，但事务保持打开
```

本次锁信息显示 `PRIMARY` 索引的 `X,GAP`，数据为 30；在已有主键 20、30 之间的插入位置被保护。B 尝试插入 id 25 会等待，而插入 id 5 能继续。

```sql
-- 会话 B：每次测试结束后回滚
START TRANSACTION;
INSERT INTO lab_lock_range VALUES (25, 25);
-- 本次等待并超时
ROLLBACK;

START TRANSACTION;
INSERT INTO lab_lock_range VALUES (5, 5);
-- 本次成功，随后回滚
ROLLBACK;
```

别忘了让 A 回滚。这里 `LOCK_DATA = 30` 不意味着查询找到了 id 30，也不是说 SQL 条件变成了 `id = 30`。它帮助我们定位锁与索引记录之间的关系。唯一索引等值查询命中与未命中，观察到的锁可以不同。

```mermaid
flowchart LR
  A[主键 10] --> B[主键 20]
  B --> G[待插入位置 25]
  G --> C[主键 30]
  C --> D[主键 40]
  Q[会话 A 锁定查询 id 25] --> G
  G --> W[会话 B 插入 25 等待]
```

## 非唯一索引：相同分数可能有多行

现在 A 按 `score` 查。为了让实验明确使用这棵索引，这里加了索引提示；正式系统应先结合实际数据和执行计划判断，不必照搬提示。

```sql
-- 会话 A
START TRANSACTION;
SELECT * FROM lab_lock_range FORCE INDEX (idx_score)
WHERE score = 20 FOR UPDATE;
```

本次在 `performance_schema.data_locks` 中，除了主键 20、30 上的记录锁，还看到 `idx_score` 的两个分数为 20 的记录，以及靠近分数 40 的间隙锁信息。

```sql
-- 会话 B
START TRANSACTION;
INSERT INTO lab_lock_range VALUES (25, 15);
-- REPEATABLE READ 下，本次测试等待并超时
ROLLBACK;
```

虽然 15 不满足 `score = 20`，它的索引位置落在本次锁保护的范围内，插入仍被挡住。尝试插入 `(50, 50)` 时，本次实验则可以继续。索引记录的排序还涉及主键，单看 `score` 一个数字不够描述所有并发边界。

```mermaid
sequenceDiagram
  participant A as 会话 A
  participant DB as InnoDB
  participant B as 会话 B
  A->>DB: RR 下按 idx_score 锁定查询 score 20
  DB-->>A: 返回两条记录，事务保持打开
  B->>DB: 插入 score 15
  Note over DB,B: 本次落在受保护的索引间隙
  DB-->>B: 等待，达到超时后报错
  A->>DB: 回滚，释放锁
```

## 换成 READ COMMITTED 再试

A 回滚后，把 A 的隔离级别改成 READ COMMITTED，再执行同样的锁定查询。此时 B 插入 `(25, 15)`，在本次实验中能继续。锁视图里的两个二级索引记录显示 `X,REC_NOT_GAP`，而不是前一个实验观察到的间隙锁组合。

```sql
-- 会话 A
SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED;
START TRANSACTION;
SELECT * FROM lab_lock_range FORCE INDEX (idx_score)
WHERE score = 20 FOR UPDATE;

-- 会话 B
START TRANSACTION;
INSERT INTO lab_lock_range VALUES (25, 15);
ROLLBACK;

-- 会话 A
ROLLBACK;
```

READ COMMITTED 通常不对普通搜索和索引扫描使用间隙锁，但重复键和外键检查等情况仍可能用到。它也会改变事务读取到的数据，不能只为了让这个插入不等待就直接修改生产隔离级别。

## 排查时先看什么

先确认事务什么时候开始、是否已经提交，再看等待语句使用了哪个索引、扫描了什么范围。接着结合 `performance_schema.data_locks` 和 `data_lock_waits`，找出持锁事务与等待事务。`EXPLAIN` 能帮助理解访问路径，但单靠它不能还原每一个锁。

如果两个任务不该互相干扰，可能需要调整索引或缩短事务；如果业务要求保护某个范围，则要先明确这个范围究竟是什么。遇到等待超时或死锁，调用方也要正确回滚，并根据业务设计重试和幂等。

[MySQL 8.4 手册 · 不同 SQL 设置的锁](https://dev.mysql.com/doc/refman/8.4/en/innodb-locks-set.html) · [隔离级别](https://dev.mysql.com/doc/refman/8.4/en/innodb-transaction-isolation-levels.html) · [data_locks](https://dev.mysql.com/doc/refman/8.4/en/performance-schema-data-locks-table.html)
