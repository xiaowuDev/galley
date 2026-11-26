一个企业数据处理中台正在修正客户的账面余额。处理任务刚把 100 改成 150，还没有提交，另一个报表任务就读到了 150。可几秒后，处理任务发现数据有误，回滚了。

报表里那个 150，究竟算不算发生过？

这就是我理解事务隔离级别时喜欢拿来问自己的问题：另一个事务做到哪一步，我才应该看见？如果看见之后，结果又变了，我的业务能不能接受？

下面以 MySQL 8.4 的 InnoDB 为例。不同存储引擎和数据库产品的实现可能不同，不能把这里的结果直接套过去。

## 先认识事务的四个承诺

事务经常和 ACID 放在一起说。四个字母很容易背下来，真正写业务时，我更愿意把它们拆成四个问题。

- 原子性：一组数据库操作是一起成功，还是出错后只留下了一半？
- 一致性：事务执行前后的数据，是否仍满足业务约束？例如账户余额不能低于业务允许的下限。约束本身需要设计和代码共同保证。
- 隔离性：并发事务交错执行时，彼此能看到什么，又会怎样等待？
- 持久性：提交成功的数据，在符合配置和硬件保障的条件下，故障恢复后能否保留下来？

一个商城订单里，写订单和扣库存可以放在同一个数据库事务；但是调用外部支付接口、发送消息涉及其他系统，不能因为本地事务提交了，就假设外部操作也一定恰好成功一次。跨系统一致性还需要幂等、可靠消息或补偿等设计。

```mermaid
flowchart LR
  R[创建订单请求] --> T[数据库事务]
  T --> O[写订单]
  T --> I[扣库存]
  O --> C{提交结果}
  I --> C
  C -->|成功| OK[数据库内的变更生效]
  C -->|失败| RB[数据库内的变更回滚]
  OK --> X[外部通知仍需单独保障]
```

## 四种级别，区别在看见什么

| 隔离级别 | 普通读取的典型表现 | 需要留心 |
| --- | --- | --- |
| READ UNCOMMITTED | 可能读到其他事务尚未提交的修改 | 对方回滚后，读到的内容可能从未提交 |
| READ COMMITTED | 每次一致性读通常使用新的视图 | 同一事务内两次查询可能不同 |
| REPEATABLE READ | 普通一致性读通常复用事务内首次建立的视图 | 锁定读和修改操作与普通快照读不同 |
| SERIALIZABLE | 显式事务中的普通读取可能转成共享锁定读 | 冲突操作可能等待，并发能力受到影响 |

InnoDB 的默认隔离级别是 REPEATABLE READ。这里的描述主要针对 InnoDB 普通读取；加锁范围还和 SQL、索引、执行计划以及隔离级别有关。SERIALIZABLE 在自动提交等情形下还有细节差异，不应简单地理解成「所有 SQL 必定排队执行」。

## 先看脏读：看见了后来被撤销的数据

先在测试库准备一条记录。两边分别打开数据库会话。

```sql
CREATE TABLE balance_demo (
  id BIGINT PRIMARY KEY,
  amount INT NOT NULL
) ENGINE=InnoDB;
INSERT INTO balance_demo VALUES (1, 100);
```

会话 A 设置 READ UNCOMMITTED 并开始事务；会话 B 修改余额，暂时不要提交。

```sql
-- 会话 A
SET SESSION TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;
START TRANSACTION;

-- 会话 B
START TRANSACTION;
UPDATE balance_demo SET amount = 150 WHERE id = 1;
```

现在让 A 查询，再让 B 回滚。

```sql
-- 会话 A：此时可能看到 150
SELECT amount FROM balance_demo WHERE id = 1;

-- 会话 B
ROLLBACK;

-- 会话 A：再次查询，看到 100
SELECT amount FROM balance_demo WHERE id = 1;
COMMIT;
```

我在本地 MySQL 8.4.11 的 InnoDB 测试库按这个顺序执行，READ UNCOMMITTED 看到了 150，回滚后看到 100。重置数据，将 A 改成 READ COMMITTED 后，B 尚未提交时 A 看到的是 100。

```mermaid
sequenceDiagram
  participant A as 报表事务 A
  participant B as 修正事务 B
  participant DB as InnoDB
  B->>DB: 更新余额 100 → 150，暂不提交
  A->>DB: READ UNCOMMITTED 查询
  DB-->>A: 150
  B->>DB: 回滚
  A->>DB: 再次查询
  DB-->>A: 100
```

这不是说报表一定要使用最高隔离级别，而是要先想清楚：业务是否能承受读取尚未提交、甚至最终被撤销的数据。

## 再看两次读取：提交后要不要立刻看见

假设 Agent 平台的配置版本最初是 1。A 开始事务并读到版本 1；B 改成版本 2 并提交；A 再次普通查询。

在 READ COMMITTED 下，第二次一致性读通常会看到版本 2。在 REPEATABLE READ 下，如果 A 已经通过第一次一致性读建立了视图，第二次普通一致性读通常仍看到版本 1。

这两种选择服务于不同的需求：前者更容易看到最新提交的结果，后者让同一事务内的普通一致性读保持相对稳定。REPEATABLE READ 默认不是 `START TRANSACTION` 就复制表，而是在首次一致性读时建立视图；使用 `START TRANSACTION WITH CONSISTENT SNAPSHOT` 等方式时，建立时机又有所不同。

视图之外还有一个容易忽略的细节：事务能看到自己做的修改。再把普通快照读、`SELECT ... FOR UPDATE` 和 `UPDATE` 混在一起理解，就容易误判结果。前者通常按一致性读视图取值，后两者涉及当前可操作记录和锁，可能等待。

## SERIALIZABLE：读也可能让写等待

下面还是使用前面的 `balance_demo`。会话 A 显式开启 SERIALIZABLE 事务，先查询记录，保持事务不提交。

```sql
-- 会话 A
SET SESSION TRANSACTION ISOLATION LEVEL SERIALIZABLE;
START TRANSACTION;
SELECT amount FROM balance_demo WHERE id = 1;
```

会话 B 尝试修改同一行。观察 B 的语句，不要先结束 A。

```sql
-- 会话 B：可能在这里等待
UPDATE balance_demo SET amount = 200 WHERE id = 1;
```

然后回到 A 执行 `COMMIT`。如果没有其他冲突且未超时，B 的更新就能继续。本地 MySQL 8.4.11 测试中，这次显式事务的普通查询确实让 B 等到 A 提交。实际系统还应检查事务是否开启、执行计划、等待超时和死锁情况。

## 隔离级别不能替业务做决定

隔离级别回答的是事务之间如何观察和协调数据。它不会自动知道「一个用户只能领取一次优惠券」，也不能替我们保证外部接口不会重复调用。

对于领取限制，可以考虑在领取记录上建立合适的唯一约束，再处理重复请求；对于余额扣减，可以在更新条件里检查余额，并确认受影响行数；对于跨系统任务，可以记录请求身份、重试状态和处理结果。

我现在排查并发问题时，会先问自己三件事：这条 SQL 是普通读还是锁定读？事务何时开始、何时结束？业务想保护的是一行数据，还是跨多行、跨系统的一条规则？问题答清楚，再选择隔离级别和约束，通常比单纯把级别调高更有用。

[MySQL 8.4 手册 · 隔离级别](https://dev.mysql.com/doc/refman/8.4/en/innodb-transaction-isolation-levels.html) · [一致性读](https://dev.mysql.com/doc/refman/8.4/en/innodb-consistent-read.html) · [ACID 模型](https://dev.mysql.com/doc/refman/8.4/en/mysql-acid.html)
