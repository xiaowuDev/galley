// 教学模型：假设订单持有一份库存，按步骤交错模拟并发。
const flow = graph("关单任务>订单,支付回调>订单,订单>库存", { layout: "layers" });
const db = { order: "待支付", held: true, returned: 0 };
let rows = "尚未执行";
let transaction = "未开始";
let staged = "无";
legend({ active: "当前执行", found: "更新成功", dim: "未生效" });
function show(actor, note, tone = "active") {
  for (const name of flow.nodes) flow.mark(name, null);
  flow.mark(actor, tone);
  flow.label("订单", db.order);
  flow.label("库存", db.held ? "持有 / 回补 0 份" : "已释放 / 回补 " + db.returned + " 份");
  vars({ 已提交订单: db.order, 已提交库存标记: db.held ? "持有" : "已释放",
    已提交回补份数: db.returned, 影响行数: rows, 当前事务: transaction, 未提交修改: staged });
  step(note);
}
show("关单任务", "先读取候选：关单任务看到待支付，这个查询结果只是快照。");
show("支付回调", "支付回调也读到待支付。真正更新时，仍须判断数据库当前状态。");
if (input === "payment") {
  rows = db.order === "待支付" ? 1 : 0;
  if (rows === 1) db.order = "已支付";
  transaction = "支付事务已提交";
  show("支付回调", "支付先推进成功。关单任务手里的旧快照没有随之刷新。", "found");
  rows = db.order === "待支付" ? 1 : 0;
  transaction = "关单更新未命中";
  show("关单任务", "再次检查当前状态已不是待支付：影响 0 行，不能覆盖已支付。", "dim");
  show("库存", "没有成功关单，就不能释放这份库存。回补仍为 0 份。");
} else {
  const attempts = input === "rollback" ? 2 : 1;
  for (let attempt = 0; attempt < attempts; attempt++) {
    transaction = "关单事务进行中";
    rows = db.order === "待支付" ? 1 : 0;
    const draft = { ...db };
    if (rows === 0) break;
    draft.order = "已关闭";
    staged = "订单 → 已关闭";
    show("关单任务", "关单条件更新命中 1 行。修改尚未提交，右侧列出的已提交事实保持原样。");
    rows = draft.held ? 1 : 0;
    if (rows === 1) { draft.held = false; draft.returned += 1; }
    staged = "订单关闭；标记释放；回补 +1";
    show("库存", "只有持有标记成功改为释放，才在同一事务里回补库存。");
    if (input === "rollback" && attempt === 0) {
      transaction = "写入失败，已回滚";
      staged = "无：整组修改撤销";
      show("订单", "假设后续本地写入失败：不提交草稿，关闭、标记和回补一起撤回。");
      continue;
    }
    Object.assign(db, draft);
    transaction = "关单事务已提交";
    staged = "无";
    show("订单", "相关写入一起提交：订单已关闭、库存已释放、回补 1 份。", "found");
  }
  if (input === "duplicate") {
    transaction = "重复释放调用";
    rows = db.held ? 1 : 0;
    if (rows === 1) { db.held = false; db.returned += 1; }
    show("库存", "再来一次释放：标记已释放，影响 0 行。回补仍为 1 份。", "dim");
  } else if (input === "close") {
    rows = db.order === "待支付" ? 1 : 0;
    transaction = "支付尝试回滚";
    show("支付回调", "支付条件更新输给关单：影响 0 行，本次处理回滚并返回失败。", "dim");
    transaction = "通知重试，重新分类";
    show("支付回调", "重试读取到已关闭，转入到账与补偿处理，库存不再回补。");
  } else {
    show("订单", "重试成功后才出现已提交的关闭与回补结果。事务保证这一组事实一起成立。");
  }
}
