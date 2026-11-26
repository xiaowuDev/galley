数据中台有一条任务，完成后要把状态改成成功，再写一条结果记录。写完状态、还没写结果时服务崩了，系统该怎么办？事务把相关写入放在一个提交边界里，让它们一起提交或回滚。

## 两个人同时看一条记录

假设订单金额最初是 100。事务 A 先读一次，事务 B 把金额改成 120 并提交，A 再读一次，会看到多少？答案取决于隔离级别和读的方式。

```mermaid
sequenceDiagram
 participant A as 事务 A
 participant DB as InnoDB
 participant B as 事务 B
 A->>DB: BEGIN，普通 SELECT
 DB-->>A: 金额 100
 B->>DB: UPDATE 金额为 120
 B->>DB: COMMIT
 A->>DB: 再次普通 SELECT
 DB-->>A: RR 下沿用首次一致性读的视图
```

InnoDB 默认 REPEATABLE READ。普通一致性读通常复用事务中首次一致性读建立的 Read View。READ COMMITTED 下每次一致性读建立新视图。Read View 配合旧版本和 undo 信息判断哪些版本可见。事务自己的写入也能被自己看到。

`SELECT ... FOR UPDATE` 属于锁定读，读取的是当前可锁定的记录，行为与普通快照读不同。把两类读混在一起时，要考虑它们可能观察到不同状态。

## 幻读要看哪种读

幻读通常指同一条件再次读取时出现了之前不存在的行。在 InnoDB 的 REPEATABLE READ 下，普通一致性读依赖快照，锁定读和范围更新可通过适用的 next-key 锁阻止其他事务向锁定范围插入。普通读、当前读和事务自身写入混用时，不能一句「完全没有幻读」概括所有表现。

## 写入要有清楚的边界

```sql
START TRANSACTION;
UPDATE jobs SET status = 'DONE' WHERE id = 17 AND status = 'RUNNING';
INSERT INTO job_results (job_id, result_text) VALUES (17, 'ok');
COMMIT;
```

这里还需要应用检查 UPDATE 影响的行数，并按业务需要对结果表建立唯一约束。事务能保证这两条数据库写入的原子性，外部 HTTP 请求和消息投递需要另外设计可靠交付。

[MySQL 官方手册 · 隔离级别](https://dev.mysql.com/doc/refman/8.4/en/innodb-transaction-isolation-levels.html) · [一致性读](https://dev.mysql.com/doc/refman/8.4/en/innodb-consistent-read.html) · [锁定读](https://dev.mysql.com/doc/refman/8.4/en/innodb-locking-reads.html)
