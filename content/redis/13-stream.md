Agent 平台把文档处理任务交给多个工作进程。请求高峰时，任务先排队，工作进程有空再取。处理到一半进程崩溃后，这项任务怎样继续？

Redis Stream 提供追加记录和消费组，可以帮助我们跟踪未确认的消息。要让整个处理链路可靠，还需要结合持久化、重试、幂等和容量控制。

## 消费组中的一次处理

```mermaid
sequenceDiagram
 participant P as 生产者
 participant S as Stream
 participant W as 工作进程
 P->>S: XADD 写入任务事件
 W->>S: XREADGROUP 读取
 S-->>W: 返回消息并登记待确认
 W->>W: 处理文档
 W->>S: XACK 确认
```

下面是一组隔离测试命令。`MKSTREAM` 允许在流尚不存在时创建它，`0` 表示消费组从已有历史的起点开始。生产环境应按需要选择起始位置。

```redis
XGROUP CREATE agent:events processors 0 MKSTREAM
XADD agent:events * task_id 42 action parse
XREADGROUP GROUP processors worker-a COUNT 1 STREAMS agent:events >
XPENDING agent:events processors
```

`>` 请求消费组中尚未分配的新消息。读取后，消息进入该组的待确认列表。处理成功后，用返回的消息 ID 执行 `XACK agent:events processors <消息ID>`。确认移除的是消费组的待确认记录，Stream 中的记录本身不会因 `XACK` 自动删除。

## 进程处理到一半退出

假设工作进程已经把处理结果写进数据库，还没来得及确认就崩溃。消息仍是待确认状态，之后可能被重新领取。如果没有幂等约束，相同任务可能再次生成结果。

应用可以使用任务 ID 或事件 ID 建立去重记录，并在数据库事务中把去重判断和结果写入绑定起来。若处理包含外部 API，还需要对外部操作使用业务幂等键或设计补偿。

`XPENDING` 可以查看待确认情况，`XAUTOCLAIM` 可用于转移空闲时间达到条件的待确认消息。空闲时间过短，正在处理的慢任务也可能被其他工作进程接手。业务应结合处理耗时、并发和故障模型配置，并接受重复处理的可能。

## 保留长度与数据丢失

Stream 的记录会占用内存。长期积压会增加内存压力，因此需要监控长度、消费延迟和待确认数量，并制定保留策略。

裁剪旧记录可以控制空间，但如果记录尚未被需要它的消费者处理，就可能失去恢复所需的数据。保留时间必须覆盖合理的处理和恢复窗口，实际行为还要按部署版本验证。

Redis 的持久化配置和异步复制也会影响故障时数据能否恢复。生产者超时后可能不知道消息是否写入，需要用业务事件 ID 处理重试造成的重复。消费组提供跟踪能力，端到端结果仍取决于生产、存储、处理和确认各环节。

## 断线后才上线的订阅者

如果只需要把在线状态变化实时广播给当前在线的前端，Pub/Sub 可能合适。订阅者断开期间发布的消息不会自动保留供它回放。若业务需要离线后补处理，应选择带保留和恢复机制的方案，并检查其持久化与容量约束。

[Redis 官方文档 · Streams](https://redis.io/docs/latest/develop/data-types/streams/) · [XREADGROUP](https://redis.io/docs/latest/commands/xreadgroup/) · [XAUTOCLAIM](https://redis.io/docs/latest/commands/xautoclaim/) · [Pub/Sub](https://redis.io/docs/latest/develop/pubsub/)
