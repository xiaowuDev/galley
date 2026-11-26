一个商城活动需要展示本周最受欢迎的商品，运营希望页面能随浏览量变化。商品有几万件，如果每次打开页面都重新计算并排序，数据库和应用都要承担额外工作。

Sorted Set 可以维护成员与分数，并按分数读取范围。我们用它做一个教学排行榜，再看看并发更新、相同分数和底层编码会带来什么问题。

## 商品和分数怎样对应

```redis
ZADD campaign:8:ranking 120 product:101 95 product:102
ZINCRBY campaign:8:ranking 1 product:102
ZREVRANGE campaign:8:ranking 0 9 WITHSCORES
ZSCORE campaign:8:ranking product:102
```

每个成员在同一个 Sorted Set 中唯一，分数是浮点数。`ZINCRBY` 更新指定成员的分数，`ZREVRANGE` 在这里读取分数从高到低的前十名。上面的键和分数是测试示例，实际业务还要定义活动开始、结束和清理策略。

相同分数时，Redis 依据成员的字典序区分顺序。业务如果要求“同分时先达到分数的商品排前”，不能默认 Redis 会记录这个时间。可以明确设计排序字段或在权威数据中维护相应信息，再验证排序与数值精度。

## 为什么一次加分不能解决重复请求

假设用户点击一次商品，服务执行一次 `ZINCRBY`，结果在网络中途丢失。客户端超时后重试，Redis 可能再次加一。最终分数为两次，虽然用户只有一次有效行为。

```mermaid
sequenceDiagram
 participant U as 请求方
 participant A as 服务
 participant R as Redis
 U->>A: 事件 event-17
 A->>R: 增加商品分数
 R-->>A: 响应在途中丢失
 A->>R: 重试增加分数
 Note over R: 两次命令都可能执行
```

需要准确去重时，可以给事件分配稳定 ID，在可靠数据源中约束重复事件，再生成或更新排行榜。也可以用 Redis 内的原子操作组合处理特定场景，但仍要明确去重键期限、内存容量、故障恢复和跨系统写入边界。排行榜是派生数据时，应保留可重算的原始数据。

## 较大集合如何保持顺序

在 Redis 7 常见的跳表编码中，Sorted Set 同时使用哈希表和跳表。按成员查找分数和按分数遍历范围由不同结构协作完成。

```mermaid
flowchart TD
 A["成员与分数"] --> B["哈希表：按成员查找"]
 A --> C["跳表：按分数与成员排序"]
 C --> D["定位起点后遍历范围"]
```

跳表的高层帮助跨过一部分节点，逐层向下定位。范围结果越多，返回和传输的成本也越高。小型 Sorted Set 可能使用 listpack 紧凑编码，此时内部组织方式不同。`OBJECT ENCODING campaign:8:ranking` 可以观察当前键的编码，结果取决于版本、数据和配置。

在跳表编码下，按成员查分数、定位排名和读取范围各有不同成本。具体命令复杂度应查对应版本的命令文档，不能只因为数据结构叫“有序集合”，就假定任意范围查询的开销都一样。

## 排行榜如何结束和重建

活动结束时，需要决定榜单是冻结、归档还是允许晚到事件继续修正。可以使用独立活动键并设置合适的生命周期，同时保留权威事件或聚合数据。Redis 键可能过期、淘汰或在故障中丢失，重建过程应明确数据时间范围、去重规则和版本。

如果页面展示排行，而实际奖励涉及资金或库存，发奖时还要从权威数据核对资格和结果。缓存中的排名变化与业务结算有各自的时间边界。

[Redis 官方文档 · Sorted Set](https://redis.io/docs/latest/develop/data-types/sorted-sets/) · [ZINCRBY](https://redis.io/docs/latest/commands/zincrby/) · [ZRANGE](https://redis.io/docs/latest/commands/zrange/) · [OBJECT ENCODING](https://redis.io/docs/latest/commands/object-encoding/)
