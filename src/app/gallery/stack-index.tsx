import Link from "next/link";
import { stack } from "../about/tech-stack";

export function StackIndex() {
  return <div className="galley-paper-sheet"><main className="galley-chapter" id="tech-stack">
    <Link href="/" className="galley-paper-back">← 返回首页</Link>
    <h1>Vault</h1>
    <p className="galley-chapter-subtitle">技术与框架</p>
    {stack.map((group, i) => <details className="galley-stack-entry" key={group.name} open={i === 0}>
      <summary>{group.name}</summary><dl>{group.rows.map(row => <div key={row.category}><dt>{row.category}</dt><dd>{row.frameworks.join(" · ")}</dd></div>)}</dl>
    </details>)}
  </main></div>;
}
