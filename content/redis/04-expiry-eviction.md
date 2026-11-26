商城给商品详情设置了五分钟缓存。三分钟后，客服发现某个商品的缓存已经不见了。另一个键明明过期了，内存指标却没有在那一秒明显下降。

这两种情况都可能发生。一个键何时到期，与 Redis 在内存紧张时选择淘汰什么，是两件要分别理解的事。

## 过期时间是怎样工作的

```redis
SET product:101:name "便携键盘" EX 300
TTL product:101:name
```

`EX 300` 让键在 300 秒后过期。访问过期键时，Redis 会识别它已过期并处理删除。Redis 也会在后台增量检查并清理过期键。清理工作有时间预算，过期瞬间和实际回收内存的时刻不一定完全相同。

```mermaid
flowchart TD
 A["键设置过期时间"] --> B{"是否已到期？"}
 B -->|"否"| C["正常读取"]
 B -->|"是"| D["访问时检查并处理"]
 B -->|"是"| E["后台增量检查并清理"]
```

要注意覆盖写入的语义。普通 `SET` 写入一个已存在的键时，默认会清除原来的过期时间。如果需要继续保留期限，可以使用 `KEEPTTL` 或重新指定 `EX`、`PX`。`INCR`、`HSET` 等修改已有值的命令一般保留键的 TTL。

```redis
SET demo:value hello EX 60
SET demo:value updated KEEPTTL
TTL demo:value
```

`TTL` 返回 `-2` 表示键不存在，返回 `-1` 表示键存在但没有设置过期时间。排查缓存失效时，这两个结果需要分开看。

## 到期提醒不能当作精确定时器

比如 OTA 平台要在订单支付期限到达后关单。Redis 键过期通知看起来很方便，但通知发生在 Redis 实际处理删除时，不一定刚好是到期时刻。通知通过 Pub/Sub 发送，订阅者断线期间也会错过消息。

因此，关单这类业务需要有持久化的订单状态和截止时间，再由可靠的任务机制按条件处理，并考虑重复执行和补偿。过期通知可以用于辅助观察，业务完成与否需要有自己的可核对记录。

## 淘汰发生在内存压力下

`maxmemory` 配合淘汰策略限制用于淘汰判断的内存。当 Redis 需要释放空间时，不同策略选择不同范围的键。

- `allkeys-*` 从所有键中选候选，适合允许缓存整体被淘汰的场景。
- `volatile-*` 只从设置了过期时间的键中选候选，没有可用候选时无法靠该策略腾出空间。
- `noeviction` 不主动淘汰键，达到限制时需要增加内存的写入会报错。

策略中的 LRU 基于最近访问时间，LFU 参考访问频率。Redis 的实现使用近似与采样，LFU 的频率也会衰减，结果不是对全量键精确排序。选型应根据真实命中率、访问分布与回源成本验证。

```mermaid
flowchart TD
 A["需要更多内存"] --> B{"淘汰策略"}
 B -->|"allkeys"| C["从全部键选择候选"]
 B -->|"volatile"| D["从有 TTL 的键选择候选"]
 B -->|"noeviction"| E["可能拒绝增加内存的写入"]
 C --> F["淘汰后尝试继续写入"]
 D --> F
```

所以一个键即使还剩三分钟 TTL，也可能先被淘汰。反过来，设置 TTL 不保证键一定会占据内存直到期限结束。

## 看内存时留出余量

`maxmemory` 不是机器全部内存的安全上限。复制和 AOF 的部分缓冲、持久化期间的写时复制、操作系统及其他进程都需要空间。`INFO memory` 的 `mem_not_counted_for_evict` 能帮助观察部分不计入淘汰判断的内存。

测试时可以同时记录缓存命中率、`evicted_keys`、`expired_keys`、内存使用和数据库回源负载。只看内存有没有降下来，很难判断用户请求是否受到了影响。

[Redis 官方文档 · EXPIRE](https://redis.io/docs/latest/commands/expire/) · [SET](https://redis.io/docs/latest/commands/set/) · [键淘汰](https://redis.io/docs/latest/develop/reference/eviction/) · [键空间通知](https://redis.io/docs/latest/develop/pubsub/keyspace-notifications/)
