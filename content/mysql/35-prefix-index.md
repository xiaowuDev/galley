企业数据平台存了许多外部任务编号。编号可能很长，但大家经常按完整编号查任务。给整列建索引会占用空间，能不能只取开头几位？

可以考虑前缀索引。不过，前缀省下来的空间，可能要用更多候选记录和回表来交换。如果前面几位都一样，索引虽然建好了，帮助可能有限。

下面用 MySQL 8.4、InnoDB 做一个小实验。样本只有几行，主要为了看懂行为；真实选择必须根据业务数据和查询负载验证。

## 先看前缀能区分多少编号

```sql
CREATE TABLE prefix_demo (
  id INT PRIMARY KEY,
  code VARCHAR(40),
  KEY idx_code (code(4))
) ENGINE=InnoDB;

INSERT INTO prefix_demo VALUES
  (1, 'AGNT-001'),
  (2, 'AGNT-002'),
  (3, 'OTAA-001'),
  (4, NULL),
  (5, NULL);
```

`idx_code (code(4))` 索引字符串的前四个字符。对非二进制字符串，前缀长度按字符指定；二进制字符串则按字节。实际可建索引的长度上限仍受字符集、行格式和引擎限制。

```sql
SELECT
  COUNT(*) AS total_rows,
  COUNT(code) AS nonnull_rows,
  COUNT(DISTINCT code) AS full_values,
  COUNT(DISTINCT LEFT(code, 4)) AS prefix_values
FROM prefix_demo;
```

本地实验得到：总共 5 行，非空编号 3 个，完整编号有 3 个不同值，前四位只有 2 个不同值。`COUNT(DISTINCT ...)` 不把 NULL 算进去，因此比较区分度时，要把 NULL 单独统计，不能拿这个结果直接除以总行数却忘了它们。

`AGNT-001` 和 `AGNT-002` 前四位相同。查其中一个时，索引前缀能帮助缩小候选范围，数据库仍需判断完整编号。

```mermaid
flowchart LR
  Q[查找 AGNT-001] --> I[前缀索引定位 AGNT]
  I --> A[候选：AGNT-001]
  I --> B[候选：AGNT-002]
  A --> F[检查完整值]
  B --> F
  F --> R[返回匹配记录]
```

## 看执行计划，别只看索引名

```sql
EXPLAIN
SELECT code FROM prefix_demo FORCE INDEX (idx_code)
WHERE code = 'AGNT-001';
```

在本地 MySQL 8.4.11 实验中，计划选择了 `idx_code`，`Extra` 显示 `Using where`，没有显示 `Using index`。索引只保存前缀，不能仅凭它返回或判断任意完整编号；引擎还需要获取完整值做判断。

这里用 `FORCE INDEX` 是为了观察这条访问路径，不能据此判断优化器在生产环境一定会选它。数据量、分布、字符集、排序规则、版本和查询字段都会影响计划。生产环境应结合 `EXPLAIN ANALYZE`、实际扫描行数和写入成本测量，而不是只看 `key` 一栏。

## 前缀取多长

可以在代表性数据上，比较几个候选长度的不同值数量。

```sql
SELECT
  COUNT(code) AS nonnull_rows,
  COUNT(DISTINCT code) AS full_values,
  COUNT(DISTINCT LEFT(code, 4)) AS prefix_4,
  COUNT(DISTINCT LEFT(code, 8)) AS prefix_8,
  COUNT(DISTINCT LEFT(code, 12)) AS prefix_12
FROM prefix_demo;
```

如果编号都以 `AGNT-` 开头，前四个字符几乎无法区分任务；更长的前缀可能更有帮助，但索引也会更大。不同值数量只是一个粗略指标。即使总体区分度不错，热点前缀下仍可能堆积大量记录，所以还要检查频繁查询的值、候选行数和响应时间。

比较值时还要留意列的排序规则：大小写、重音等是否被视为相等，会影响统计和唯一约束。表达式 `LEFT(code, n)` 的统计适合作为初步观察，并不能代替实际索引上的执行计划和负载测试。

## 唯一前缀索引不是完整编号唯一

如果给 `code(4)` 建唯一索引，约束检查针对前四个字符。两个不同完整值 `AGNT-001` 和 `AGNT-002` 的前缀相同，会发生冲突。因此，唯一前缀索引表达的是「前缀必须不同」，并不能直接满足「完整编号不能重复」这个业务规则。

对于业务幂等键，应优先按真正的唯一范围设计约束。比如，如果外部编号在不同平台之间可能相同，就需要先确定业务上是否应该由平台标识加完整编号一起唯一，而不是为了缩小索引随意截断。

## NULL 和空字符串不是一回事

`code` 允许 NULL，所以示例中可以有两条 NULL。MySQL 的唯一索引也允许可空列出现多个 NULL；如果业务要求每个任务都必须有编号，仅靠一个可空的唯一索引不够，还要考虑 `NOT NULL` 和实际约束。

不应该为了一个笼统的「性能更好」结论，把所有 NULL 都替换成空字符串。NULL 可以表达未知或不存在，空字符串是一个具体的字符串值；两者对查询、聚合和唯一约束的含义不同。字段是否允许 NULL 应先由业务含义决定，再测量存储和查询影响。

```mermaid
flowchart TD
  D[准备给长编号建索引] --> N{编号是否必须存在}
  N -->|必须| NN[考虑 NOT NULL 与业务约束]
  N -->|可缺省| U[明确 NULL 的业务语义]
  NN --> P[比较完整索引和前缀索引]
  U --> P
  P --> T[测量区分度、候选行和写入成本]
  T --> C{是否承担唯一性约束}
  C -->|是| F[确认约束覆盖完整业务键]
  C -->|否| E[按真实查询评估方案]
```

索引设计没有一个对所有表都成立的前缀长度。先理解编号生成规则，再拿有代表性的数据和 SQL 去测试，才能知道省下的空间是否值得付出更多扫描。

[MySQL 8.4 手册 · CREATE INDEX](https://dev.mysql.com/doc/refman/8.4/en/create-index.html) · [CREATE TABLE 与唯一约束](https://dev.mysql.com/doc/refman/8.4/en/create-table.html) · [SHOW INDEX](https://dev.mysql.com/doc/refman/8.4/en/show-index.html)
