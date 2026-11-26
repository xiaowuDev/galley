"use client";

import { BoilLine } from "./boil-line";
import { useEffect, useRef, useState, type CSSProperties } from "react";

const stages = [
  { company: "广州金数盾", role: "数据开发实习生", when: "2024.09 — 2025.03", note: "我在大三参与开发本地数据处理工具，用来解析支付和银行流水。" },
  { company: "美团", role: "数据开发实习生", when: "2025.04 — 2025.10", note: "我加入到店餐饮团队，参与餐饮业务的数据研发。" },
  { company: "AI 初创公司", role: "数据开发工程师", when: "1 月 — 8 月", note: "我负责数据平台的数据开发。产品采用企业本地部署，运行在客户自己的环境里。" },
  { company: "海鸟国际旅行", role: "技术负责人", when: "现任", note: "现在我负责 OTA 平台、微信小程序「海鸟旅游」和供应商 App 的技术建设。", website: "https://hainiaolvxing.cn/" },
];

export function Career() {
  const [selected, setSelected] = useState(stages.length - 1);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const frame = panel.current;
    if (!frame) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        frame.dataset.visible = "";
        observer.disconnect();
      }
    }, { threshold: .35 });
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);
  const stage = stages[selected];
  return <section ref={panel} id="career" className="galley-deck-frame galley-career" aria-label="工作轨迹">
    <h2>工作轨迹</h2>
    <div className="galley-career-body">
      <div className="galley-career-track">
        <div className="galley-career-line" aria-hidden="true"><BoilLine /><BoilLine vertical /></div>
        <ol className="galley-career-stops" style={{ "--stop": selected } as CSSProperties}>
          {stages.map((item, i) => <li key={item.company}>
            <button type="button" aria-pressed={selected === i} aria-controls="galley-career-story" onClick={() => setSelected(i)}>
              <span>{item.when}</span><strong>{item.company}</strong>
            </button>
          </li>)}
        </ol>
      </div>
      <div id="galley-career-story" aria-live="polite" aria-atomic="true">
        <article key={stage.company}>
          <h3>{stage.company}</h3><p className="galley-career-role">{stage.role}</p>
          <p>{stage.note}</p>
          {stage.website && <a href={stage.website} target="_blank" rel="noreferrer">hainiaolvxing.cn ↗</a>}
        </article>
      </div>
    </div>
  </section>;
}
