商城订单页出了慢查询。表上明明建了索引，为什么执行计划还是扫描了很多行？

先把话说准。索引存在，只代表优化器多了一个可选的访问路径。它是否被选择、能缩小多少范围、是否需要回表，得看 SQL、数据分布和执行计划。下面使用 MySQL 8.4、InnoDB，表名和数据都是示例。

## 从一条订单查询开始

```sql
CREATE TABLE shop_orders (
  id BIGINT PRIMARY KEY,
  shop_id BIGINT NOT NULL,
  status VARCHAR(20) NOT NULL,
  created_at DATETIME NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  KEY idx_shop_status_time (shop_id, status, created_at),
  KEY idx_created_at (created_at)
) ENGINE=InnoDB;
```

后台要查某家店的已付款订单。

```sql
EXPLAIN ANALYZE
SELECT id, created_at
FROM shop_orders
WHERE shop_id = 12 AND status = 'PAID'
  AND created_at >= '2026-11-01'
  AND created_at < '2026-12-01';
```

`idx_shop_status_time` 先按店铺、再按状态、最后按时间组织。前两个条件给出等值，第三个给出范围。InnoDB 二级索引记录也包含主键，因此这个查询可能由索引覆盖。是否实际选择它，仍要看计划。

```mermaid
flowchart LR
  A["shop_id = 12"] --> B["status = PAID"]
  B --> C["created_at 的日期范围"]
  C --> D["读取索引中的主键和时间"]
```

## 条件跳过一列会怎样

如果只给 `shop_id` 和 `created_at`，中间没有限定 `status`，索引中的时间分散在不同状态组里。优化器可能先利用 `shop_id` 缩小范围，再筛时间。它也可能选择其他路径。不能因为时间列在索引里，就认定三个条件都被用来定位范围。

MySQL 对某些查询还有跳跃扫描等优化，能否使用有条件限制。把结论说成「联合索引跳过任何一列就完全不能用」会漏掉这些情况。

## 函数和类型转换

```sql
SELECT id FROM shop_orders
WHERE DATE(created_at) = '2026-11-01';
```

对列计算函数后，普通时间索引通常不能直接以原始列值构造同样的连续范围。对于按自然日查时间，可以写成左闭右开区间。

```sql
SELECT id FROM shop_orders
WHERE created_at >= '2026-11-01'
  AND created_at < '2026-11-02';
```

如果业务时区与存储时区不同，要先确定日期边界再转换。函数索引或生成列可以支持其他查询形态，但需要评估维护成本。

字符列跟数字比较时，隐式类型转换也可能让索引访问变差。例如字符串编号包含前导零时，`'0012'` 和数字 `12` 的业务含义可能不同。让参数类型与列一致，既有利于正确性，也方便优化器使用索引。

## 前缀模糊与 OR

`LIKE 'abc%'` 可能构造索引范围，`LIKE '%abc%'` 没有确定的开头，普通 B 树通常难以直接定位前缀。全文检索、专用搜索服务或其他索引方案适用于不同需求，不能简单用一个 B 树解决任意包含搜索。

`OR` 两侧如果分别有可用索引，优化器可能考虑 Index Merge。如果某一侧需要扫描大量数据，全表扫描也可能更便宜。条件是否命中多数行、是否要回表，以及统计信息是否准确，都影响最终选择。

## 用计划回答问题

```mermaid
flowchart TD
  A["慢查询"] --> B["确认条件、参数类型和目标结果"]
  B --> C["EXPLAIN 查看访问路径"]
  C --> D["在安全环境用 EXPLAIN ANALYZE 对照实际行数"]
  D --> E["改写或调整索引"]
  E --> F["相同数据和参数重新测量"]
```

重点看选择了哪个索引、访问范围有多大、实际读取多少行、返回多少行，以及有没有额外排序。数据分布发生变化后，旧计划可能不再合适。索引也有写入和存储成本，上线新索引之前要结合现有查询一起评估。

[MySQL 8.4 手册 · 索引使用](https://dev.mysql.com/doc/refman/8.4/en/mysql-indexes.html) · [联合索引](https://dev.mysql.com/doc/refman/8.4/en/multiple-column-indexes.html) · [范围优化](https://dev.mysql.com/doc/refman/8.4/en/range-optimization.html) · [EXPLAIN](https://dev.mysql.com/doc/refman/8.4/en/explain.html)
