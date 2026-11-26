一个数据处理平台的 Redis 平时响应很快，某天下午应用开始间歇性超时。监控里 CPU 没有一直打满，但部分请求要等几百毫秒。

排查这种问题时，我会先问：等待发生在应用、网络还是 Redis 服务端？再看是否有少数操作占用了很长时间。

## 从一次请求拆开时间

```mermaid
flowchart LR
 A["获取客户端连接"] --> B["发送请求"]
 B --> C["Redis 排队和执行"]
 C --> D["返回数据"]
 D --> E["应用反序列化"]
```

应用记录的耗时可能包含连接池等待、网络往返、服务端排队和响应处理。慢日志主要帮助观察命令执行耗时，不能单独说明整个网络请求耗时。Redis 延迟监控、客户端指标、主机和网络指标需要结合起来看。

```redis
SLOWLOG GET 10
INFO memory
INFO persistence
INFO replication
```

这些命令是诊断入口，具体字段和权限依版本与部署环境而定。查看前先确认访问权限、输出中是否包含业务敏感信息，并在合适的窗口操作。

## 为什么一个大键会拖慢其他请求

假设一个商户的全部订单详情被放进一个很大的 Hash。一次 `HGETALL` 需要读取并返回所有字段，除了 Redis 的执行时间，还要承担响应缓冲和网络传输。如果大量客户端同时读取，影响可能扩散到其他请求。

大键没有适用于所有业务的一条固定字节线。重要的是实际元素数、值大小、访问频率、命令复杂度和服务容量。一个不常访问的较大键和一个每秒被完整读取很多次的键，风险并不相同。

`SCAN` 可以渐进地遍历键空间，`MEMORY USAGE` 可以估算某个键的内存占用。扫描仍会产生负载，`COUNT` 是提示值而不是严格的每次返回数量；遍历期间数据发生变化也要考虑重复或遗漏。排查时应控制速率，并结合具体类型的元素数量和访问方式。

## 删除也需要时间

删除大型集合时，释放内部对象可能耗时。`UNLINK` 将键从键空间移除，并在适当情况下把较重的内存释放工作交给后台。它可以减少主线程同步释放的压力，但仍有键查找、内存占用和后台释放成本，不能假定零开销。

```redis
UNLINK demo:large:collection
```

这是演示命令，只应对确认可删除的测试键执行。生产环境处理之前，先确认键的用途、是否仍有写入、是否需要备份，以及删除后读写会如何表现。

## Pipeline 可以减少等待，但批次也有成本

例如中台要读取一百个独立的统计键，逐条发送并等待响应，会反复支付网络往返时间。客户端使用 pipeline 可以一次发送多条命令，再按顺序读取响应。

```mermaid
sequenceDiagram
 participant A as 客户端
 participant R as Redis
 A->>R: 连续发送多个 GET
 R-->>A: 依次返回多个结果
```

Pipeline 不自动组成事务，也不会保证跨节点的原子性。批次过大可能占用输出缓冲区，导致网络和内存压力。批量大小需要通过实际延迟和吞吐测试选择，超时重试也要考虑命令是否已经执行。

## 持久化和主机也可能影响响应

RDB 快照或 AOF 重写涉及后台子进程。创建进程时的停顿、写时复制引起的内存压力、磁盘繁忙、系统换页或网络拥塞，都可能影响延迟。可以把应用超时时段与 `INFO persistence`、系统内存和磁盘指标对齐，找出时间上的关联，再进一步验证原因。

有了假设以后，在测试环境重现相同的数据规模和请求模式，逐项改变变量。最终要验证的不仅是 Redis 指标，也包括用户请求是否恢复、数据库回源是否增加，以及故障恢复后的数据状态。

[Redis 官方文档 · 延迟排查](https://redis.io/docs/latest/operate/oss_and_stack/management/optimization/latency/) · [SLOWLOG](https://redis.io/docs/latest/commands/slowlog-get/) · [SCAN](https://redis.io/docs/latest/commands/scan/) · [UNLINK](https://redis.io/docs/latest/commands/unlink/) · [Pipeline](https://redis.io/docs/latest/develop/using-commands/pipelining/)
