商城里有一百万件商品，按商品名找一件。如果每次都从头翻到尾，东西越多，找得越慢。索引就是为常用的查找路径准备的数据结构，能少走多少路，要看查询条件和实际执行计划。

## 从一页数据走到 B+ 树

InnoDB 的索引以页组织。B+ 树上层记录键和指向下层页的位置，叶子层保存索引记录。查找时从根页逐层缩小范围，范围扫描则可以沿叶子页继续向前。

```mermaid
flowchart TD
 R["根页：按键缩小范围"] --> I1["中间页"]
 R --> I2["中间页"]
 I1 --> L1["叶子页：索引记录"]
 I1 --> L2["叶子页：索引记录"]
 L1 --- L2
```

树的高度取决于键大小、页利用率和数据量。B+ 树能在一个页里存放多个键，减少树高带来的随机读取。单表两千万行不是 MySQL 的硬限制。是否要拆表，得看数据大小、索引、查询延迟、维护窗口和实际负载。

## 聚簇索引与二级索引

InnoDB 通常以主键组织聚簇索引。二级索引包含主键值。用二级索引找到主键后，如果 SELECT 需要的列不在索引里，还得回聚簇索引取数据。查询需要的列都在索引中时，可能形成覆盖索引。

```sql
CREATE INDEX idx_user_status_id ON orders(user_id, status, id);
EXPLAIN SELECT id FROM orders
WHERE user_id = 42 AND status = 'PAID'
ORDER BY id DESC LIMIT 20;
```

联合索引按列的顺序排列。上面的索引适合先限定 user_id，再限定 status 的访问。跳过前面的列、对索引列做函数运算、隐式类型转换、前导通配符 LIKE，都可能让优化器无法有效利用相应索引范围。实际是否使用索引，最终看执行计划和数据分布。

## 分页和计数

`LIMIT 100000, 20` 要找到前面大量记录再跳过。顺序翻页时，可以记录上一页最后一个 id，用 `WHERE id < ? ORDER BY id DESC LIMIT 20` 继续读取。排序字段必须明确且能稳定区分记录，并配合索引。数据不断变化时，跨请求翻页仍要考虑新增和删除。

在 InnoDB 中，COUNT(*) 需要统计当前事务可见的行，没有一个适用于所有事务的即时精确行数。COUNT(1) 和 COUNT(*) 一般由优化器同样处理，COUNT(列) 则不计该列为 NULL 的行。先确认语义，再看执行计划。

[MySQL 官方手册 · InnoDB 索引](https://dev.mysql.com/doc/refman/8.4/en/innodb-index-types.html) · [索引使用](https://dev.mysql.com/doc/refman/8.4/en/mysql-indexes.html) · [COUNT](https://dev.mysql.com/doc/refman/8.4/en/aggregate-functions.html#function_count) · [LIMIT 优化](https://dev.mysql.com/doc/refman/8.4/en/limit-optimization.html)
