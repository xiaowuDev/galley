"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { sendMessage, type MessageState } from "./actions";

/** 留言表单。提交成功后整个表单换成盖章回执。 */
export function MessageForm({ from }: { from?: string }) {
  const [state, setState] = useState<MessageState>({});
  const [pending, startTransition] = useTransition();

  const receipt = useRef<HTMLDivElement>(null);
  const stamp = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!state.ok || !stamp.current?.animate || !receipt.current) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    if (reduced.matches) return;
    const impression = stamp.current.animate([
      { opacity: 0, transform: "scale(1.6) rotate(-14deg)" },
      { opacity: 1, transform: "scale(.96) rotate(-8deg)", offset: .55 },
      { opacity: 1, transform: "scale(1) rotate(-8deg)" },
    ], { duration: 340, easing: "cubic-bezier(.34,1.3,.64,1)" });
    const bounce = receipt.current.animate([{ translate: "0 2px" }, { translate: "0 0" }], { duration: 120 });
    const stop = () => { impression.cancel(); bounce.cancel(); };
    reduced.addEventListener("change", stop);
    return () => { reduced.removeEventListener("change", stop); stop(); };
  }, [state.ok]);

  if (state.ok) {
    return (
      <div ref={receipt} className="galley-form galley-message-receipt">
        <p role="status">已收到，谢谢你。留了联系方式的话，站长可能会回复你。</p>
        <div ref={stamp} className="galley-stamp" aria-hidden="true">
          <svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="30" /><circle cx="32" cy="32" r="26" /></svg>
          <span>已收到</span>
        </div>
      </div>
    );
  }
  return (
    <form
      // 页面脚本还没加载好时点了提交，浏览器会按默认方式提交表单。写明用 POST，填的内容（包括密码）就不会出现在网址里。
      method="post"
      className="galley-form"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(async () => setState(await sendMessage({}, data)));
      }}
    >
      {from && <input type="hidden" name="from" value={from} />}
      {/* 给自动提交的程序准备的字段：真人看不到它，也不会填。填了的提交不会被保存。 */}
      <div className="galley-form-trap" aria-hidden="true">
        <label>
          网站（请不要填写）
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <label>
        <span>想说的话</span>
        <textarea name="body" required rows={6} maxLength={2000} />
      </label>
      <div className="galley-form-row">
        <label>
          <span>怎么称呼你</span>
          <input name="name" maxLength={40} autoComplete="nickname" />
        </label>
        <label>
          <span>联系方式（选填，想收到回复的话）</span>
          <input name="contact" maxLength={100} autoComplete="email" />
        </label>
      </div>
      {state.error && <p className="galley-form-error">{state.error}</p>}
      <button disabled={pending}>{pending ? "正在发送" : "发送"}</button>
    </form>
  );
}
