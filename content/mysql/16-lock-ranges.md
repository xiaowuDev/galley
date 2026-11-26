两个 Agent 同时想领取同一项任务，系统应该让谁成功？我第一次遇到这种问题时，以为在查询后加个锁就够了。后来发现，锁会不会挡住另一条请求，得看事务、索引和实际扫描范围。

本文使用 MySQL 8.4、InnoDB 和 REPEATABLE READ。示例在测试库的两个独立会话执行，生产环境的隔离级别和执行计划可能不同。

## 先用主键锁一条记录

```sql
CREATE TABLE agent_job (
  id BIGINT PRIMARY KEY,
  status VARCHAR(20) NOT NULL,
  priority INT NOT NULL,
  KEY idx_status (status)
) ENGINE=InnoDB;

INSERT INTO agent_job VALUES
  (10, 'WAITING', 1), (20, 'WAITING', 2), (30, 'DONE', 3);
```

会话 A 先锁定 id 为 10 的记录。

```sql
SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ;
START TRANSACTION;
SELECT * FROM agent_job WHERE id = 10 FOR UPDATE;
```

A 暂时不提交。会话 B 对同一行执行更新时，会等待 A 释放不兼容的锁。A 提交或回滚之后，B 才能继续或得到其他结果。

```mermaid
sequenceDiagram
 participant A as 会话 A
 participant DB as InnoDB
 participant B as 会话 B
 A->>DB: BEGIN，按主键锁定 id 10
 B->>DB: 请求更新 id 10
 Note over B,DB: 等待不兼容的锁释放
 A->>DB: COMMIT
 DB-->>B: 继续执行更新
```

共享锁允许兼容的共享访问，排他锁阻止其他事务取得不兼容的锁。InnoDB 还有表级意向锁，用来协调行锁与表锁。意向锁不意味着每个持有行锁的事务都排他占有整张表。

普通一致性读一般使用快照。上面的 `FOR UPDATE` 是锁定读。要靠锁保护后续写操作，需要把它们放在同一个事务中。

## 为什么说锁与索引有关

InnoDB 的记录锁作用在索引记录上。唯一索引完整等值条件命中一条记录时，通常只需要锁住找到的索引记录。范围条件可能涉及记录与间隙，REPEATABLE READ 下常见 next-key 锁。

```sql
START TRANSACTION;
SELECT * FROM agent_job
WHERE id >= 10 AND id < 30
FOR UPDATE;
```

这次查询保护的是一个扫描范围。会话 B 插入落在受保护间隙的新键时，可能等待。具体锁边界还受已有键、索引和执行计划影响，不能只看 WHERE 条件就画出所有端点。

```mermaid
flowchart TD
  A["锁定读或更新"] --> B["执行计划决定扫描的索引范围"]
  B --> C{"查询方式"}
  C -->|"唯一键完整等值命中"| D["通常锁定命中的索引记录"]
  C -->|"范围扫描"| E["可能涉及记录锁与间隙锁"]
  D --> F["事务结束后释放"]
  E --> F
```

## 没有合适索引时

假设 `priority` 没有索引。

```sql
START TRANSACTION;
UPDATE agent_job SET status = 'RUNNING'
WHERE priority = 2;
```

数据库可能扫描大量记录寻找匹配行，锁等待范围也可能比应用预期大。实际行为还与隔离级别、扫描过程和不匹配记录的释放方式有关。不能把它直接称作每次都会取得表级排他锁。

用 `EXPLAIN` 看访问路径，再在测试环境同时观察锁和等待。

```sql
SELECT ENGINE_TRANSACTION_ID, OBJECT_NAME, INDEX_NAME,
       LOCK_TYPE, LOCK_MODE, LOCK_STATUS, LOCK_DATA
FROM performance_schema.data_locks
WHERE OBJECT_SCHEMA = DATABASE()
  AND OBJECT_NAME = 'agent_job';

SELECT * FROM performance_schema.data_lock_waits;
```

这些视图需要相应权限。先识别谁持有锁、谁在等待，再看事务持续了多久。不要直接在生产库重现一段会长时间持锁的实验。

## 删除与间隙

删除记录并不等于相邻索引范围从此没有并发影响。删除和清理会改变记录与间隙的关系，具体锁如何合并、哪些插入被阻塞，需要以事务隔离级别、索引记录和当前锁信息为依据。

如果业务规则要求一个任务只能被领取一次，可用条件更新并检查受影响行数，同时用事务保护相关写入。遇到锁等待或死锁时，业务还需要明确超时、回滚和重试策略。

[MySQL 8.4 手册 · InnoDB 锁](https://dev.mysql.com/doc/refman/8.4/en/innodb-locking.html) · [不同 SQL 语句设置的锁](https://dev.mysql.com/doc/refman/8.4/en/innodb-locks-set.html) · [锁等待信息](https://dev.mysql.com/doc/refman/8.4/en/innodb-information-schema-understanding-innodb-locking.html)
