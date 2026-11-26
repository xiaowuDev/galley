# Redis 专题核对笔记

核对范围为 Redis Open Source 的官方文档，记录截至 2026 年 11 月 24 日所查资料。`latest` 文档会更新，实际项目需要以部署版本的命令帮助和配置为准。下文是写作依据，示例不代表任何现网配置或性能测量。

## 数据结构与处理语义

- String 用于文本、二进制值和计数器，Hash 表示字段集合，List 维护有序元素，Set 存储不重复成员，Sorted Set 按分数排序，Stream 适合保存带 ID 的追加事件。选型还要考虑数据规模、命令复杂度、单 key 大小和网络传输。 [Redis 数据类型](https://redis.io/docs/latest/develop/data-types/)
- 单条 Redis 命令可作为原子操作使用。多个命令的先读后写要考虑并发，可使用合适的单命令、事务与 `WATCH` 或 Lua。`MULTI`/`EXEC` 中命令按顺序连续执行，执行时的命令错误不会回滚已执行的其他命令。`WATCH` 的键发生修改则 `EXEC` 不执行队列，调用方需要处理失败和重试。 [事务](https://redis.io/docs/latest/develop/using-commands/transactions/) · [Lua 脚本](https://redis.io/docs/latest/develop/programmability/eval-intro/)
- Redis 7.4 开始支持 Hash 字段级过期，8.0 增加 `HGETEX`、`HSETEX`。键 TTL 和字段 TTL 是不同层次，旧版本没有这些命令。 [Hash 字段过期](https://redis.io/docs/latest/develop/data-types/hashes/)
- Pub/Sub 是至多一次投递，订阅者断线期间的消息无法重放。Stream 消费组可用 `XACK` 确认、`XPENDING` 查看待处理、`XAUTOCLAIM` 转移空闲待处理消息。处理后确认前发生故障可能重复处理，业务仍需要幂等和恰当的保留、持久化策略。 [Pub/Sub](https://redis.io/docs/latest/develop/pubsub/) · [Stream](https://redis.io/docs/latest/develop/data-types/streams/) · [XAUTOCLAIM](https://redis.io/docs/latest/commands/xautoclaim/)

## 过期、淘汰与内存

- 过期键会在访问时发现并删除，也由后台增量检查。TTL 到零与实际删除、发送 `expired` 事件的时间可能不同。键空间通知通过 Pub/Sub 发送，断线会丢消息，不能用它保证在指定时刻可靠执行任务。 [EXPIRE](https://redis.io/docs/latest/commands/expire/) · [键空间通知](https://redis.io/docs/latest/develop/pubsub/keyspace-notifications/)
- `SET` 默认覆盖旧值并清除已有 TTL，设置新的 `EX`/`PX` 或使用 `KEEPTTL` 可保留预期生命周期。`INCR`、`HSET` 等修改原值的操作通常保留键 TTL。`TTL` 的 `-2` 表示键不存在，`-1` 表示存在但无过期时间。 [SET](https://redis.io/docs/latest/commands/set/) · [EXPIRE](https://redis.io/docs/latest/commands/expire/) · [TTL](https://redis.io/docs/latest/commands/ttl/)
- 过期按时间决定资格，淘汰是内存达到 `maxmemory` 后按策略挑选键。`allkeys-*` 的候选包含所有键，`volatile-*` 只考虑带过期时间的键。`noeviction` 在达到限制时对需要增加内存的写入返回错误。volatile 策略找不到候选时也会表现为无法淘汰，不能假定带 TTL 的键一定留存到 TTL 结束。 [键淘汰](https://redis.io/docs/latest/develop/reference/eviction/)
- Redis 的 LRU 是采样近似，LFU 使用近似频率并随时间衰减。复制和 AOF 缓冲等部分内存不计入用于触发淘汰的数值，`INFO memory` 中的 `mem_not_counted_for_evict` 可帮助估计余量。批量读写、持久化 fork 与操作系统也会占用资源，`maxmemory` 不是机器内存的完整上限。 [键淘汰](https://redis.io/docs/latest/develop/reference/eviction/) · [持久化](https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/)

## 缓存一致性

- Cache-aside 读取未命中时从数据源加载并写入缓存，写入后使缓存失效。TTL 给缓存项生命周期设上限，但无法单独保证数据库与缓存实时一致，外部写入、失效失败和并发回填都要处理。 [Cache-aside](https://redis.io/docs/latest/develop/use-cases/cache-aside/) · [缓存一致性](https://redis.io/blog/cache-consistency-strategies/)
- 即便先提交数据库再删除缓存，仍存在竞态：读者在提交前读取旧值，写者提交并删除缓存，读者再把旧值回填。延迟二次删除只能缩小部分窗口，不是证明严格一致的机制。可根据需求考虑版本校验、可靠失效消息、隔离读写或强一致数据源；这些是应用层设计选择，其保证依赖完整实现和故障处理。 [缓存一致性](https://redis.io/blog/cache-consistency-strategies/) · [Cache-aside](https://redis.io/docs/latest/develop/use-cases/cache-aside/)
- 防击穿的互斥加载需要有界等待和锁过期处理，不能把锁本身当作正确性保证。空值缓存需有限 TTL，区分真正不存在和数据源错误。多个键使用分散过期时间有助缓解集中失效，但无法消除故障造成的同时失效。以上是基于缓存模式的设计推论。 [Cache-aside 示例](https://redis.io/docs/latest/develop/use-cases/cache-aside/redis-py/)

## 持久化与恢复

- RDB 是某时点的数据集快照，崩溃后可能丢失快照之后的写入。AOF 记录改变数据的操作并在启动时重放，`appendfsync always`、`everysec`、`no` 有不同延迟和丢失窗口。`everysec` 通常约一秒，但不应承诺任意故障严格至多一秒。RDB/AOF 同时启用时 Redis 重启优先使用 AOF。 [Redis 持久化](https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/)
- Redis 7.0 起采用 multi-part AOF，包含基础文件、一个或多个增量文件及 manifest。重写生成新的基础文件，父进程继续向增量文件写入。备份恢复要保留一致的完整文件集合，不能只复制一个 AOF 文件。旧版单文件重写流程不能直接用于解释新版本。 [Redis 持久化](https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/)
- `WAIT` 等待副本确认接收先前写入，`WAITAOF` 等待指定数量的本地或副本 AOF fsync。两者都不自动变成强一致系统，故障切换仍存在数据丢失场景。前者需要检查返回的实际确认数，后者需要检查返回的 fsync 数量和部署配置。 [WAIT](https://redis.io/docs/latest/commands/wait/) · [WAITAOF](https://redis.io/docs/latest/commands/waitaof/)

## 复制、Sentinel 与 Cluster

- 主从复制默认异步，已向客户端确认的写入在故障切换前可能还没到副本。断线后如果复制 ID、偏移量和 backlog 允许，可部分重同步，否则全量同步。副本读可能滞后。 [复制](https://redis.io/docs/latest/operate/oss_and_stack/management/replication/)
- Sentinel 监控、通知、发现服务并协调故障转移。一个 Sentinel 的主观下线与达到配置 quorum 的客观下线不同，启动故障转移还需获得 Sentinel 多数授权，或满足大于多数的 quorum。异步复制下 Sentinel 无法保证所有已确认写入零丢失。 [Sentinel](https://redis.io/docs/latest/operate/oss_and_stack/management/sentinel/)
- Redis Cluster 分成 16,384 个哈希槽，普通键通过 CRC16 后取模定位。客户端需处理 `MOVED` 和迁移期间的 `ASK`，并维护或刷新槽映射。多键操作一般要求键位于同一槽，可用非空 `{tag}` 将相关键放在同槽，过度使用同一 tag 会造成热点。复制与故障切换仍可能丢失已确认写入。 [Cluster 规范](https://redis.io/docs/latest/operate/oss_and_stack/reference/cluster-spec/)

## 分布式锁

- 基础单实例锁使用 `SET key unique-token NX PX ttl`，获取后必须确认返回成功。释放时必须原子比较 token 再删除，防止过期后的旧持有者删除新持有者的锁。Redis 8.4 起有 `DELEX key IFEQ token`，旧版本可以用比较并删除的 Lua 脚本。 [分布式锁](https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/) · [DELEX](https://redis.io/docs/latest/commands/delex/)
- 租期到期时旧客户端可能仍在运行，唯一 token 只能保护释放操作，不能阻止旧客户端继续修改外部资源。对不能接受重复执行的业务，需要让资源端检查单调递增的 fencing token，或使用数据库条件更新、唯一约束等实现最终约束。此处是从租期失效推导的业务设计要求。 [分布式锁的有效期](https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/)
- 主从异步复制时，主节点刚授锁便故障、锁尚未复制，提升的副本可能再次授锁。官方 Redlock 使用独立节点多数派并依赖时间和故障假设，不能直接与单主多副本等同，也不能仅凭使用该算法就宣称业务绝对安全。需审视时钟、暂停、租期与资源端校验。 [分布式锁](https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/)
