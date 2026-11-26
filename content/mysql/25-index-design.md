Agent 工作台里有一张任务表。运营按企业和状态筛选任务，再按创建时间倒序查看。数据量一大，列表越来越慢。我的第一反应是「给每个字段都建个索引」。后来才发现，字段都被索引覆盖，不等于这条查询就有一条合适的路。

这篇以 MySQL 8.4 的 InnoDB 为例，从一条列表查询出发，理解聚簇索引、二级索引、联合索引和覆盖索引。表结构是教学示例。

## 从一条查询开始

```sql
CREATE TABLE agent_task (
  id BIGINT PRIMARY KEY,
  tenant_id BIGINT NOT NULL,
  status VARCHAR(20) NOT NULL,
  created_at DATETIME NOT NULL,
  title VARCHAR(200) NOT NULL,
  KEY idx_tenant_status_time (tenant_id, status, created_at)
) ENGINE=InnoDB;

SELECT id, created_at
FROM agent_task
WHERE tenant_id = 42 AND status = 'READY'
ORDER BY created_at DESC, id DESC
LIMIT 20;
```

这个索引先按企业排列，同一企业内部按状态排列，再按时间排列。InnoDB 的二级索引记录还包含主键信息。筛出企业和状态后，优化器可以考虑沿时间和主键顺序读取。

```mermaid
flowchart LR
 A["tenant_id 42"] --> B["status READY"]
 B --> C["created_at 和主键顺序"]
 C --> D["返回需要的索引字段"]
```

这是可供优化器考虑的一条路径。实际是否选用，要看执行计划、数据量和统计信息。

## 聚簇索引存什么

InnoDB 有一棵聚簇索引。表有主键时，主键通常作为聚簇索引键，叶子页中有行数据。没有主键时，InnoDB 会寻找合适的非空唯一索引，否则使用内部生成的聚簇索引。

二级索引叶子记录包含二级索引列及主键信息。只查询 `id` 和 `created_at` 时，示例索引可能覆盖所需字段。如果还要取 `title`，通常要根据主键读取聚簇索引中的行，这就是常说的回表。

```sql
EXPLAIN ANALYZE
SELECT id, created_at, title
FROM agent_task
WHERE tenant_id = 42 AND status = 'READY'
ORDER BY created_at DESC, id DESC
LIMIT 20;
```

`EXPLAIN ANALYZE` 会执行查询。测试前先确认查询成本，关注实际扫描行数与返回行数。表只有几行时，优化器可能认为全表扫描更便宜。

## 联合索引的列顺序

`(tenant_id, status, created_at)` 可以形成以 `tenant_id` 开头的索引前缀。只按 `tenant_id` 查，和按 `tenant_id, status` 查，都有可能使用这棵索引。

如果只按 `status` 查询，不能直接认为它与从第一列开始定位的成本相同。某些条件下优化器可以考虑跳跃扫描等方案，是否使用由版本、条件、统计信息和成本共同决定。

范围条件后面的列也不能一概说成「完全失效」。它们未必继续缩小同一个连续范围，但仍可能用于索引条件过滤、覆盖查询或排序。具体要看执行计划，而不是只背一句口诀。

## 唯一索引与业务约束

如果一个企业的外部任务编号不能重复，可以让数据库参与保护这个规则。

```sql
ALTER TABLE agent_task
ADD COLUMN external_id VARCHAR(64) NOT NULL,
ADD UNIQUE KEY uk_tenant_external (tenant_id, external_id);
```

这是示例 DDL。已有数据的表要先评估默认值、历史重复数据和在线变更方案。唯一约束能处理并发插入时的重复竞争，但应用仍要识别冲突，并按业务语义返回结果或复用已有任务。

## 索引越多越好吗

每次插入、删除和相关列更新，数据库都要维护相应索引。索引占磁盘和缓存，主键宽度也会影响二级索引成本。把 `title` 加进索引可能减少某个查询的回表，却会增加索引体积和写入成本。

```mermaid
flowchart TD
 A["找高频或高成本查询"] --> B["记录筛选、排序和返回字段"]
 B --> C["查看已有索引与执行计划"]
 C --> D["选择候选索引"]
 D --> E["用代表性数据测读写和空间"]
 E --> F["观察上线后的实际负载"]
```

建索引前先找真实查询，确认过滤条件、排序和返回字段，再用代表性数据比较。一次成功的 EXPLAIN 只是一个数据分布和参数下的结果。数据增长后，还要继续观察。

[MySQL 8.4 手册 · 联合索引](https://dev.mysql.com/doc/refman/8.4/en/multiple-column-indexes.html) · [聚簇和二级索引](https://dev.mysql.com/doc/refman/8.4/en/innodb-index-types.html) · [索引条件下推](https://dev.mysql.com/doc/refman/8.4/en/index-condition-pushdown-optimization.html)
