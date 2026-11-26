一个任务编号还没被使用。两个服务都先尝试更新自己的任务，发现没有匹配行，接着准备插入。两次更新的结果都是零行，插入的编号也不同，为什么最后却死锁了？

这篇用一个隔离的 MySQL 8.4.11 实例实跑过。引擎是 InnoDB，隔离级别是 REPEATABLE READ，死锁检测保持启用。具体锁随版本、索引、计划和数据分布变化。请只在测试库复现。

## 先准备两个边界

```sql
CREATE TABLE gap_jobs (
  id BIGINT PRIMARY KEY,
  status VARCHAR(20) NOT NULL
) ENGINE=InnoDB;

INSERT INTO gap_jobs VALUES
  (100, 'WAITING'),
  (200, 'WAITING');
```

主键索引目前有 100 和 200。两项新任务 140、160 都位于这两个已存在键之间。

```mermaid
flowchart LR
  A["已有主键 100"] --- B["待插入 140"]
  B --- C["待插入 160"]
  C --- D["已有主键 200"]
```

打开两个数据库会话，各自设为 REPEATABLE READ 并开始事务。两条 UPDATE 都找不到目标行。

```sql
-- 会话 A
SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ;
START TRANSACTION;
UPDATE gap_jobs SET status = 'RUNNING' WHERE id = 140;

-- 会话 B
SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ;
START TRANSACTION;
UPDATE gap_jobs SET status = 'RUNNING' WHERE id = 160;
```

在本次测试里，两条语句都完成，受影响行数均为 0。它们各自对同一间隙持有锁。间隙锁可以共存，持有同一间隙锁不代表这两条 UPDATE 会互相等待。

第三个会话可以查看当前锁。

```sql
SELECT ENGINE_TRANSACTION_ID, INDEX_NAME, LOCK_TYPE,
       LOCK_MODE, LOCK_STATUS, LOCK_DATA
FROM performance_schema.data_locks
WHERE OBJECT_SCHEMA = DATABASE()
  AND OBJECT_NAME = 'gap_jobs';
```

本次实验中，两条记录锁信息的模式为 `X,GAP`、状态为 `GRANTED`，锁数据为 200。表级还有意向锁。这里的 `LOCK_TYPE = RECORD` 是 Performance Schema 的锁粒度分类，还要结合 `LOCK_MODE` 看它具体保护什么。

## 再让两个会话插入

先让 A 插入 140。它会等待。保持 A 在等待，再让 B 插入 160。

```sql
-- 会话 A，保持等待
INSERT INTO gap_jobs VALUES (140, 'WAITING');

-- 会话 B
INSERT INTO gap_jobs VALUES (160, 'WAITING');
```

A 的插入要进入 B 持有间隙锁的范围，B 的插入也要进入 A 持有间隙锁的范围。插入意向锁请求因此形成等待环。

```mermaid
flowchart LR
  A["事务 A 持有间隙锁"] -->|"插入 140 等待 B"| B["事务 B 持有同一间隙锁"]
  B -->|"插入 160 等待 A"| A
```

本次测试里，A 等待期间，`data_lock_waits` 中请求锁模式为 `X,GAP,INSERT_INTENTION`，阻塞锁为 `X,GAP`。随后 B 的插入触发死锁，B 收到错误 1213 并被回滚，A 的插入继续完成。哪一方被选为牺牲者不保证固定。A 继续后，客户端仍需要决定提交还是回滚。

## 为什么间隙锁能共存，插入却要等

间隙锁主要限制其他事务向受保护的索引间隙插入。两个事务可以持有同一间隙的间隙锁，这本身不冲突。插入时申请插入意向锁，可能受到另一事务已有间隙锁阻塞。

不同位置的插入意向锁本身并不必然互相阻塞。本例的等待关系包含双方先前持有的间隙锁，所以不能只看到「插入不同 id」就断言没有冲突。

```mermaid
sequenceDiagram
  participant A as 会话 A
  participant DB as InnoDB
  participant B as 会话 B
  A->>DB: 更新不存在的 140
  B->>DB: 更新不存在的 160
  Note over A,B: 两个间隙锁可共存
  A->>DB: 插入 140，等待 B
  B->>DB: 插入 160，形成死锁
  DB-->>B: 本次实验回滚 B，返回 1213
  DB-->>A: A 继续，等待客户端提交或回滚
```

## 线上遇到时怎么处理

先保存死锁信息，并对照 SQL、索引和隔离级别。查看 `SHOW ENGINE INNODB STATUS` 的最近死锁记录，或按需要采集 Performance Schema 的锁等待关系。不要直接依赖本例的间隙端点，实际表里相邻键和索引可能完全不同。

从应用设计上，检查是否必须先更新不存在的行再插入，能否利用唯一约束和明确的插入语义处理竞争。任何改写都要验证业务语义。应用还要对整个已回滚事务做有限重试，外部调用和消息应具备相应幂等保护。

实验结束后，分别检查两个会话并执行 `ROLLBACK` 或 `COMMIT`。清理测试表只在自己的隔离测试库进行。

[MySQL 8.4 手册 · InnoDB 锁](https://dev.mysql.com/doc/refman/8.4/en/innodb-locking.html) · [死锁检测](https://dev.mysql.com/doc/refman/8.4/en/innodb-deadlock-detection.html) · [锁等待信息](https://dev.mysql.com/doc/refman/8.4/en/innodb-information-schema-understanding-innodb-locking.html)
