一条查询发出去，数据库真的只是在表里找一行吗？第一次做后端时，我把 SQL 写完，能查出结果就觉得结束了。后来一张订单表的数据越来越多，查询忽然慢下来，我才发现，执行过程里还有很多决定要做。

下面以 MySQL 8.4、InnoDB 为例，看看一条查询走过哪些地方。表结构和数据都是教学示例。

```sql
SELECT id, total_amount
FROM orders
WHERE user_id = 42
ORDER BY id DESC
LIMIT 20;
```

```mermaid
flowchart LR
 A["客户端连接"] --> B["语法解析与权限检查"]
 B --> C["优化器选择执行计划"]
 C --> D["执行器请求 InnoDB"]
 D --> E["Buffer Pool 或磁盘中的数据页"]
 E --> F["返回结果"]
```

## 从连接走到执行计划

客户端先建立连接，服务端检查身份和权限。SQL 到达后，解析器检查语法并构建查询结构。优化器结合可用索引和统计信息估算不同方案的成本，再选一条执行路径。执行器按照计划向存储引擎取数据。

MySQL 8.4 已经没有旧版的查询缓存。排查现代版本时，别把「先查查询缓存」画进默认路径。

```sql
EXPLAIN ANALYZE
SELECT id, total_amount
FROM orders
WHERE user_id = 42
ORDER BY id DESC
LIMIT 20;
```

EXPLAIN ANALYZE 会实际执行语句，输出实际耗时、行数和循环次数。线上排查之前，先确认这条查询的执行成本，尤其留意扫描的行数是否远大于返回的 20 行。

## 一行数据躺在哪里

InnoDB 按页管理数据和索引，默认页大小通常是 16 KiB，具体由实例配置决定。聚簇索引的叶子页存放行数据。二级索引叶子记录包含索引列和主键，查询所需列不全时，要根据主键回到聚簇索引取剩余数据。

一条记录内部还包括记录头、NULL 信息以及可变长度列的长度等信息。长列数据可能部分存放在溢出页，具体取决于行格式。表不是「每行一个文件」，MySQL 读写的基本单位也不是单独一行。

当所需页已经在 Buffer Pool，存储引擎可以从内存取。没有命中时要从磁盘读取。索引、数据页和缓存命中率因此都会影响同一条 SQL 的执行时间。

## 一次慢查询，先看经过了多少条记录

假设商城为这个查询准备了索引 `(user_id, id)`。它先找到用户 42 的索引范围，再沿着 id 的顺序读取。因为查询还需要 `total_amount`，该值不在这个二级索引里，InnoDB 需要根据索引记录里的主键查找聚簇索引，取得金额。这个过程通常叫回表。

```mermaid
flowchart LR
 A["user_id = 42"] --> B["定位二级索引范围"]
 B --> C["读取 id"]
 C --> D["按主键查聚簇索引"]
 D --> E["取得 total_amount"]
```

如果查询只需要 `id`，上面的索引包含筛选和返回所需的信息，优化器可能选择覆盖索引读取。把金额也加进索引有机会减少回表，但索引更宽会占用更多空间，写入时也要维护。是否值得增加，应该结合查询频率、写入量和实际执行计划判断。

注意，索引存在并不保证一定被选中。假如某个用户占了表里很大比例的数据，优化器估算扫描其他路径更便宜，可能选择不同方案。统计信息、数据分布和参数都可能影响判断。

## 用 EXPLAIN 看选择，再看实际执行

可以先在测试环境准备一张表，填入有代表性的数据后再观察。下面只有表结构，空表或少量数据通常不足以反映真实工作负载。

```sql
CREATE TABLE orders (
  id BIGINT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  total_amount DECIMAL(12, 2) NOT NULL,
  KEY idx_user_id_id (user_id, id)
) ENGINE = InnoDB;

EXPLAIN
SELECT id, total_amount
FROM orders
WHERE user_id = 42
ORDER BY id DESC
LIMIT 20;
```

先看 `key` 显示实际选择的索引，再结合 `type`、估计行数 `rows` 和 `Extra` 理解访问方式。`possible_keys` 表示候选索引，它本身不代表最终选用。`rows` 是估计值，不是实际扫描次数，也不能单凭一个字段判断查询快慢。

需要比较估计与实际时，再使用 `EXPLAIN ANALYZE`。它会执行查询，所以先在测试环境或确认负载可承受时运行。观察每个节点实际返回多少行、循环多少次、花费多少时间。如果上层只返回 20 行，下层却处理了大量数据，可以顺着执行计划继续查过滤、排序和索引的原因。

## 相同 SQL，为什么今天比昨天慢

一次查询经历的时间包括等待连接、服务端执行、数据传输等环节。执行计划相同，缓冲池里的页是否已经加载、磁盘是否繁忙、并发量是否增加，也可能让耗时不同。

排查时，我会先记录完整 SQL 和参数，再确认慢的是数据库执行还是应用拿连接。接着看执行计划、实际行数与等待情况。如果问题只出现在某些用户，还要检查这些用户的数据量是否和其他用户差别很大。带着具体参数复现，往往比先猜「索引失效了」更容易找到原因。

[MySQL 官方手册 · 执行计划输出](https://dev.mysql.com/doc/refman/8.4/en/explain-output.html) · [聚簇索引与二级索引](https://dev.mysql.com/doc/refman/8.4/en/innodb-index-types.html)

[MySQL 官方手册 · EXPLAIN](https://dev.mysql.com/doc/refman/8.4/en/explain.html) · [InnoDB 行格式](https://dev.mysql.com/doc/refman/8.4/en/innodb-row-format.html) · [Buffer Pool](https://dev.mysql.com/doc/refman/8.4/en/innodb-buffer-pool.html)
