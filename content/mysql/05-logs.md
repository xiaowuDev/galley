订单状态改完，服务突然断电。数据库重启时，哪些修改要找回来，哪些没提交的修改要撤掉？MySQL 里有几份名字很像的日志，各自处理不同的问题。

```mermaid
flowchart LR
 A["事务修改数据"] --> B["undo：旧版本与回滚"]
 A --> C["redo：InnoDB 崩溃恢复"]
 A --> D["binlog：服务器层变更记录"]
 C --> E["恢复数据页"]
 D --> F["复制与时间点恢复"]
```

undo 保存回滚所需的信息，也帮助一致性读构造旧版本。redo 记录 InnoDB 对页的修改，崩溃后用于恢复尚未落盘的数据页。binlog 记录数据库变更，供复制和基于备份的时间点恢复使用。

提交时，InnoDB 与 binlog 之间有协调过程。把数据页全部刷到磁盘才允许提交，会让每次事务都等大量随机写。写前日志让数据页刷新与提交解耦，但持久性还受 `innodb_flush_log_at_trx_commit`、`sync_binlog` 和存储设备等配置影响。

## 做数据恢复时

一份备份和连续 binlog 可以用于时间点恢复。恢复前要核对备份时间、日志连续性与目标时间，并先在隔离环境演练。undo 不是长期备份，redo 也不是业务审计日志。要知道谁改了什么，仍需要设计业务审计。

[MySQL 官方手册 · redo](https://dev.mysql.com/doc/refman/8.4/en/innodb-redo-log.html) · [undo](https://dev.mysql.com/doc/refman/8.4/en/innodb-undo-logs.html) · [binlog](https://dev.mysql.com/doc/refman/8.4/en/binary-log.html)
