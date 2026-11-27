import { useState } from "react";
import { createRoot } from "react-dom/client";
import "katex/dist/katex.min.css";
import "./reader.css";
import type { WrittenDate } from "../src/core/markup/parse";
import type { RenderableDocument } from "../src/core/services/documents";
import type { TraceResult } from "../src/core/algo/trace-shared";
import { ArticleListDate } from "../src/app/article-list-date";
import { ReaderSettings } from "../src/app/reader-settings";
import { PortfolioGallery } from "../src/app/profile-cover";
import { ArticleBranch, ArticleTree } from "../src/app/gallery/article-tree";
import { StackIndex } from "../src/app/gallery/stack-index";
import { Toc } from "../src/render/client/toc";
import { extractToc } from "../src/render/toc";
import { Browser } from "@capacitor/browser";
import type { Markdown } from "../src/render/Markdown";

type Entry = Pick<RenderableDocument, "id" | "slug" | "title" | "summary" | "category"> & { publishedAt: string | null; writtenDate: WrittenDate | null };
type Library = { name: string; author: string; description: string; siteURL?: string; profileTitle?: string; social?: { github?: string; csdn?: string }; hasAbout: boolean; categories: { slug: string; name: string }[]; posts: (Entry & { text: string })[] };
type Article = Entry & Pick<RenderableDocument, "body" | "blocks" | "posts" | "tags"> & { traces: Record<string, TraceResult> };

function Header({ library }: { library: Library }) {
  return <header className="galley-header">
    <a href="/" className="galley-sitename">{library.name}</a>
    <nav className="galley-nav" aria-label="主导航">
      <a href="/notes">文章</a>
      {library.hasAbout && <a href="/#intro">关于我</a>}
      <a href="/search">搜索</a>
      {library.siteURL && <a href={library.siteURL} onClick={e => {
        e.preventDefault();
        void Browser.open({ url: library.siteURL! });
      }}>在线站点</a>}
    </nav>
  </header>;
}

function DateLabel({ item }: { item: Entry }) {
  return <ArticleListDate publishedAt={item.publishedAt ? new Date(item.publishedAt) : null} writtenDate={item.writtenDate ?? undefined} />;
}

function Archive({ library, category, search }: { library: Library; category?: string; search: boolean }) {
  const [query, setQuery] = useState(new URLSearchParams(location.search).get("q") ?? "");
  const term = query.trim().toLocaleLowerCase();
  const posts = library.posts.filter(p => (!category || p.category?.slug === category) &&
    (!search || !term || [p.title, p.summary, p.text].some(s => s.toLocaleLowerCase().includes(term))));
  const home = !category && !search && location.pathname !== "/notes";
  const articles = posts.map(p => ({ id: p.id, slug: p.slug, title: p.title, categorySlug: p.category?.slug ?? null }));
  if (home) return <PortfolioGallery name={library.author || library.name} role={library.profileTitle}
    social={library.social ?? {}} categories={library.categories} posts={articles}
    messageURL={library.siteURL ? library.siteURL + "/message?from=%2F" : undefined} siteURL={library.siteURL} />;
  if (!search) {
    const unfiled = articles.filter(article => article.categorySlug === null);
    return <div className="galley-paper-sheet galley-article-page"><div className="galley-article-column"><Header library={library} />
      {category ? <ArticleBranch title={library.categories.find(c => c.slug === category)?.name ?? category} articles={articles} />
        : <><ArticleTree articles={articles} categories={library.categories}/>
          {unfiled.length > 0 && <ArticleBranch title="未分类" articles={unfiled} id="unfiled" />}</>}
    </div></div>;
  }
  return <>
    <div className="galley-paper-sheet"><div className="galley-home galley-paper-index">
      <Header library={library} />
      <section id="writing" className="galley-archive">
        <div className="galley-archive-head"><h2>搜索文章</h2><span>{posts.length} 篇</span></div>
        <label className="galley-search mt-5"><input type="search" aria-label="搜索文章" placeholder="搜索标题和正文" value={query} onChange={e => setQuery(e.target.value)} /></label>
        {posts.length === 0 && <p className="galley-empty">没有找到文章。</p>}
        <ul className="galley-list">{posts.map(p => <li key={p.slug}>
          <a href={`/posts/${p.slug}`} className="galley-row">
            <span className="galley-row-meta"><DateLabel item={p} /><span className="galley-row-category">{p.category?.name}</span></span>
            <span className="galley-row-main"><span className="galley-row-title">{p.title}</span><span className="galley-row-summary">{p.summary}</span></span>
            <span className="galley-row-arrow" aria-hidden="true">↗</span>
          </a>
        </li>)}</ul>
      </section>
    </div></div>
  </>;
}

function ReadingPage({ library, page, MarkdownBody }: { library: Library; page: Article; MarkdownBody: typeof Markdown }) {
  const toc = extractToc(page.body);
  return <div className="galley-paper-sheet galley-paper-reader"><div className="galley-progress" aria-hidden="true" /><div className="galley-page pb-12">
    <Header library={library} />
    <article className="galley-article">
      <header className="galley-article-header"><h1 className="galley-title">{page.title}</h1>
        {page.summary && <p className="galley-article-summary">{page.summary}</p>}
        <div className="galley-byline"><p className="galley-meta"><span className="galley-byline-author">{library.author}</span><DateLabel item={page} /></p>
          <div className="galley-reading-tools"><ReaderSettings /></div></div>
      </header>
      {toc.length >= 3 && <Toc items={toc} />}
      <MarkdownBody body={page.body} blocks={page.blocks} posts={page.posts} traces={page.traces} />
    </article>
    <footer className="galley-footer"><nav><a href="/notes">返回文章目录</a></nav></footer>
  </div></div>;
}

async function load<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error("无法读取本地内容");
  return response.json();
}

const container = document.getElementById("library")!;
const root = createRoot(container);
async function start() {
  const library = await load<Library>("/library.json");
  const path = location.pathname;
  if (path === "/about") { location.replace("/#intro"); return; }
  const slug = library.posts.find(p => "/posts/" + p.slug === path)?.slug;
  const category = library.categories.find(c => "/category/" + c.slug === path);
  document.title = library.name;
  if (slug) {
    const [article, { Markdown }] = await Promise.all([load<Article>(`/articles/${slug}.json`), import("../src/render/Markdown")]);
    document.title = article.title;
    root.render(<ReadingPage library={library} page={article} MarkdownBody={Markdown} />);
  } else if (path === "/stack") {
    root.render(<StackIndex />);
  } else if (path === "/notes" || path === "/" || path === "/index.html" || path === "/search" || category) {
    root.render(<Archive library={library} category={category?.slug} search={path === "/search"} />);
  } else {
    root.render(<div className="galley-page galley-empty"><p>此页面未收录在离线版中。</p><a href="/">返回文章目录</a></div>);
  }
  container.removeAttribute("aria-busy");
  // 页面数据来自安装包，在 React 挂载后再定位跨页链接的小节。
  if (location.hash) requestAnimationFrame(() => {
    const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (!target?.classList.contains("galley-deck-frame")) target?.scrollIntoView();
  });
}

start().catch(() => {
  container.removeAttribute("aria-busy");
  root.render(<div className="galley-page galley-empty"><p>无法打开阅读包。</p><a href="/">返回首页</a></div>);
});
