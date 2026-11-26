商品详情页打开得慢，我在日志里找到一条 SELECT。把 SQL 单独跑出来，它只返回一条记录。既然只返回一条，为什么还会慢？

返回行数只是结果。数据库在返回之前可能检查了很多行。下面用 MySQL 8.4 和 InnoDB，跟着一条查询看连接、解析、优化和执行。

## 先看业务要找什么

```sql
CREATE TABLE catalog_item (
  id BIGINT PRIMARY KEY,
  shop_id BIGINT NOT NULL,
  sku VARCHAR(60) NOT NULL,
  name VARCHAR(200) NOT NULL,
  KEY idx_shop_sku (shop_id, sku)
) ENGINE=InnoDB;

SELECT id, name
FROM catalog_item
WHERE shop_id = 12 AND sku = 'SEA-001';
```

条件是店铺和规格编码。如果规格编码只在单店内唯一，就不能只按 sku 查完后再忽略店铺归属。合适的约束和索引要反映业务规则。例如确实要求单店内唯一时，可以评估唯一索引 `(shop_id, sku)`。

## SQL 到结果的路径

```mermaid
flowchart LR
 A["客户端建立连接"] --> B["身份与权限检查"]
 B --> C["解析语法和对象"]
 C --> D["优化器选择访问路径"]
 D --> E["执行器向存储引擎请求数据"]
 E --> F["取到结果并返回"]
```

连接阶段验证客户端身份。SQL 解析阶段检查语法，随后解析表、列等对象并进行权限相关检查。优化器根据索引、统计信息和成本估算选择计划。执行器与存储引擎交互，获取符合条件的行。

这是一条方便理解的路径。不同语句、协议和内部优化会带来细节差异。MySQL 8.4 已没有旧版的查询缓存，不应把它画成当前版本的默认查询步骤。

## 为什么可能选错路

假设一个店铺有大量规格，另一个店铺只有几条。即使 SQL 结构相同，条件对应的数据分布也可能不同。优化器利用统计信息估算成本，但估算不是实际运行结果。

```sql
EXPLAIN
SELECT id, name
FROM catalog_item
WHERE shop_id = 12 AND sku = 'SEA-001';
```

先看可能使用的索引、实际选择的 key、估算行数和附加信息。选择 `idx_shop_sku` 后，`name` 不在这个二级索引里，通常还需要根据主键读取聚簇索引中的行。索引能否覆盖、是否值得把列加入索引，需要结合读写成本判断。

```sql
EXPLAIN ANALYZE
SELECT id, name
FROM catalog_item
WHERE shop_id = 12 AND sku = 'SEA-001';
```

`EXPLAIN ANALYZE` 会执行语句，并展示实际行数、循环和耗时。线上执行前先评估查询本身的成本。样本表只有几行时，优化器可能认为全表扫描更便宜。不要为了让示例「一定走索引」而忽略真实数据分布。

## 慢在哪里

```mermaid
flowchart TD
 A["请求慢"] --> B{"连接等待还是 SQL 执行慢"}
 B -->|"连接"| C["看连接池、连接数与网络"]
 B -->|"SQL"| D["看执行计划和扫描行数"]
 D --> E{"存在锁等待吗"}
 E -->|"有"| F["查持锁事务与等待关系"]
 E -->|"没有"| G["查排序、回表、缓存与 I/O"]
 F --> H["复测完整请求"]
 G --> H
```

一条查询慢，可能是扫描范围太大，也可能在等待锁，或者数据库之外的连接池、网络和应用处理占了时间。先看请求端到端耗时，再结合慢查询日志、计划和实例指标定位。

改完索引后，用相同参数、相近数据分布和并发条件重测。还要观察写入与存储的代价。只看到这条 SELECT 变快，并不足以判断整个系统受益。

[MySQL 8.4 手册 · EXPLAIN](https://dev.mysql.com/doc/refman/8.4/en/explain.html) · [优化器统计信息](https://dev.mysql.com/doc/refman/8.4/en/optimizer-statistics.html) · [索引使用](https://dev.mysql.com/doc/refman/8.4/en/mysql-indexes.html)
