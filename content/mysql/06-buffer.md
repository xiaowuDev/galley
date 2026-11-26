一张热商品的详情，每秒被查很多次。如果每次都从磁盘读同一个数据页，磁盘很快就会忙起来。InnoDB 有一块内存，叫 Buffer Pool，用来缓存数据页和索引页。

```mermaid
flowchart LR
 Q["查询"] --> P{"页在 Buffer Pool？"}
 P -->|"在"| M["直接访问内存页"]
 P -->|"不在"| D["从磁盘读取页"]
 D --> M
 W["修改数据"] --> M
 M --> F["脏页之后刷回磁盘"]
```

更新内存页后，该页成为脏页。后台会根据检查点和内存压力等情况刷新。事务提交不要求每个脏页当场写回数据文件，redo 承担崩溃恢复的重要工作。

Buffer Pool 并非越大越好。还要给连接、排序、操作系统和其他进程留空间。调整前先看实例的内存余量、缓冲池命中、脏页与磁盘读写。批量扫描可能把大量冷页带入缓存，影响其他工作负载。MySQL 使用改进的 LRU 策略来缓解扫描对热页的影响。

```sql
SHOW GLOBAL STATUS LIKE 'Innodb_buffer_pool_read%';
SHOW GLOBAL STATUS LIKE 'Innodb_buffer_pool_pages%';
```

这些是累计计数或当前状态，观察变化速率比只看某一时刻的数字更有意义。调整前后要结合业务响应时间和磁盘指标一起判断。

[MySQL 官方手册 · Buffer Pool](https://dev.mysql.com/doc/refman/8.4/en/innodb-buffer-pool.html)
