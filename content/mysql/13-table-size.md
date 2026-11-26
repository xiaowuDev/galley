有次讨论商品表，有人说「单表到了两千万行就该分表」。我最初听着挺有道理，后来想了想，还是先问了句：这一行有多大？每天查几次？大多数查询查一条，还是扫半年？

行数是一个信号，但单靠它不能决定数据库什么时候变慢。下面以 MySQL 8.4 的 InnoDB 为例，做一套可以落地的容量判断。

## 两千万行并不等于相同的数据量

假设两张表都是两千万行。A 表每行只有编号和一个状态，B 表还保存很长的 JSON、多个字符串和十几个索引。两张表的数据大小、索引大小、写入成本和备份时间都可能相差很大。

```mermaid
flowchart LR
  A["行数增长"] --> B["数据和索引体积"]
  B --> C["缓存能否容纳常用页"]
  C --> D["读取和写入成本"]
  D --> E["业务延迟与维护窗口"]
```

一个理想化的估算可以先这样做。假设某张索引的有效数据平均每条 100 字节，两千万条就是约 2 GB 的原始记录字节数。这个数字只用来建立量级概念，真实空间还受记录头、页管理、填充率、分裂和其他索引影响，不能直接当磁盘预测。

同理，按页容量和树高算出的「三层 B+ 树能放多少行」，依赖每个页能放多少条、目录项有多宽、页有多满等假设。不同表的答案不同，树高也不是业务性能的唯一决定因素。根页和中间页可能长期在 Buffer Pool，叶子页是否命中、需要扫描多少行，往往更直接影响延迟。

## 先看自己的表

```sql
SHOW TABLE STATUS LIKE 'products';

SELECT table_name, table_rows,
       data_length, index_length
FROM information_schema.tables
WHERE table_schema = DATABASE()
  AND table_name = 'products';
```

InnoDB 的 `table_rows` 是估计值，不能用于需要精确数量的对账。数据和索引空间信息同样是排查的起点，具体精度及统计更新要看版本和配置。精确计数有自己的成本，不要为了看一个后台指标频繁全表计数。

接着看真实的慢查询和访问范围。按主键读取一条，和按时间扫半年再排序，哪怕表的行数一样，成本也可能完全不同。

```sql
EXPLAIN ANALYZE
SELECT id, created_at
FROM products
WHERE shop_id = 12
  AND created_at >= '2026-11-01'
  AND created_at < '2026-12-01'
ORDER BY created_at DESC, id DESC
LIMIT 20;
```

在安全环境执行，比较估计行数和实际行数。还要看 Buffer Pool 命中、磁盘延迟、写入压力、复制延迟，以及备份、恢复和表结构变更需要多久。线上可承受的维护窗口往往比「最多几行」更能决定下一步。

## 什么时候考虑归档或拆分

先按症状选措施。旧数据访问很少，可以评估归档及其查询方式。索引不匹配，可以先调整查询和索引。需要按时间快速清理大量历史数据，可以评估分区，但分区键、唯一约束、查询条件和运维方式都要一起设计。

```mermaid
flowchart TD
  A["表持续增长"] --> B["测查询延迟、体积和维护时间"]
  B --> C{"瓶颈在哪里"}
  C -->|"查询扫描过多"| D["检查条件与索引"]
  C -->|"历史数据占比高"| E["评估归档或分区"]
  C -->|"单实例资源与维护窗口不足"| F["评估拆分与迁移"]
  D --> G["重测"]
  E --> G
  F --> G
```

分库分表会改变事务、唯一性、跨分片查询、分页和运维方式。它是一项架构决策，需要迁移与回滚方案。能不能继续单表，最终由业务目标和可测得的资源余量决定。

[MySQL 8.4 手册 · InnoDB 限制](https://dev.mysql.com/doc/refman/8.4/en/innodb-limits.html) · [索引物理结构](https://dev.mysql.com/doc/refman/8.4/en/innodb-physical-structure.html) · [表信息](https://dev.mysql.com/doc/refman/8.4/en/information-schema-tables-table.html)
