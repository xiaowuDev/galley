商城做一个限时活动，规定每个用户最多领取一次优惠券。页面上的操作只有一次点击，服务内部却要检查资格、标记领取、记录结果。多个请求同时到达时，单条 Redis 命令的原子性够不够？

先分清一条命令、多个命令和跨系统操作的边界。

## 先读后写会发生竞争

两个请求先后读取 `coupon:42`，都发现键不存在。它们分别判断可以领取，然后各自写入标记，业务可能发出两张券。

```mermaid
sequenceDiagram
 participant A as 请求 A
 participant R as Redis
 participant B as 请求 B
 A->>R: GET 领取标记
 R-->>A: 不存在
 B->>R: GET 领取标记
 R-->>B: 不存在
 A->>R: 写入标记
 B->>R: 写入标记
```

如果需求只是“键不存在时设置一个标记”，可以用一条命令：

```redis
SET coupon:campaign:8:user:42 claimed NX EX 86400
```

两个请求中最多一个能在键不存在时设置成功。应用要检查返回结果。但这个命令没有与优惠券数据库写入处于同一个事务，也不能单独解决超时重试、标记过期后的再次领取或发券失败的补偿。最终领取资格通常还需要在权威数据中用唯一约束等方式保护。

## MULTI 和 EXEC 做了什么

Redis 事务可以把多个命令入队，再由 `EXEC` 连续执行，期间不会穿插其他客户端命令。它适合把一组操作作为隔离的执行批次，但不提供关系型数据库那样的运行时错误回滚。

```redis
MULTI
SET demo:task:42 running
EXPIRE demo:task:42 60
EXEC
```

上面两条命令会在 `EXEC` 时执行。如果命令在入队阶段发生语法错误，事务可能被拒绝；如果某条命令在执行阶段因类型等问题失败，其他已执行或后续队列命令不会因此自动回滚。调用方必须检查每个结果。

在 `EXEC` 前调用 `DISCARD` 可以放弃队列，和执行后回滚是不同的操作。读取某个值后再判断是否写入时，可以使用 `WATCH` 监视相关键。被监视的键发生变化时，`EXEC` 会中止，应用需决定是否重试以及重试上限。

## Lua：把判断和写入放在一次执行里

Lua 脚本可以在 Redis 内执行条件判断和命令，其他命令不会在脚本中间插入。分布式锁的比较 token 再删除，就是常见例子。

脚本的原子执行意味着不会被其他客户端命令交错，并不意味着脚本中发生错误时自动撤销此前的写入。脚本应先验证输入和类型，控制执行时间，并正确处理错误。Cluster 下还要遵守键的槽位约束。

```mermaid
flowchart LR
 A["客户端发送脚本和参数"] --> B["Redis 验证条件"]
 B --> C["按条件执行命令"]
 C --> D["返回结果"]
```

## Pipeline 和事务解决不同问题

Pipeline 允许客户端批量发送命令，减少逐条等待网络往返的时间。命令仍可能与其他客户端操作交错，它不会自动提供事务隔离，也不会让其中的命令一起回滚。大批次可能增加缓冲区和响应体压力，批次大小需要结合网络、内存和延迟测量。

如果应用在发送后超时，它可能不知道哪些操作已经完成。重试前要判断命令是否幂等，例如重复 `INCR` 会再次增加计数。要实现可靠的业务去重，必须结合请求标识、存储约束和失败恢复一起设计。

[Redis 官方文档 · 事务](https://redis.io/docs/latest/develop/using-commands/transactions/) · [Lua 脚本](https://redis.io/docs/latest/develop/programmability/eval-intro/) · [Pipeline](https://redis.io/docs/latest/develop/using-commands/pipelining/) · [SET](https://redis.io/docs/latest/commands/set/)
