数据中台接入一份资料，字段里既有中文，也有一大段原始文本。建表时有人问我，`VARCHAR(20)` 到底能放多少字？另一位同事又问，为什么把几个 VARCHAR 都设成很大，建表就报错？

下面在隔离的 MySQL 8.4.11 实例中，用 InnoDB、utf8mb4 和 DYNAMIC 行格式做实验。具体限制还与字符集、其他列、行格式和页大小有关。

## 一个字符占几个字节

```sql
CREATE TABLE row_demo (
  id BIGINT PRIMARY KEY,
  note VARCHAR(20) NULL,
  raw_data TEXT
) ENGINE=InnoDB ROW_FORMAT=DYNAMIC DEFAULT CHARSET=utf8mb4;

INSERT INTO row_demo VALUES
  (1, '海鸟A', REPEAT('x', 12000)),
  (2, NULL, '');
```

这条测试数据里的「海鸟A」有三个字符。用两个函数观察。

```sql
SELECT id, CHAR_LENGTH(note) AS characters,
       LENGTH(note) AS bytes, note IS NULL AS is_null
FROM row_demo
ORDER BY id;
```

在我的测试中，第一行的字符数是 3、字节数是 7。两个汉字各占 3 字节，字母 A 占 1 字节。第二行的两个长度结果是 NULL，`is_null` 为 1。

`VARCHAR(20)` 的 20 表示字符数上限，不是承诺每个字符只占 1 字节。utf8mb4 中不同字符的编码长度也不完全相同。应用校验时要分清字符数、字节数和业务要求。

```mermaid
flowchart LR
 A["字符串：海鸟A"] --> B["CHAR_LENGTH：3 个字符"]
 A --> C["LENGTH：7 个字节"]
 C --> D["字符集与内容决定字节数"]
```

## NULL 和空字符串

测试中的第二行 `note` 为 NULL，`raw_data` 为空字符串。它们是不同值。

```sql
SELECT COUNT(*) AS all_rows,
       COUNT(note) AS notes_present
FROM row_demo;
-- 测试结果：2、1
```

`COUNT(*)` 数结果集中的行，`COUNT(note)` 只数该列非 NULL 的行。行记录需要有表示可空列状态的信息。不要用「NULL 一定占几个字节」替整行空间做粗暴估算，字段声明、行格式和存储布局都需要考虑。

## 字段长度与整行限制

```sql
CREATE TABLE row_too_wide (
  a VARCHAR(20000),
  b VARCHAR(20000)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

在本次 MySQL 8.4.11 测试中，这个定义报错 1074，提示列长度过大。具体错误及允许的定义会受列类型、字符集和其他条件影响。

MySQL 对表的内部行大小有上限，InnoDB 页面内可用的记录空间还有自己的约束。多个 VARCHAR 共享整行空间，各字段还需要额外信息。不能把一个计算出来的「最大 n」当成所有表都能使用的固定值。

```mermaid
flowchart TD
 A["声明多个字符串列"] --> B["字符集决定最大字节需求"]
 B --> C["列和长度信息共同计入行大小约束"]
 C --> D["InnoDB 页大小与行格式进一步影响存储"]
 D --> E["按实际表结构在测试库验证"]
```

## TEXT 与页外存储

长值不一定完整放在聚簇索引叶子页的记录内部。对 DYNAMIC 行格式，当一行很长时，InnoDB 可能选择将可变长度列的值放到页外，行内保留指向页外数据的指针。是否发生取决于具体行和配置，不能根据 `TEXT` 类型单独断言每条值都已溢出。

COMPACT 与 DYNAMIC 对页外长列的处理不同。选择行格式时，应看目标版本的官方文档、实际页大小和工作负载。页外存储可以缓解页内空间压力，读取长列仍可能带来额外 I/O。

```sql
SHOW CREATE TABLE row_demo;
SHOW TABLE STATUS LIKE 'row_demo';
SHOW VARIABLES LIKE 'innodb_page_size';
```

测试中的页大小为 16384 字节。`SHOW TABLE STATUS` 给出表级信息，不能从它直接读出某条 TEXT 是否放到了页外。上面插入了 12000 字节的文本，但没有对物理页做检查，因此不能把它当成已验证溢出的证据。

## 设计字段时先问什么

短标识按业务长度和字符集定义。较长的原始资料根据访问方式评估 TEXT、单独表或对象存储等方案。列表查询只需要标题时，不必总把原始长文本一起取出。实际是否节省 I/O，还要看执行计划、索引覆盖和缓存情况。

新增字段、改变字符集或行格式之前，先用真实数据分布在隔离环境测试，再评估迁移、索引长度和业务兼容性。

[MySQL 8.4 手册 · CHAR 和 VARCHAR](https://dev.mysql.com/doc/refman/8.4/en/char.html) · [行大小限制](https://dev.mysql.com/doc/refman/8.4/en/column-count-limit.html) · [InnoDB 行格式](https://dev.mysql.com/doc/refman/8.4/en/innodb-row-format.html)
