运营问我，某家店到底成交了多少笔订单。我写了一条 `COUNT`，很快返回一个数字。后来才想到，还没问清楚「多少笔」到底要数订单行、已填写手机号的行，还是去重后的用户。

数字查得快，口径也得对。下面用 MySQL 8.4 的 InnoDB 表举例。

## 三行数据先数一遍

```sql
CREATE TABLE order_sample (
  id BIGINT PRIMARY KEY,
  buyer_id BIGINT,
  phone VARCHAR(30)
) ENGINE=InnoDB;

INSERT INTO order_sample VALUES
  (1, 10, '13800000001'),
  (2, 10, NULL),
  (3, 11, '13800000002');
```

```sql
SELECT COUNT(*) AS rows_total,
       COUNT(1) AS rows_constant,
       COUNT(phone) AS rows_with_phone,
       COUNT(DISTINCT buyer_id) AS buyers
FROM order_sample;
```

结果依次是 3、3、2、2。`COUNT(*)` 数结果集的行。`COUNT(1)` 对每行都有非 NULL 常量，也得到行数。`COUNT(phone)` 忽略 NULL。`COUNT(DISTINCT buyer_id)` 数不同的非 NULL 买家编号。

```mermaid
flowchart LR
  A["三条订单行"] --> B["COUNT(*) = 3"]
  A --> C["COUNT(phone) = 2"]
  A --> D["COUNT DISTINCT buyer_id = 2"]
```

如果先 JOIN 订单商品表，一笔订单有三条明细，就可能变成三行。此时 `COUNT(*)` 数的是连接后的行。想数订单，需要先把粒度理清，再考虑 `COUNT(DISTINCT order_id)` 或先聚合明细。去重是业务要求时才加，因为它也有计算成本。

## COUNT(*) 和 COUNT(1) 谁更快

MySQL 官方文档说明，InnoDB 对 `COUNT(*)` 与 `COUNT(1)` 的处理相同。先选清楚表达意图的写法，再观察执行计划。没有必要为了追求性能，把所有 `COUNT(*)` 机械地换成 `COUNT(1)`。

为什么表里已有三行，还要查才能知道有几行？并发事务可能处在不同的一致性读视图里，看到的可见行数未必相同。因此 InnoDB 没有一个能直接满足所有事务快照的精确总行数。

对于没有其他过滤条件的单表 `COUNT(*)`，InnoDB 通常会遍历可用的最小二级索引。若没有二级索引，则扫描聚簇索引。实际访问路径还要看版本、条件和优化器计划。

## 加上业务条件

```sql
SELECT COUNT(*)
FROM shop_orders
WHERE shop_id = 12 AND status = 'PAID';
```

如果经常按店铺和状态统计，可以评估 `(shop_id, status)` 索引，让数据库只扫描目标范围内的索引记录。索引能缩小范围，并不会把任意条件的精确计数变成免费的常量读取。

同一查询如果需要 JOIN 多张表，要检查关联是否放大行数。按城市求用户数时，也不能把各店铺的去重用户数相加。同一个人在两家店下单，城市级统计应按城市粒度重新去重。

## 报表慢了怎么办

```mermaid
flowchart TD
  A["先确认统计口径和时间范围"] --> B["看查询计划和实际扫描行数"]
  B --> C{"查询频率和延迟能接受吗"}
  C -->|"能"| D["直接计算"]
  C -->|"不能"| E["评估汇总表或缓存"]
  E --> F["明确更新、补算和一致性"]
```

高频大范围统计可以考虑汇总表或缓存。但新增、取消、退款和迟到数据会影响结果，需要明确更新时间、补算方式和允许的误差。需要严格实时的计数时，维护集中计数器也可能产生写入争用。先测量实际负载，再选方案。

[MySQL 8.4 手册 · COUNT](https://dev.mysql.com/doc/refman/8.4/en/aggregate-functions.html#function_count) · [EXPLAIN](https://dev.mysql.com/doc/refman/8.4/en/explain.html) · [InnoDB 一致性读](https://dev.mysql.com/doc/refman/8.4/en/innodb-consistent-read.html)
