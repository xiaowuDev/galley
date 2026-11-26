数据中台跑了一次历史流水扫描，之后商城的几条热查询变慢。扫描已经结束，为什么查询还在读磁盘？

一种可能是批量访问改变了 Buffer Pool 中的页分布。具体原因要看指标和执行计划，下面先把缓存的工作方式拆开。

## 缓存的是页

InnoDB 把数据和索引以页为单位放进 Buffer Pool。查询所需页不在内存中时，需要读取对应页。更新内存页后，该页成为脏页，后台会在适当时机刷回数据文件。

```mermaid
flowchart LR
  Q["查询需要页"] --> H{"缓冲池有该页？"}
  H -->|"有"| R["读取内存中的页"]
  H -->|"没有"| D["读取存储中的页"]
  D --> R
  W["更新记录"] --> P["修改缓冲池页"]
  P --> F["脏页等待后台刷新"]
```

默认页大小通常为 16 KiB，实际以实例初始化配置为准。缓冲池容量有限，需要管理空闲页、已使用页和脏页。概念上可以把 Free List 看作空闲页的入口，把 Flush List 看作跟踪待刷脏页的结构。脏页也仍是缓冲池中的页，管理关系可以交叠。

## 热页与一次性扫描

最简单的 LRU 思路是越近期访问的页越靠前，空间不足时从另一端淘汰。但一次大扫描可能访问大量以后不再使用的页。如果它们迅速挤占热页的位置，随后在线查询就要重新从存储读取。

InnoDB 使用改进的 LRU，把列表分成 young 和 old 区域。新读入的页通常先进入 old 区域。访问和在 old 区停留的时间等条件影响它是否进入 young 区。预读引入的页如果没有真正被使用，通常更容易在 old 区被淘汰。

```mermaid
flowchart LR
  N["新读取或预读的页"] --> O["old 区"]
  O -->|"满足访问与时间条件"| Y["young 区"]
  O -->|"未再使用"| E["较早成为淘汰候选"]
```

`innodb_old_blocks_pct` 和 `innodb_old_blocks_time` 影响相关策略。参数取值需要结合版本和实际负载核对，不应把一次扫描抖动直接归因为 LRU 配置。

## 脏页和日志空间

后台刷新脏页的目的包括推进 checkpoint 和回收缓冲池空间。脏页比例、可用页不足、redo 压力和后台刷新设置，都可能影响刷新节奏。事务提交与数据页刷盘不是同一个动作，崩溃恢复还依赖 redo 等机制和持久性配置。

大批量导入或报表扫描要考虑它和在线请求争用 I/O、缓存以及 CPU 的情况。可以选择低峰、分批、只读副本或任务隔离等方式，再测对业务的影响。只读副本也有复制延迟和自身资源限制。

## 先看什么指标

```sql
SHOW GLOBAL STATUS LIKE 'Innodb_buffer_pool_read%';
SHOW GLOBAL STATUS LIKE 'Innodb_buffer_pool_pages%';
SHOW VARIABLES LIKE 'innodb_buffer_pool_size';
```

这些数值有的是累计计数，有的是当前状态。采两个时间点算增量，结合磁盘读取、查询延迟和慢 SQL，才能判断某段时间发生了什么。命中率高也不保证所有查询都快，锁等待、排序、CPU 和回表都可能是瓶颈。

调整缓冲池大小之前，还得给连接、排序、操作系统和其他服务留内存。参数调整后持续观察，确认收益与副作用。

[MySQL 8.4 手册 · Buffer Pool](https://dev.mysql.com/doc/refman/8.4/en/innodb-buffer-pool.html) · [让缓冲池抵抗扫描](https://dev.mysql.com/doc/refman/8.4/en/innodb-performance-midpoint_insertion.html) · [InnoDB 预读](https://dev.mysql.com/doc/refman/8.4/en/innodb-performance-read_ahead.html)
