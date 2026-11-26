商城后台有一张商品表，运营每天按上架时间翻查商品。第一页很快，翻到很后面却越来越慢。页面每次只展示 20 条，数据库为什么会做这么多事？

下面用 MySQL 8.4 和 InnoDB 讲一个示例，数据规模和耗时都需要在自己的环境测量。

## 偏移量越大，跳过的记录越多

假设商品按 `created_at` 和 `id` 倒序排列。

```sql
SELECT id, name, created_at
FROM products
WHERE shop_id = 12
ORDER BY created_at DESC, id DESC
LIMIT 100000, 20;
```

`LIMIT 100000, 20` 的意思是跳过前 100000 条符合条件的记录，再返回 20 条。数据库仍需要沿选定访问路径找到并跳过前面的记录。就算有适合排序的索引，偏移量很大时也要走过大量索引项。没有适合的排序索引时，还可能涉及更多扫描和排序工作。

```mermaid
flowchart LR
  A["满足店铺条件的记录"] --> B["按指定顺序找到记录"]
  B --> C["跳过前 100000 条"]
  C --> D["返回 20 条"]
```

这里 `id` 是唯一的次序补充。同一秒创建的多个商品，单靠 `created_at` 排序没有稳定的先后顺序。不同查询计划下，相同时间的记录可能被返回成不同顺序。

## 先做一个有实际用途的索引

```sql
CREATE INDEX idx_shop_created_id
ON products (shop_id, created_at, id);
```

等值限定 `shop_id` 之后，索引可以为后续排序提供候选访问路径。全倒序在适合的索引和条件下可通过反向扫描实现，实际是否选用取决于优化器估算、列选择和数据分布。

先比较浅页与深页，观察实际执行的行数。

```sql
EXPLAIN ANALYZE
SELECT id, name, created_at
FROM products
WHERE shop_id = 12
ORDER BY created_at DESC, id DESC
LIMIT 0, 20;

EXPLAIN ANALYZE
SELECT id, name, created_at
FROM products
WHERE shop_id = 12
ORDER BY created_at DESC, id DESC
LIMIT 100000, 20;
```

`EXPLAIN ANALYZE` 会执行查询，线上运行之前先评估负载。对比索引扫描行数、排序和回表情况，以及完整请求的延迟。优化器也可能选择别的计划，不能看到索引存在就假设它一定被使用。

## 顺序翻页可以带上上页游标

如果界面只需要「下一页」，可以把上一页最后一条的 `created_at` 和 `id` 带回来，作为下一次查询的边界。

```sql
SELECT id, name, created_at
FROM products
WHERE shop_id = 12
  AND (
    created_at < '2026-11-01 10:00:00'
    OR (created_at = '2026-11-01 10:00:00' AND id < 800)
  )
ORDER BY created_at DESC, id DESC
LIMIT 20;
```

示例假设 `created_at` 为非空字段，游标来自上一页最后一条。数据库可以从符合范围的位置向后找，不必每次从第一页跳过那么多记录。实际访问范围仍应以执行计划为准。

```mermaid
flowchart LR
  A["上一页末条时间和 id"] --> B["下一页请求携带游标"]
  B --> C["按索引范围查找"]
  C --> D["返回下一组记录"]
```

游标需要绑定相同的店铺筛选、排序方式和筛选条件。客户端不应自己改出超出权限范围的店铺条件，服务端仍要做权限检查。不同页面各自发起查询时，新增、删除和修改排序字段都可能改变可见结果。需要导出固定快照时，要另外设计快照或任务边界。

## 要跳到第 5000 页怎么办

游标适合顺序翻页，不能直接凭页号知道第 5000 页从哪个键开始。业务确实需要跳页时，可以保留偏移分页，并考虑先从较窄的覆盖索引取得主键，再按主键取详情。

```sql
SELECT p.id, p.name, p.created_at
FROM products AS p
JOIN (
  SELECT id, created_at
  FROM products
  WHERE shop_id = 12
  ORDER BY created_at DESC, id DESC
  LIMIT 100000, 20
) AS page_ids ON p.id = page_ids.id
ORDER BY page_ids.created_at DESC, page_ids.id DESC;
```

这种写法依然要跳过大量索引项。它可能减少被跳过记录的回表次数，收益取决于实际计划与表结构。外层仍要明确 `ORDER BY`，因为不能依赖子查询自然顺序。若必须提供大量随机页跳转，最好先量出访问频率和成本，再决定是否限制深页、引入预计算位置或调整产品交互。

[MySQL 8.4 手册 · LIMIT 优化](https://dev.mysql.com/doc/refman/8.4/en/limit-optimization.html) · [ORDER BY 优化](https://dev.mysql.com/doc/refman/8.4/en/order-by-optimization.html) · [EXPLAIN](https://dev.mysql.com/doc/refman/8.4/en/explain.html)
