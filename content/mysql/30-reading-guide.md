第一次系统学 MySQL 时，我常常在不同问题之间来回跳：查询慢了去看索引，遇到死锁又去看事务，看到 redo log 才发现自己还不清楚数据页在哪里。

这个系列是我按问题整理的一份学习路线。例子来自商城、Agent、企业数据处理和 OTA 等场景；它们是为了说明数据库机制而构造的示例。不同文章可以单独阅读，也可以按照下面的顺序串起来。

## 一条 SQL 从哪里开始

- [一张图看懂 MySQL：查询、日志和副本各在哪里？](/posts/mysql-architecture-map)：先建立 Server 层与 InnoDB 的整体地图。
- [一条查询，从连接走到数据页](/posts/mysql-query-storage)：先认识连接、解析、优化和存储引擎。
- [只返回一条商品，为什么 SQL 还会慢？](/posts/mysql-select-execution-plan)：结合执行计划看数据库实际做了什么。
- [一行流水放进 MySQL 之后，占了多少地方？](/posts/mysql-row-storage)：理解记录、数据页和行格式。
- [VARCHAR 写 20，到底能放多少字？](/posts/mysql-varchar-row-size)：区分字符数、字节数、行大小和行溢出。

## 索引：少走了哪些路

- [索引到底帮我们少走了多少路](/posts/mysql-index-pages)：先建立索引和回表的整体认识。
- [为什么 InnoDB 用 B+ 树做普通索引？](/posts/mysql-why-bplus-tree)：比较哈希、二叉树和多路树的访问特点。
- [商品编号 810，是怎么在 B+ 树里找到的？](/posts/mysql-btree-page-search)：从数据页看树的查找过程。
- [索引建了，为什么查询还是慢？](/posts/mysql-index-access-plans)：检查条件、类型和执行计划。
- [任务列表越来越慢，联合索引该怎么建？](/posts/mysql-composite-index-design)：从过滤、排序和覆盖一起考虑。
- [长编号只索引前几位，真的够用吗？](/posts/mysql-prefix-index-design)：理解前缀区分度、唯一约束和 NULL。
- [LIKE 前面有百分号，索引就一定没用吗？](/posts/mysql-like-covering-index)：区分索引范围查找与覆盖索引扫描。
- [订单到底有多少笔？先把 COUNT 数的东西说清楚](/posts/mysql-count-semantics)：从统计语义和实际执行说起。
- [商品翻到第 5000 页，为什么越来越慢？](/posts/mysql-deep-pagination)：理解深分页的扫描成本。
- [单表两千万行就要分表吗？](/posts/mysql-table-capacity)：把容量判断放回业务和负载。

## 事务：我看见的是哪个版本

- [一笔事务，两个人看到的数据为什么不同](/posts/mysql-transaction-visibility)：认识事务和并发读取。
- [事务隔离级别：另一个人改到哪一步，我才能看见？](/posts/mysql-transaction-isolation-levels)：从 ACID 到隔离级别与等待。
- [价格已经改了，我为什么还看到旧的？](/posts/mysql-read-view-isolation)：理解 Read View、旧版本和一致性读。
- [行程表里突然多了一条：可重复读下怎么理解幻读？](/posts/mysql-phantom-read-boundaries)：区分快照读、当前读与保护范围。

## 锁：是谁在等谁

- [两个 Agent 抢一项任务，数据库锁住了什么](/posts/mysql-locks-and-deadlocks)：从任务领取认识锁。
- [订单、DDL 和自增：MySQL 里大家在等什么锁？](/posts/mysql-lock-types-and-metadata)：认识行锁、元数据锁和其他锁。
- [两个 Agent 抢任务，InnoDB 锁住了哪些记录？](/posts/mysql-lock-range-and-index)：把索引、记录和间隙放在一起看。
- [查不到的任务也会加锁？用两会话看懂索引间隙](/posts/mysql-index-lock-experiments)：对比唯一键命中、未命中与非唯一索引的锁。
- [只更新一件商品，为什么另一行也在等？](/posts/mysql-update-no-index-locks)：看没有合适索引时的扫描和锁等待。
- [查过的报名记录被删除，锁会拦住吗？](/posts/mysql-locked-read-delete)：用不同读取方式观察删除。
- [两笔事务互相等：怎么找出 MySQL 死锁？](/posts/mysql-deadlock-investigation)：从等待关系和诊断信息入手。
- [更新了零行，为什么两次插入还是死锁了？](/posts/mysql-gap-lock-insert-deadlock)：观察间隙锁和插入的交错。

## 日志、缓存和多实例

- [断电以后，数据库怎么找回数据](/posts/mysql-three-logs)：先区分 undo、redo 和 binlog。
- [支付状态更新后断电，MySQL 怎么恢复？](/posts/mysql-update-redo-undo-binlog)：进一步看提交、刷盘和恢复。
- [提交到一半断电，redo 和 binlog 怎么对账？](/posts/mysql-commit-crash-recovery)：理解提交协调、恢复与应用重试。
- [一张热数据页为什么不用每次读磁盘](/posts/mysql-buffer-pool)：认识 Buffer Pool。
- [跑完一份历史报表，为什么热查询也慢了？](/posts/mysql-buffer-pool-scan)：理解缓存淘汰与大范围扫描。
- [从一台数据库到读写分离，先想清楚什么](/posts/mysql-replication-backup)：认识复制与备份的边界。
- [任务刚完成，为什么副本还显示进行中？](/posts/mysql-replication-consistency)：从复制延迟理解读写一致性。

这份目录会随着系列文章更新。阅读时，建议结合文章里的 SQL 在测试环境动手验证；不同 MySQL 版本、隔离级别、索引和数据分布都可能改变观察结果。
