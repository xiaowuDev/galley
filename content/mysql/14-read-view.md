同一条商品记录，我明明在另一个窗口改了价格并提交，为什么当前窗口再查一次还是旧价格？

刚接触事务时，我总把「开始事务」理解成数据库把整张表拍了张照片。后来才知道，一致性读的视图更像一份可见性规则，InnoDB 再借助行的旧版本，把当前事务能看到的结果找出来。

以下示例以 MySQL 8.4、InnoDB 为准，两个会话都连接同一个测试库。

## 先准备一条商品记录

```sql
CREATE TABLE mvcc_product (
  id BIGINT PRIMARY KEY,
  price DECIMAL(10,2) NOT NULL
) ENGINE=InnoDB;

INSERT INTO mvcc_product VALUES (1, 100.00);
```

在会话 A 中设置可重复读，启动事务并执行第一次普通查询。

```sql
SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ;
START TRANSACTION;
SELECT price FROM mvcc_product WHERE id = 1;
-- 100.00
```

会话 A 保持事务打开。在会话 B 中修改并提交。

```sql
UPDATE mvcc_product SET price = 120.00 WHERE id = 1;
COMMIT;
```

回到会话 A，再做同一条普通查询。

```sql
SELECT price FROM mvcc_product WHERE id = 1;
-- 仍是 100.00
COMMIT;
```

会话 A 的事务结束后再查，才能在新的读取中看到已提交的 120。实验时要按顺序执行。假如 A 的第一次查询晚于 B 提交，A 建立视图时已经可以看到 120，结果就不同。

```mermaid
sequenceDiagram
 participant A as 会话 A
 participant DB as InnoDB
 participant B as 会话 B
 A->>DB: 开始事务并普通查询
 DB-->>A: 100，建立一致性读视图
 B->>DB: 更新为 120 并提交
 A->>DB: 再次普通查询
 DB-->>A: 仍按原视图读取 100
 A->>DB: 提交事务
```

## Read View 与旧版本

在 REPEATABLE READ 下，同一事务中的普通一致性读通常复用首次一致性读创建的视图。这个视图记录事务可见性的判断信息。InnoDB 检查记录版本对应的事务，再利用 undo 记录构造一个对当前视图可见的旧版本。

它不需要在开始事务时复制整张表。与此同时，当前事务自己的修改可以被自己看到。长事务持续保留旧视图会影响旧版本清理，因此还要关注长事务和 undo 增长。

```mermaid
flowchart LR
  Q["普通 SELECT"] --> V["当前事务的 Read View"]
  V --> C{"最新版本可见？"}
  C -->|"可见"| R["返回该版本"]
  C -->|"不可见"| U["沿 undo 查找可见旧版本"]
  U --> R
```

## 换成 READ COMMITTED

将上面的实验重新开始，初始化价格为 100。A 的隔离级别改为 READ COMMITTED。A 第一次查到 100，B 更新为 120 并提交，A 的下一次普通查询一般会看到 120。

```sql
SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED;
START TRANSACTION;
SELECT price FROM mvcc_product WHERE id = 1;
-- 等会话 B 提交更新后，再执行同一查询
SELECT price FROM mvcc_product WHERE id = 1;
COMMIT;
```

READ COMMITTED 的每次一致性读都会获得新的视图。REPEATABLE READ 则通常复用事务中首次一致性读的视图。隔离级别还会影响锁定读和更新时的加锁行为，不能只靠普通 SELECT 的结果判断整个事务的并发安全。

## 普通读和锁定读

```sql
SELECT price FROM mvcc_product WHERE id = 1 FOR UPDATE;
```

这条是锁定读。它要读取并锁定可供当前操作使用的记录，遇到其他事务持有的不兼容锁时可能等待。它的观察结果不一定等同于同一事务里普通一致性读的旧视图。

如果业务是扣库存，不能先普通查询余额，再假设结果不会变。常见做法是用条件更新，并检查受影响行数。

```sql
UPDATE inventory
SET quantity = quantity - 1
WHERE product_id = 1 AND quantity >= 1;
```

示例假设 `product_id` 能唯一定位库存记录。受影响行数为 1 才表示这次扣减成功。实际系统还要处理重复请求、事务边界和失败重试。

[MySQL 8.4 手册 · 隔离级别](https://dev.mysql.com/doc/refman/8.4/en/innodb-transaction-isolation-levels.html) · [一致性读](https://dev.mysql.com/doc/refman/8.4/en/innodb-consistent-read.html) · [锁定读](https://dev.mysql.com/doc/refman/8.4/en/innodb-locking-reads.html)
