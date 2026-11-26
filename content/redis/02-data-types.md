一个 Agent 平台要记住会话状态、维护任务队列，还想展示当天完成任务最多的团队。它们都可以放在 Redis 里，但访问方式并不一样。

会话可能按字段更新，队列需要按顺序取出任务，排行榜需要按分数排序。先明确操作，再选数据类型，才能知道一条命令会处理多少数据，以及发生故障后业务需要补什么。

下面的例子用于说明 Redis Open Source 的常见命令。键名、团队和数据都是虚构的，运行前请确认版本及隔离环境。

## 一张图看常见选择

```mermaid
flowchart TD
 A["需要保存什么？"] --> B{"主要操作"}
 B -->|"读取一个值或计数"| C["String"]
 B -->|"按字段读写"| D["Hash"]
 B -->|"顺序追加和移除"| E["List"]
 B -->|"去重和集合运算"| F["Set"]
 B -->|"分数排序"| G["Sorted Set"]
 B -->|"追加事件及消费组"| H["Stream"]
```

数据类型决定可用操作，不直接决定业务上的可靠性。一个任务放进 List 或 Stream，仍然要考虑服务崩溃、重复消费与数据保存时间。

## String：一个值和计数

```redis
SET product:101:stock 80
DECR product:101:stock
GET product:101:stock
```

`DECR` 由 Redis 执行一次原子递减，避免客户端先读、在本地减一、再写回的并发覆盖。库存能不能直接用这个结果作为最终销售依据，还要考虑超卖边界、数据库订单、重试和失败补偿。Redis 原子递减本身不能把外部订单写入一起变成原子操作。

String 还可以保存 JSON、验证码或者一段二进制数据。设置整个对象后，若只改一个字段，应用一般需要重新序列化整个值。敏感数据需要设置访问控制和适当的生命周期。

## Hash：按字段读取和更新

```redis
HSET agent:task:42 status pending owner team-a
HGET agent:task:42 status
HSET agent:task:42 status running
HGETALL agent:task:42
```

Hash 适合一组相关字段，例如任务展示状态。上例只更新 `status` 字段。`HGETALL` 会返回全部字段，字段很多时要留意单次返回大小，可以按需读取字段或使用适合的增量扫描。

给整个键设置 `EXPIRE agent:task:42 600` 会影响整个 Hash。字段级过期从 Redis 7.4 开始提供，和键本身的 TTL 是两层不同的生命周期，使用前先确认版本。

## List 与 Stream：顺序并不等于处理完成

List 可以从一端放入、另一端取出，适合简单的顺序工作列表。直接弹出后，如果消费者在处理完成前崩溃，应用就需要自己设计找回任务的方式。把任务移动到处理中列表也需要考虑超时回收和幂等。

Stream 保存带 ID 的追加记录，消费组可以跟踪已交付但未确认的消息。一次处理大致是这样：

```mermaid
sequenceDiagram
 participant P as 生产者
 participant S as Redis Stream
 participant C as 消费者
 P->>S: XADD 追加事件
 C->>S: XREADGROUP 领取
 S-->>C: 返回消息并登记待确认
 C->>C: 执行业务处理
 C->>S: XACK 确认完成
```

消费者处理完成后、确认之前崩溃，消息可能再次交给其他消费者。因此处理逻辑仍需幂等。`XACK` 移除消费组的待确认记录，它不会自动删除 Stream 中的消息。消息裁剪、Redis 持久化、故障切换和积压容量都会影响数据能保留多久。

Pub/Sub 则是即时广播，订阅者离线时不能回放错过的消息。若消息必须在断线后继续处理，需要设计支持保留和恢复的路径。

## Set 和 Sorted Set：去重与排序

Set 的成员唯一。比如，一个活动需要记录已经点赞的用户，可以用 `SADD activity:8:likes user:42` 加入用户，再用 `SISMEMBER` 判断是否存在。Set 越大，占用的内存也越多。需要返回成员时，应评估结果规模，避免一次把巨大集合全部传回应用。

排行榜可以使用 Sorted Set：

```redis
ZADD team:daily:score 12 team-a 18 team-b
ZINCRBY team:daily:score 1 team-a
ZREVRANGE team:daily:score 0 9 WITHSCORES
```

这里的分数代表示例中的完成次数。相同分数的成员还有排序规则，如果业务要按完成时间或其他条件打破平分，需要明确设计。数据过期、重算和去重也需要配合业务来源处理，重复请求直接执行 `ZINCRBY` 会重复加分。

## 还有几种针对特定问题的结构

位图可用位记录布尔状态，例如每天是否签到。用户编号稀疏且很大时，直接用编号作为偏移可能造成不合预期的空间占用。

HyperLogLog 可以估算去重后的基数，适合允许统计误差的访问量分析。它不能列出有哪些用户，也不适合需要精确核对人数的场景。

地理空间命令可存储位置并查询附近成员，应用仍需处理位置更新、过期、坐标精度及访问权限。数据结构提供查询能力，业务上的有效性判断还在应用中。

[Redis 官方文档 · 数据类型](https://redis.io/docs/latest/develop/data-types/) · [Stream](https://redis.io/docs/latest/develop/data-types/streams/) · [Pub/Sub](https://redis.io/docs/latest/develop/pubsub/) · [Hash](https://redis.io/docs/latest/develop/data-types/hashes/)
