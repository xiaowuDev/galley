旅行社后台查一段日期内的行程，刚查完没有发现冲突，另一个人却在同一范围插入了一条。第一个人再查时，会不会突然看到多出来的记录？

这个问题通常和幻读联系在一起。可重复读下，得先分清普通一致性读和锁定读。下面用 MySQL 8.4、InnoDB，在两个独立会话里验证。

## 一次普通读建立视图

```sql
CREATE TABLE trip_slot (
  id BIGINT PRIMARY KEY,
  trip_day DATE NOT NULL,
  KEY idx_trip_day (trip_day)
) ENGINE=InnoDB;
INSERT INTO trip_slot VALUES (1, '2026-11-10');
```

会话 A 设为 REPEATABLE READ，开始事务后查询范围。

```sql
SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ;
START TRANSACTION;
SELECT id, trip_day FROM trip_slot
WHERE trip_day >= '2026-11-10'
  AND trip_day < '2026-11-13';
-- id 1
```

会话 B 新增一条，并提交。

```sql
INSERT INTO trip_slot VALUES (2, '2026-11-11');
COMMIT;
```

A 再运行原来的普通 SELECT，通常仍只看到 id 1。首次一致性读建立的 Read View 让 B 后续提交的记录对 A 的该视图不可见。A 提交后再查，会看到 B 的记录。

```mermaid
sequenceDiagram
 participant A as 会话 A
 participant DB as InnoDB
 participant B as 会话 B
 A->>DB: 范围普通查询，看到 id 1
 B->>DB: 插入 id 2 并提交
 A->>DB: 同事务再次普通查询
 DB-->>A: 原视图仍只看到 id 1
 A->>DB: 提交后重新查询
 DB-->>A: 可看到 id 1 和 id 2
```

## 换成锁定读

重新准备数据。会话 A 开始事务，用 `FOR UPDATE` 查询范围。

```sql
START TRANSACTION;
SELECT id, trip_day FROM trip_slot
WHERE trip_day >= '2026-11-10'
  AND trip_day < '2026-11-13'
FOR UPDATE;
```

此时会话 B 尝试插入落在被保护范围内的日期，可能需要等待 A 提交或回滚。REPEATABLE READ 下，InnoDB 对范围锁定读可使用 next-key 锁，它结合索引记录锁和相邻间隙锁，限制其他事务在受保护范围插入。

```mermaid
flowchart LR
 A["A 锁定读取日期范围"] --> B["记录锁与间隙锁保护扫描范围"]
 B --> C["B 请求插入相关间隙"]
 C --> D["等待 A 结束事务"]
```

实际锁范围由索引、执行计划、已有键值、隔离级别和 SQL 条件共同决定。上图是理解方向，精确边界要在目标版本中通过 `performance_schema.data_locks` 和 `data_lock_waits` 观察。锁定读必须放在明确的事务中，事务结束后锁才释放。

## 同一个事务里混用两种读

回到第一个实验。A 的普通查询已经建立旧视图，B 插入 id 2 并提交。此时 A 再执行锁定读，它读取可供当前操作使用的数据，可能看到普通快照读没有显示的新记录。若 A 更新或插入了自己的记录，后续普通查询也能看到自己的修改。

所以讨论「可重复读是否解决幻读」时，先讲清楚读取方式和事务操作。单纯重复普通一致性读，通常保持同一视图。提前锁定合适范围，可以阻止其他事务在受保护的间隙插入。先普通读、随后混用当前读或写入时，观察到的结果需要按各语句规则解释。

## 防止重复安排还要靠约束

如果同一资源同一天只能安排一次，可以为实际业务键建立唯一约束，再处理并发插入失败。仅靠「先查没有、然后插入」存在竞争窗口。真实业务如果允许不同时间段，还要明确冲突规则，不能随意把日期设为唯一。

约束、条件更新和事务边界共同保护规则。涉及多个资源时还要统一访问顺序，减少死锁，并让调用方能够对失败事务做有限重试。

[MySQL 8.4 手册 · 一致性读](https://dev.mysql.com/doc/refman/8.4/en/innodb-consistent-read.html) · [幻读与 next-key 锁](https://dev.mysql.com/doc/refman/8.4/en/innodb-next-key-locking.html) · [锁信息](https://dev.mysql.com/doc/refman/8.4/en/innodb-information-schema-understanding-innodb-locking.html)
