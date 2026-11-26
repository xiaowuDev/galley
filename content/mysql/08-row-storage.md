数据中台有一张导入明细表。每条记录有流水编号、来源名称和一段原始说明。导入测试时，十万条短说明很快就写完，换成长文本后，表占用的空间和读取表现都变了。行数一样，为什么结果差这么多？

要回答这个问题，先得看 InnoDB 怎么把一行放到页里。下面以 MySQL 8.4 的 InnoDB 为例，表结构和数据都是讲解示例。

## 先建一张可以观察的表

```sql
CREATE TABLE import_item (
  id BIGINT NOT NULL,
  source_name VARCHAR(64) NOT NULL,
  note VARCHAR(500) NULL,
  raw_data TEXT,
  PRIMARY KEY (id),
  KEY idx_source (source_name)
) ENGINE=InnoDB ROW_FORMAT=DYNAMIC;

INSERT INTO import_item (id, source_name, note, raw_data)
VALUES (101, 'bank-a', NULL, 'sample payload');
```

`id` 是主键，`source_name` 有二级索引，`note` 可以是 NULL，`raw_data` 是可能很长的文本。表里选了 DYNAMIC 行格式。不同格式处理长列的方式不同，后面的讨论要记住这个前提。

可以在测试库里查看实际设置。

```sql
SHOW CREATE TABLE import_item;
SHOW TABLE STATUS LIKE 'import_item';
SHOW VARIABLES LIKE 'innodb_page_size';
```

`SHOW TABLE STATUS` 展示的是表级统计，不能拿它直接当作某一条记录的精确字节数。页大小在创建实例时确定，默认通常是 16 KiB，具体以实例值为准。

## 从表走到记录

InnoDB 把数据和索引组织在页中。一个索引包含多层页。根据主键查找时，先沿聚簇索引定位到叶子页，再在页中找到对应记录。

```mermaid
flowchart TD
  A["表空间"] --> B["聚簇索引"]
  B --> C["根页和中间页"]
  C --> D["叶子页"]
  D --> E["记录 id 101"]
  D --> F["其他记录"]
```

InnoDB 在表有主键时使用主键作为聚簇索引。没有主键时，会选择合适的非空唯一索引。再没有，则生成隐藏的聚簇索引。聚簇索引叶子页中的记录包含行数据。索引页之间的逻辑顺序不等于磁盘上的文件位置一定连续。

一个页里不只放业务字段。页还有用于管理自身和记录位置的结构。页内记录按键组织，页目录帮助缩小查找范围。插入、删除和页分裂之后，不能以「记录写入顺序」推断它在文件中的物理位置。

## 一条记录除了字段还有什么

一条记录中有记录头、与字段长度和 NULL 有关的信息，以及字段值。这里画的是理解用途的示意图，并非对每种行格式的逐字节布局承诺。

```mermaid
flowchart LR
  A["记录管理信息"] --> B["可变长度和 NULL 信息"]
  B --> C["id / source_name / note / raw_data"]
  C --> D["事务相关隐藏字段"]
```

对可变长度列，InnoDB 需要知道值占了多少字节，才能正确找到下一个字段。可以为 NULL 的列需要记录空值状态。实际字节数还受字符集影响，比如一个中文字符在 utf8mb4 下通常占多个字节，不能用字符串字符数直接估算整行大小。

InnoDB 聚簇索引记录还包含内部事务相关信息，用于版本管理。应用 SQL 中看不到这些隐藏字段，估算存储成本时也不能假设行里只有建表语句写出的业务列。

`NULL` 和空字符串含义不同。前者表示没有值，后者是长度为零的字符串。查询结果、聚合和索引行为都可能因此不同。

```sql
SELECT
  COUNT(*) AS all_rows,
  COUNT(note) AS rows_with_note
FROM import_item;
```

插入示例只有一行时，`COUNT(*)` 为 1，而 `COUNT(note)` 为 0。前者数行，后者只数 `note` 非 NULL 的值。

## 长文本会发生什么

页空间有限。当一行的可变长度列较长，InnoDB 可能把部分列值放到页外，行内保留指向页外数据的位置。DYNAMIC 与 COMPACT 在长列页外存储的细节上有区别。是否发生页外存储，还受实际列长度、整行大小、页大小和行格式影响。

```mermaid
flowchart LR
  A["聚簇索引叶子页中的记录"] --> B["普通字段与页外数据指针"]
  B --> C["页外存放的长列数据"]
```

这会影响读取成本。如果查询只取 `id` 和 `source_name`，且选择的二级索引能覆盖查询，可能不用读取完整行和长文本。如果使用 `SELECT *`，需要返回 `raw_data`，执行过程就需要获得该列完整值。实际读取多少页仍要通过执行计划和监控观察。

```sql
EXPLAIN ANALYZE
SELECT id, source_name
FROM import_item
WHERE source_name = 'bank-a'
ORDER BY id
LIMIT 20;
```

这里的二级索引包含索引列以及对应主键信息。请在自己的版本和数据分布上查看计划，确认使用哪个索引、实际扫描多少行。示例中的几行数据太少，优化器未必选择索引。

## 写入为什么也会受到影响

较长的行占用更多页空间，索引键越宽，一个页能容纳的索引记录通常越少。主键还会出现在二级索引记录中，所以主键很宽时，每个二级索引的空间成本也会增加。

但不能只看单行大小就下结论。字符集、压缩、页填充情况、二级索引数量、更新方式和磁盘缓存都可能改变结果。把短文本和长文本放到相同配置的测试环境，分别测导入耗时、表与索引大小以及查询延迟，才知道这个业务里哪一项最值得优化。

这篇先把记录放回页里。下一步看二级索引找到主键后，为什么还会有一次回表。

[MySQL 8.4 手册 · InnoDB 行格式](https://dev.mysql.com/doc/refman/8.4/en/innodb-row-format.html) · [聚簇与二级索引](https://dev.mysql.com/doc/refman/8.4/en/innodb-index-types.html) · [InnoDB 文件空间管理](https://dev.mysql.com/doc/refman/8.4/en/innodb-file-space.html)
