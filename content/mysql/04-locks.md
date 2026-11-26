两个 Agent 同时领取同一项任务，数据库要怎么保证任务不会被两个人都领走？先看锁到底落在哪儿。

## 锁住的是索引记录

InnoDB 有共享锁与排他锁，也有表级意向锁。行锁实际上作用于索引记录。REPEATABLE READ 下，范围锁定读可能使用记录锁、间隙锁或 next-key 锁。锁的范围与隔离级别、索引、搜索条件和执行路径有关。

```mermaid
flowchart TD
 A["锁定读或 UPDATE"] --> B{"执行路径"}
 B -->|"唯一索引精确命中"| C["通常锁命中记录"]
 B -->|"范围扫描"| D["可能锁住记录及间隙"]
 B -->|"没有合适索引"| E["扫描更多索引记录，锁范围可能扩大"]
```

没有索引的 UPDATE 可能扫描并锁住大量记录，其他事务就会被阻塞。它不等同于每种情况下都取得了表级锁。READ COMMITTED 与 REPEATABLE READ 释放和间隙锁行为也不同，涉及唯一性和外键检查时还有例外。

```sql
START TRANSACTION;
SELECT id, status FROM jobs WHERE id = 17 FOR UPDATE;
-- 应用确认 status 为 PENDING 后，再执行更新
UPDATE jobs SET status = 'RUNNING' WHERE id = 17 AND status = 'PENDING';
COMMIT;
```

持有锁的事务需要检查任务当前状态。第一个事务提交后，第二个事务才能继续取得锁，并看到已经改变的状态。只有确认任务仍是 PENDING 才能领取，应用还应检查 UPDATE 影响的行数。实际系统通常还需要记录领取者，并处理领取后进程中断的情况。

## 互相等着就是死锁

事务 A 先锁任务 1 再请求任务 2。事务 B 恰好相反。两个事务彼此等待时，InnoDB 的死锁检测通常会选择一个事务回滚。应用需要识别失败并对完整事务做有限重试。

先统一访问顺序、缩短事务、检查索引，可以减少死锁。排查时用 `SHOW ENGINE INNODB STATUS` 查看最近的死锁，也可以查 Performance Schema 的 `data_locks` 和 `data_lock_waits`。记录锁和间隙锁的具体表现要在目标版本、隔离级别和实际索引下复现，删除操作也涉及记录和范围的相互作用。

[MySQL 官方手册 · 锁](https://dev.mysql.com/doc/refman/8.4/en/innodb-locking.html) · [死锁](https://dev.mysql.com/doc/refman/8.4/en/innodb-deadlocks.html)
