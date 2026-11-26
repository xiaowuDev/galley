支付回调到了，系统把订单从「待付款」改成「已付款」。数据库刚告诉应用提交成功，机器突然断电。重启后，这笔更新还能不能找到？

先别急着回答。数据页有没有写回磁盘、日志有没有持久化、提交进行到哪一步，都会影响恢复。下面讨论 MySQL 8.4 的 InnoDB，假设数据库开启 binlog。

## 从一条更新开始

```sql
START TRANSACTION;
UPDATE payment_order
SET status = 'PAID'
WHERE id = 101 AND status = 'PENDING';
COMMIT;
```

这里假设 `id` 是主键。应用还要检查受影响行数，并用业务幂等键处理重复回调。SQL 里的状态更新只是支付链路的一部分。

InnoDB 把需要修改的数据页放进 Buffer Pool。修改后的页与磁盘上的版本不同，就成了脏页。提交不要求每个脏页都立刻写回数据文件。写前日志让数据库能够在崩溃后重新处理尚未反映到数据页的修改。

```mermaid
flowchart LR
  A["更新订单"] --> B["修改内存中的数据页"]
  A --> C["undo 记录"]
  A --> D["redo 记录"]
  D --> E["按配置持久化日志"]
  B --> F["脏页稍后刷回数据文件"]
```

图是用途示意，不表示所有内部步骤严格按箭头先后同步执行。

## undo：撤销与旧版本

事务回滚时，InnoDB 需要撤销尚未提交的修改。undo 保存与撤销有关的信息。普通一致性读需要旧版本时，InnoDB 也会利用相关 undo 信息构造可见版本。

假设事务 A 按旧视图读取订单，事务 B 已经修改并提交。A 能看到哪个版本由隔离级别和 Read View 决定。长时间打开的事务可能延长旧版本需要保留的时间，影响 purge。

undo 用来支持事务与多版本读取。需要保留长期业务变更记录时，仍要设计独立的审计数据和保留策略。

## redo：崩溃后恢复页的修改

redo 是 InnoDB 的预写日志，记录对数据页的修改信息。崩溃恢复时，InnoDB 根据日志恢复需要补做的页修改，再处理未完成事务。数据页刷新与事务提交可以因此解耦。

日志空间有限，后台刷新脏页并推进 checkpoint，让不再需要的旧日志空间能够被复用。如果写入速度持续超过刷新能力，系统可能需要等待。观察时要结合 redo 使用情况、脏页、磁盘延迟和整体负载，不能只凭一次慢查询判断原因。

```mermaid
flowchart TD
  A["事务产生修改"] --> B["redo 与脏页"]
  B --> C["后台刷脏页"]
  C --> D["checkpoint 推进"]
  D --> E["旧 redo 空间可逐步复用"]
```

## binlog：复制与时间点恢复

binlog 是 MySQL Server 层的二进制变更日志，可用于复制，也可与备份配合做时间点恢复。它有不同记录格式，具体内容取决于配置和语句类型。复制可能有延迟，备份和日志也需要定期验证。

当 InnoDB 事务与 binlog 同时参与提交，服务端需要协调两者的提交状态。这里可以把它理解为恢复时要让引擎事务和 binlog 对同一笔提交达成一致。实际过程还涉及组提交和配置，不能把示意图当成固定的线程时间线。

```mermaid
flowchart LR
  T["事务提交"] --> I["InnoDB 提交协调"]
  T --> B["binlog 记录与同步"]
  I --> C["提交结果"]
  B --> C
```

## 提交成功的持久性依赖配置

`innodb_flush_log_at_trx_commit` 影响 redo 写入和刷盘时机，`sync_binlog` 影响 binlog 同步。操作系统、虚拟化层和存储设备是否可靠执行同步，也会影响断电后的结果。检查配置时不要只看应用收到的成功响应。

```sql
SHOW VARIABLES LIKE 'innodb_flush_log_at_trx_commit';
SHOW VARIABLES LIKE 'sync_binlog';
SHOW VARIABLES LIKE 'log_bin';
```

查询配置不会模拟断电。需要验证恢复目标时，应在隔离环境以可控方式演练备份、恢复及故障，确认数据和耗时满足业务要求。

[MySQL 8.4 手册 · redo](https://dev.mysql.com/doc/refman/8.4/en/innodb-redo-log.html) · [undo](https://dev.mysql.com/doc/refman/8.4/en/innodb-undo-logs.html) · [binlog](https://dev.mysql.com/doc/refman/8.4/en/binary-log.html) · [InnoDB 参数](https://dev.mysql.com/doc/refman/8.4/en/innodb-parameters.html)
