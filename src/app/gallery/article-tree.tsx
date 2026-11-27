import { ViewTransition } from "react";
import Link from "next/link";
import "./article-index.css";

export type TreeArticle = { id: string; title: string; slug: string; categorySlug: string | null };
export type TreeCategory = { name: string; slug: string };

// Six pen strokes form the handwritten Notes cover. The SVG keeps its
// silhouette when the gallery folds and the link works before hydration.
const noteStrokes = [
  "M19 181C22 137 29 88 39 42Q42 29 48 29C58 27 60 54 64 79C70 112 79 153 91 174Q94 180 98 170C109 133 121 73 130 38Q135 18 143 13",
  "M178 87C155 83 134 110 132 139C129 161 137 174 151 174C176 174 194 138 194 113C194 97 189 87 178 87",
  "M253 36C243 60 225 110 218 141C212 166 216 175 229 171C241 168 250 159 259 147",
  "M207 94Q232 93 265 81",
  "M274 132C297 131 328 115 327 99C325 85 309 85 293 98C275 111 261 142 268 160C278 184 305 174 330 157",
  "M416 94C402 82 377 85 365 96C348 112 357 125 377 134C399 144 403 158 389 169C376 179 350 175 343 162",
];

export function ArticleTree({ articles, categories, inGallery = false }: {
  articles: TreeArticle[]; categories: TreeCategory[]; inGallery?: boolean;
}) {
  if (inGallery) return <Link href="/notes" prefetch={false} className="galley-notes-cover" aria-label={`浏览全部 ${articles.length} 篇文章`}>
    <svg viewBox="0 0 440 205" className="galley-notes-signature" fill="none" stroke="currentColor" strokeWidth="10.5"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {noteStrokes.map(stroke => <path key={stroke} d={stroke} pathLength="1" />)}
    </svg>
    <span className="galley-notes-open" aria-hidden="true">+</span>
  </Link>;

  const counts = new Map<string | null, number>();
  for (const article of articles) counts.set(article.categorySlug, (counts.get(article.categorySlug) ?? 0) + 1);
  const groups = categories.filter(category => counts.has(category.slug)).map(category => ({
    name: category.name, href: "/category/" + category.slug, count: counts.get(category.slug),
  }));
  if (counts.has(null)) groups.push({ name: "未分类", href: "/notes#unfiled", count: counts.get(null) });
  return <section className="galley-article-index" aria-label="文章">
    <header className="galley-article-index-head">
      <h1>文章</h1>
      <p>{articles.length} 篇</p>
    </header>
    {articles.length > 0 ? <div className="galley-article-index-columns">
      <nav aria-label="最近发布">
        <h2>最近发布</h2>
        <ul className="galley-article-links">
          {articles.slice(0, 4).map(article => <li key={article.id}>
            <Link href={"/posts/" + article.slug} prefetch={false}>
              <span>{article.title}</span><span aria-hidden="true">↗</span>
            </Link>
          </li>)}
        </ul>
      </nav>
      <nav aria-label="按分类浏览" id="categories">
        <h2>分类</h2>
        <ul className="galley-article-links">
          {groups.map(group => <li key={group.href}>
            <Link href={group.href} prefetch={false}>
              <span>{group.name}</span><small>{group.count} 篇</small>
            </Link>
          </li>)}
        </ul>
      </nav>
    </div> : <p className="galley-article-empty">还没有已发布的文章。</p>}
  </section>;
}

export function ArticleBranch({ title, articles, id }: { title: string; articles: TreeArticle[]; id?: string }) {
  const Heading = id ? "h2" : "h1";
  return <section className="galley-article-group" id={id} aria-label={title}>
    {!id && <Link href="/notes" className="galley-article-return">← 文章</Link>}
    <header className="galley-article-index-head">
      <Heading>{title}</Heading><p>{articles.length} 篇</p>
    </header>
    {articles.length ? <ul className="galley-article-links">
      {articles.map(article => <li key={article.id}>
        <Link href={"/posts/" + article.slug} prefetch={false}>
          <ViewTransition name={`post-title-${article.id}`} share="morph-title" default="none"><span>{article.title}</span></ViewTransition>
          <span aria-hidden="true">↗</span>
        </Link>
      </li>)}
    </ul> : <p className="galley-article-empty">这个分类还没有文章。</p>}
  </section>;
}
