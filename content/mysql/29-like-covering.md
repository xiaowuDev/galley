在 Agent 平台做搜索时，我写过这样一条条件：`name LIKE '%助手'`。有人看到后会说：前面有通配符，索引失效了。

这句话有道理，但说得太满。它通常不能像 `name LIKE '客服%'` 那样，利用索引排序直接确定一个连续的前缀范围。可如果查询需要的数据恰好都在索引里，优化器仍可能选择扫描整棵二级索引，边扫描边筛选。

「不能通过索引缩小查找范围」和「执行计划完全没有用索引」，是两件不同的事。

## 先建一个小例子

```sql
CREATE TABLE agent_search (
  id BIGINT PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  description VARCHAR(200) NOT NULL,
  KEY idx_name (name)
) ENGINE=InnoDB;

INSERT INTO agent_search VALUES
  (1, '客服助手', '回答客户问题'),
  (2, '数据助手', '清洗数据'),
  (3, '旅游助手', '查询行程');
```

`idx_name` 按名字排序，二级索引记录也携带主键。查询只要 `name` 或主键 `id` 时，这个索引可能已经包含返回所需的数据，不需要再根据主键回聚簇索引取行。这就叫覆盖索引。

## 前缀搜索为什么容易缩小范围

```sql
EXPLAIN SELECT name FROM agent_search WHERE name LIKE '客服%';
```

在适合的字符集、排序规则和执行计划下，数据库可以利用已知前缀寻找一段候选范围，再判断是否匹配。是否真的这样走，还要看优化器选择的计划。

但 `'%助手'` 的开头是不确定的。名字按整体排序后，以「助手」结尾的记录可能散落在索引的不同位置，不能简单地用一个连续前缀区间找到它们。

```mermaid
flowchart TD
  Q[查询 name LIKE 某个条件] --> P{条件是否有确定前缀}
  P -->|客服百分号| R[可能定位前缀范围]
  P -->|百分号助手| S[无法按开头确定范围]
  S --> C{所需列是否被索引覆盖}
  C -->|是| I[优化器可能扫描索引并过滤]
  C -->|否| T[可能选择扫描表并过滤]
  R --> E[以实际执行计划为准]
  I --> E
  T --> E
```

## 看看覆盖索引扫描

```sql
EXPLAIN SELECT name
FROM agent_search FORCE INDEX (idx_name)
WHERE name LIKE '%助手';
```

我在 MySQL 8.4.11 的小型实验表里看到 `type = index`、`key = idx_name`，`Extra` 有 `Using where; Using index`。这里的 `index` 表示执行计划选择扫描索引，不代表已经通过 `name` 定位到很小的范围；`Using where` 表示还要判断条件，`Using index` 表示查询使用了覆盖索引。

这个例子用了 `FORCE INDEX`，目的是展示这种访问路径可能存在，不是建议生产环境默认加提示。只有三行数据，不能据此判断真实业务中的性能。

如果再要求返回描述：

```sql
EXPLAIN SELECT name, description
FROM agent_search FORCE INDEX (idx_name)
WHERE name LIKE '%助手';
```

同一测试环境中，执行计划选择了 `type = ALL`，也就是扫描表。即使写了 `FORCE INDEX`，这个例子中也没有强行变成覆盖索引扫描，因为 `description` 并不在 `idx_name` 里；具体选择受 MySQL 版本、数据和计划影响。

```mermaid
flowchart LR
  N[二级索引 idx_name] --> A[只查 name 和主键]
  A --> B[索引包含所需列]
  B --> C[可能扫描索引并过滤]
  N --> D[还要查 description]
  D --> F[索引不含该列]
  F --> G[可能扫描表或采用其他计划]
```

## 真正需要判断的是扫描量

覆盖索引可以减少回表，但扫描整棵索引仍可能读取大量索引页。表越大、匹配条件越宽，开销就越可能明显。不要只看 `key` 有没有值，还要结合 `type`、预估或实际扫描行数、过滤比例和执行耗时判断。

如果产品确实需要按任意位置搜索，先确认搜索语义：是精确前缀、单词检索，还是中文任意子串？数据规模和更新频率又是多少？根据实际需求评估全文索引或专门的搜索方案，并核对分词、匹配规则和同步成本。

一条 SQL 走了索引，不等于它一定快；一条 SQL 没走索引，也不一定就是问题。先看它为了返回结果到底扫描了多少，再决定要不要改。

[MySQL 8.4 手册 · EXPLAIN 输出](https://dev.mysql.com/doc/refman/8.4/en/explain-output.html) · [索引与 LIKE](https://dev.mysql.com/doc/refman/8.4/en/index-btree-hash.html) · [索引提示](https://dev.mysql.com/doc/refman/8.4/en/index-hints.html)
