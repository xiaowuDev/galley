商城商品表里有很多条记录。现在用户想找编号为 810 的商品。如果从第一条开始逐行找，数据越多，要翻的东西就越多。

InnoDB 用索引缩小查找范围。今天从数据页出发，看看它怎么找到一条记录。下面的编号和页内容是示意，讨论对象是 MySQL 8.4 的 InnoDB。

## 一次读取先把页带进来

```sql
CREATE TABLE products (
  id BIGINT NOT NULL PRIMARY KEY,
  category_id BIGINT NOT NULL,
  name VARCHAR(100) NOT NULL,
  price DECIMAL(10,2) NOT NULL,
  KEY idx_category (category_id)
) ENGINE=InnoDB;

SELECT id, name, price FROM products WHERE id = 810;
```

InnoDB 按页组织索引和数据。实例默认页大小通常为 16 KiB，但可以在初始化时配置其他支持的大小。查询需要一个页时，如果 Buffer Pool 里已有该页，可以直接从内存访问。否则要把相应页从存储读入缓冲池。

```mermaid
flowchart LR
  A["查找 id 810"] --> B["定位索引页"]
  B --> C{"页在缓冲池？"}
  C -->|"是"| D["访问内存页"]
  C -->|"否"| E["从存储读取页"]
  E --> D
  D --> F["在页中查记录"]
```

页不只是记录的堆叠，还包含管理信息。记录按索引键组织，页目录帮助在页内缩小查找范围。图里把「页内查找」画成一步，真实实现还有记录头、槽和记录链等结构。

## 先找页，再在页里找记录

一棵索引树由多层页组成。根页和中间页帮助确定往哪个子页走，叶子页保存最终的索引记录。示意中，根页把编号分成几个范围，我们要找 810，就沿包含它的范围往下走。

```mermaid
flowchart TD
  R["根页：确定键的范围"]
  R --> I1["中间页：较小编号"]
  R --> I2["中间页：较大编号"]
  I2 --> L1["叶子页：700 至 799"]
  I2 --> L2["叶子页：800 至 899"]
  L2 --> P["定位 id 810 的记录"]
```

同一层叶子页按索引顺序关联。查一个连续范围时，定位到起点后可以继续沿顺序读取。相关页是否已经缓存、记录分布和执行计划，都会影响真实读取成本。

InnoDB 的普通索引使用 B+ 树结构。一个页能容纳多个目录项，减少从根走到叶子需要跨越的层数。具体树高受页大小、键宽、记录大小和页利用率影响。树高增加一层，也不能直接断言查询必然多一次物理磁盘 I/O，因为部分页可能已经在内存中。

## 聚簇索引和二级索引

这张表以主键 `id` 作为聚簇索引键，叶子页中有行数据。再看按分类找商品。

```sql
SELECT id, category_id
FROM products
WHERE category_id = 4;
```

`idx_category` 是二级索引。其记录包含二级索引列以及主键信息。上面的查询所需字段都在索引记录里，优化器可以考虑覆盖索引。如果还要 `name` 和 `price`，通常需要根据主键到聚簇索引取得完整行，这个过程常叫回表。

```mermaid
flowchart LR
  A["按 category_id 查二级索引"] --> B["得到主键 id"]
  B --> C{"所需列都在索引里？"}
  C -->|"是"| D["返回所需列"]
  C -->|"否"| E["按 id 查聚簇索引"]
  E --> F["取得 name 和 price"]
```

回表不是错误。需要读取完整行时，这就是正常路径。要不要把更多列放进索引，需要同时算索引大小、写入成本和查询频率。主键宽度也要考虑，因为主键信息会出现在二级索引中。

## B+ 树解决了什么

对等值查询，它可以逐层缩小候选范围。对范围查询，叶子记录的有序组织有利于从起点继续扫描。每页可容纳多个键，层数相对较少。

这不代表所有数据结构都不适合索引。哈希索引适合特定等值访问，却不提供同样的有序范围扫描能力。MySQL 的不同存储引擎和特殊索引有不同实现。这里讨论的是 InnoDB 普通索引，执行时是否走索引还由优化器决定。

```sql
EXPLAIN ANALYZE
SELECT id, name, price
FROM products
WHERE category_id = 4
ORDER BY id
LIMIT 20;
```

在测试数据中看实际行数、使用的索引和耗时。示例表只有少量数据时，全表扫描可能更便宜，这不说明索引结构失效。

[MySQL 8.4 手册 · 索引物理结构](https://dev.mysql.com/doc/refman/8.4/en/innodb-physical-structure.html) · [聚簇索引与二级索引](https://dev.mysql.com/doc/refman/8.4/en/innodb-index-types.html) · [B 树与哈希索引](https://dev.mysql.com/doc/refman/8.4/en/index-btree-hash.html)
