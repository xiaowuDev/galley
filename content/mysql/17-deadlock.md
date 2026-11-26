任务处理服务偶尔报死锁。第一次看到这个错误，我以为数据库坏了。把两条事务的执行顺序画出来才发现，双方都在等对方先松手。

下面的例子使用 MySQL 8.4、InnoDB，在测试库用两个独立会话执行。

## 两个事务拿锁的顺序相反

```sql
CREATE TABLE task_quota (
  id BIGINT PRIMARY KEY,
  available INT NOT NULL
) ENGINE=InnoDB;
INSERT INTO task_quota VALUES (1, 10), (2, 10);
```

会话 A 先锁 id 1，会话 B 先锁 id 2。两个会话都暂时不要提交。

```sql
-- 会话 A
START TRANSACTION;
UPDATE task_quota SET available = available - 1 WHERE id = 1;

-- 会话 B
START TRANSACTION;
UPDATE task_quota SET available = available - 1 WHERE id = 2;
```

接下来 A 请求更新 id 2，会等待 B。让 A 保持等待，再让 B 更新 id 1。

```sql
-- 会话 A，保持等待
UPDATE task_quota SET available = available - 1 WHERE id = 2;

-- 会话 B
UPDATE task_quota SET available = available - 1 WHERE id = 1;
```

```mermaid
flowchart LR
 A["事务 A 持有 id 1"] -->|"等待 id 2"| B["事务 B 持有 id 2"]
 B -->|"等待 id 1"| A
```

两边都等待对方，形成环。InnoDB 默认启用死锁检测，通常会选择一个事务作为牺牲者并回滚。哪一边被选中不应该写死在应用假设里。另一边继续后，也需要由客户端明确提交或回滚。实验结束时检查两个会话并清理事务。

如果死锁检测被关闭，事务可能等到锁等待超时。锁等待超时与死锁回滚的范围和错误类型可能不同。应用应根据错误处理规则明确回滚，不能把事务留在不确定状态。

## 先找证据，再决定改哪段代码

```sql
SHOW ENGINE INNODB STATUS;
```

输出中的最近一次死锁信息可以帮助定位参与的事务、SQL 和锁。该信息可能被下一次死锁覆盖。需要持续排查时，可在评估日志量后考虑 `innodb_print_all_deadlocks`，并结合应用日志中的请求标识和事务边界。

正在发生的等待也可以查询 Performance Schema 的 `data_locks`、`data_lock_waits`。查清楚每个事务先锁了什么、又在等待什么，再对照实际索引和执行计划。二级索引、唯一性检查和范围锁都可能让锁的关系比两条主键更新更复杂。

```mermaid
flowchart TD
 A["收到死锁错误"] --> B["保存死锁信息与应用请求上下文"]
 B --> C["还原两个事务的锁顺序"]
 C --> D["核对索引、扫描范围和事务时长"]
 D --> E["调整顺序并在测试环境复现"]
 E --> F["检查回滚、幂等与有限重试"]
```

## 减少发生，也要能恢复

多个事务需要更新同一组资源时，尽量按一致顺序访问，例如都按 id 从小到大。建立合适索引，减少无关扫描。事务里只保留需要原子提交的数据库操作，外部接口调用尽量不要让锁一直等着。

即便顺序已经调整，生产并发下仍可能发生死锁。调用方要能识别可重试错误，对完整事务进行有限次数的重试，并保证外部副作用不会重复执行。重试前确认原事务已经回滚。支付、消息和外部请求需要自己的幂等设计。

[MySQL 8.4 手册 · InnoDB 死锁](https://dev.mysql.com/doc/refman/8.4/en/innodb-deadlocks.html) · [如何降低和处理死锁](https://dev.mysql.com/doc/refman/8.4/en/innodb-deadlocks-handling.html) · [Performance Schema 锁表](https://dev.mysql.com/doc/refman/8.4/en/performance-schema-lock-tables.html)
