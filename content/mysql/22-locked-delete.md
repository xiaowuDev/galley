客服准备为一趟行程核对已报名的旅客。核对过程中，另一个操作员删除了一条报名记录。前者再次查询时，名单会不会少一个人？

这个问题先看第一次查名单时使用了什么语句。下面在独立的 MySQL 8.4.11 测试实例、InnoDB 和 REPEATABLE READ 下，用两会话观察。表和数据都是示例。

## 准备三条记录

```sql
CREATE TABLE seat_booking (
  id BIGINT PRIMARY KEY,
  trip_id BIGINT NOT NULL,
  KEY idx_trip (trip_id)
) ENGINE=InnoDB;

INSERT INTO seat_booking VALUES (10, 101), (20, 101), (30, 102);
```

会话 A 打开事务，锁定读取行程 101 的报名记录。

```sql
SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ;
START TRANSACTION;

SELECT id
FROM seat_booking
WHERE trip_id = 101
ORDER BY id
FOR UPDATE;
-- 返回 10、20。此时保持事务打开。
```

会话 B 删除已被 A 读取的 id 10。

```sql
DELETE FROM seat_booking WHERE id = 10;
-- 等待会话 A 释放锁
```

在本次测试中，B 等待。A 提交后，B 的删除完成。

```mermaid
sequenceDiagram
  participant A as 会话 A
  participant DB as InnoDB
  participant B as 会话 B
  A->>DB: 开始事务，锁定读取 trip_id 101
  DB-->>A: 返回 id 10、20
  B->>DB: 删除 id 10
  Note over B,DB: 等待 id 10 的不兼容锁
  A->>DB: COMMIT
  DB-->>B: 删除继续执行
```

A 在事务中锁定读取已经存在的记录。B 要删除同一记录，需要取得不兼容的锁，所以它等待。A 事务结束后，锁释放，B 才能继续。

## 从等待表里看证据

在第三个会话中，B 等待期间可以查看请求锁和阻塞锁。

```sql
SELECT
  requested.INDEX_NAME AS requesting_index,
  requested.LOCK_MODE AS requesting_mode,
  blocking.INDEX_NAME AS blocking_index,
  blocking.LOCK_MODE AS blocking_mode
FROM performance_schema.data_lock_waits AS waits
JOIN performance_schema.data_locks AS requested
  ON waits.REQUESTING_ENGINE_LOCK_ID = requested.ENGINE_LOCK_ID
JOIN performance_schema.data_locks AS blocking
  ON waits.BLOCKING_ENGINE_LOCK_ID = blocking.ENGINE_LOCK_ID;
```

本次隔离测试中，这一行显示双方都涉及 `PRIMARY` 索引上的 `X,REC_NOT_GAP`。实际结果可能随版本、数据、索引和执行计划变化。访问 Performance Schema 需要相应权限。

查询使用了 `trip_id` 二级索引。锁定读在实际执行时还可能涉及其他索引记录及范围锁。上面的等待关系只证明这个被阻塞的删除请求正在等哪把锁，不能据此推断事务持有的全部锁。

## 插入和删除分别看

锁定范围中的已有记录时，记录锁可阻止其他事务对受保护记录取得不兼容锁，删除也需要更新对应记录。

间隙锁保护索引记录之间的范围，在适用的 REPEATABLE READ 范围锁定读取中，可以阻止其他事务向受保护间隙插入。next-key 锁结合索引记录和相邻间隙。究竟有哪些锁、边界在哪里，要依据实际扫描路径和锁信息判断。

```mermaid
flowchart TD
  A["A 执行范围锁定读"] --> B["已扫描的相关记录"]
  A --> C["可能受保护的索引间隙"]
  B --> D["B 删除相关记录时可能等待"]
  C --> E["B 向相关间隙插入时可能等待"]
```

普通 SELECT 在 REPEATABLE READ 下通常使用一致性读视图。B 删除并提交后，A 再做普通一致性读仍可能看到旧版本。它通过可见性规则得到结果，不能由此推断 B 的删除被阻塞。

如果将两种读混用，普通读和锁定读可能观察到不同状态。业务中还要考虑事务本身的写入、约束和锁等待失败。检查锁时，先把「普通读还是锁定读」「索引是什么」「事务何时结束」写清楚。

[MySQL 8.4 手册 · InnoDB 锁](https://dev.mysql.com/doc/refman/8.4/en/innodb-locking.html) · [一致性读](https://dev.mysql.com/doc/refman/8.4/en/innodb-consistent-read.html) · [锁等待信息](https://dev.mysql.com/doc/refman/8.4/en/innodb-information-schema-understanding-innodb-locking.html)
