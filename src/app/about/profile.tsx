import type { ReactNode } from "react";
import { extractToc } from "../../render/toc";

export function Profile({ title, summary, body, children }: {
  title: string; summary: string | null; body: string; children: ReactNode;
}) {
  const sections = extractToc(body).filter(section => section.depth === 2);
  return <article id="galley-biography" className="galley-dossier">
    <header className="galley-article-header"><h1 className="galley-title">{title}</h1>
      {summary && <p className="galley-article-summary">{summary}</p>}
    </header>
    <div className="galley-profile-layout">
      {sections.length > 0 && <nav aria-label="关于页目录" className="galley-profile-nav">
        {sections.map(s => <a key={s.id} href={"#" + s.id}>{s.text}</a>)}
      </nav>}
      {children}
    </div>
  </article>;
}
