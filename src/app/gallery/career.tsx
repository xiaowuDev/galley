"use client";

import { useState, type CSSProperties } from "react";

const stages = [
  { title: "广州金数盾", role: "数据开发实习生", when: "2024.09 — 2025.03", note: "我在大三参与开发本地数据处理工具，用来解析支付和银行流水。第一次走进团队，心里挺忐忑。" },
  { title: "美团", role: "数据开发实习生", when: "2025.04 — 2025.10", note: "我加入到店餐饮团队，参与餐饮业务的数据研发。拿到这份实习时我特别高兴，真正做起来，压力也很大。" },
  { title: "AI 初创公司", role: "数据开发工程师", when: "1 月 — 8 月", note: "我负责数据平台的数据开发。产品采用企业本地部署，运行在客户自己的环境里。那时我觉得终于能放开手脚做事，后来融资遇到问题，这次创业没能走下去。" },
  { title: "全栈开发工程师" },
];

export function Career() {
  const [selected, setSelected] = useState(stages.length - 1);
  const stage = stages[selected];
  return <section id="career" className="galley-deck-frame" aria-label="工作轨迹">
    <details className="galley-career">
      <summary aria-label="工作轨迹">
        <span className="galley-career-cover" aria-hidden="true"><span>Colle</span><span>ction</span></span>
        <span className="galley-career-label">工作轨迹</span>
        <span className="galley-career-close" aria-hidden="true">×</span>
      </summary>
      <div className="galley-career-body">
        <div className="galley-career-track" style={{ "--career-stops": stages.length } as CSSProperties}>
          <div className="galley-career-line" aria-hidden="true" />
          <ol className="galley-career-stops">
            {stages.map((item, i) => <li key={item.title}>
              <button type="button" aria-pressed={selected === i} aria-controls="galley-career-story" onClick={() => setSelected(i)}>
                <span>{item.when}</span><strong>{item.title}</strong>
              </button>
            </li>)}
          </ol>
        </div>
        <div id="galley-career-story" aria-live="polite" aria-atomic="true">
          <article key={stage.title}>
            <h3>{stage.title}</h3>
            {stage.role && <p className="galley-career-role">{stage.role}</p>}
            {stage.note && <p>{stage.note}</p>}
          </article>
        </div>
      </div>
    </details>
  </section>;
}
