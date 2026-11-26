客服正在查订单，运营想修改表结构，后台另一个任务又在更新订单状态。大家都在说「锁」，这几个人等的是同一把锁吗？

MySQL 的锁作用在不同对象和层次。搞清楚谁在等谁，才能判断是事务没有结束、DDL 等待，还是两次数据修改在竞争。下面以 MySQL 8.4 和 InnoDB 为例，语句只适合在隔离测试库里实验。

## 先从两种行访问说起

```sql
START TRANSACTION;
SELECT id, status
FROM orders
WHERE id = 101
FOR UPDATE;
-- 做完必要的数据操作后
COMMIT;
```

`FOR UPDATE` 是锁定读，事务持有相应锁直到提交或回滚。另一个事务如果请求不兼容的锁，可能等待。普通的一致性读通常读取可见版本，行为取决于隔离级别。

InnoDB 的共享锁（S）允许兼容的共享访问，排他锁（X）与其他不兼容请求互斥。具体锁对象由访问路径决定。InnoDB 的行级记录锁落在索引记录上。

```mermaid
flowchart TD
  A["访问订单"] --> B{"读取方式"}
  B -->|"普通一致性读"| C["按事务视图读取可见版本"]
  B -->|"锁定读或写入"| D["请求相应锁"]
  D --> E{"已有锁是否兼容"}
  E -->|"兼容"| F["继续"]
  E -->|"不兼容"| G["等待、超时或死锁处理"]
```

## 记录、间隙和 next-key

记录锁保护索引记录。间隙锁用于限制其他事务向索引记录之间的间隙插入。next-key 锁结合记录锁与其前方的间隙锁。插入意向锁是插入前使用的一种特殊间隙锁。

唯一索引的完整等值查询命中现有记录时，锁定范围通常比范围扫描窄。REPEATABLE READ 下，范围锁定读可能涉及 next-key 锁。READ COMMITTED 下间隙锁使用范围通常更窄，但重复键和外键检查等仍有例外。没有命中记录、索引是否唯一、实际计划是什么，都会改变结果。

不要只看 `WHERE` 里的文字就给所有锁画出固定区间。先用 `EXPLAIN` 确认访问路径，再在隔离环境用两个会话观察。

```sql
SELECT ENGINE_TRANSACTION_ID, INDEX_NAME, LOCK_TYPE,
       LOCK_MODE, LOCK_STATUS, LOCK_DATA
FROM performance_schema.data_locks
WHERE OBJECT_SCHEMA = DATABASE()
  AND OBJECT_NAME = 'orders';
```

`LOCK_TYPE = RECORD` 是 Performance Schema 里的记录锁类别。模式如 `X,REC_NOT_GAP`、`X,GAP` 还需要一起看。锁数据和等待关系受索引记录、伪记录以及具体事务状态影响。

## 意向锁和元数据锁

事务准备在表里的行上加共享或排他锁时，InnoDB 会使用意向共享锁或意向排他锁，帮助协调表级锁与行级锁。看到 `IX`，说明存在行级排他访问意图，不能直接推断事务获得了表级排他锁。

元数据锁（MDL）保护表等对象的定义。事务访问过表后，相关元数据锁可能持续到事务结束。另一个会话执行需要独占元数据锁的 DDL 时，可能等待。哪怕第一条查询早已返回，连接里的事务没有结束，也可能继续挡住表结构变更。

```mermaid
sequenceDiagram
  participant A as 会话 A
  participant DB as MySQL
  participant B as 会话 B
  A->>DB: BEGIN，访问 orders
  DB-->>A: 查询返回，事务继续
  B->>DB: 请求 ALTER TABLE
  Note over B,DB: DDL 可能等待元数据锁
  A->>DB: COMMIT
  DB-->>B: 等待条件解除后继续
```

这个实验会改变表结构，实际操作只应在自己的测试表上进行。排查 MDL 时可检查 Performance Schema 的 `metadata_locks` 和相关会话，确认长事务及等待关系。线上处理连接或 DDL 前先评估业务影响。

## 表锁、全局读锁和自增

显式 `LOCK TABLES`、全局读锁和 InnoDB 的 AUTO-INC 锁都可能出现在运维或写入场景，作用范围及持有时间各不相同。AUTO-INC 行为还受插入语句形式和 `innodb_autoinc_lock_mode` 配置影响，不能只凭「表里有自增列」断言每次都会持有同一种表级锁。

备份工具可能使用不同的一致性机制。涉及全局读锁或备份锁时，先核对工具、版本和业务可接受的阻塞时间，避免把演示命令直接放到线上。

## 等待和死锁要分别检查

一个事务等另一个事务提交，是锁等待。如果事务之间形成循环等待，就可能产生死锁。InnoDB 默认启用死锁检测，通常选择一个事务回滚。应用需要识别错误，对已回滚的完整事务做有限重试，并保护外部副作用的幂等。

排查时把四件事放在一起看。当前 SQL 使用什么索引，事务已经持有多久，正在请求什么锁，以及阻塞方在执行什么。单看锁名字，很难判断该改查询、缩短事务，还是调整业务并发顺序。

[MySQL 8.4 手册 · InnoDB 锁](https://dev.mysql.com/doc/refman/8.4/en/innodb-locking.html) · [元数据锁](https://dev.mysql.com/doc/refman/8.4/en/metadata-locking.html) · [自增处理](https://dev.mysql.com/doc/refman/8.4/en/innodb-auto-increment-handling.html) · [锁等待信息](https://dev.mysql.com/doc/refman/8.4/en/innodb-information-schema-understanding-innodb-locking.html)
