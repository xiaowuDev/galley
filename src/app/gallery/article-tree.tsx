import { BambooSprig, BambooStem, stemX } from "./bamboo-sprig";
import { ViewTransition, type CSSProperties } from "react";
import Link from "next/link";

export type TreeArticle = { id: string; title: string; slug: string; categorySlug: string | null };
export type TreeCategory = { name: string; slug: string };

export function ArticleTree({ articles, categories }: { articles: TreeArticle[]; categories: TreeCategory[] }) {
  const counts = new Map<string | null, number>();
  for (const article of articles) counts.set(article.categorySlug, (counts.get(article.categorySlug) ?? 0) + 1);
  const branches = categories.filter(c => counts.has(c.slug)).map(c => ({
    label: c.name, count: counts.get(c.slug) ?? 0, href: "/category/" + c.slug,
  }));
  if (counts.has(null)) branches.push({ label: "未分类", count: counts.get(null) ?? 0, href: "/notes#unfiled" });
  const joints = branches.map((_, i) => 83 - (i + .5) * 65 / branches.length);
  return <section className="galley-tree-scene" aria-label="文章树">
    <header className="galley-tree-heading"><h2>文章树</h2><p>{articles.length} 篇手记</p></header>
    <div className="galley-tree-landscape">
      <div id="categories" className="galley-tree-canopy" style={{ "--branch-count": branches.length } as CSSProperties}>
        <BambooStem joints={joints} />
        <nav aria-label="文章分类">
          {branches.map((branch, i) => <Link key={branch.href} href={branch.href} className="galley-tree-bough"
            style={{ "--height": joints[i] + "%", "--stem-x": stemX(joints[i]) + "%", "--sprig-delay": (120 + Math.min(i, 6) * 80) + "ms" } as CSSProperties}>
            <span>{branch.label}<small>{branch.count} 篇</small></span><BambooSprig leaves={branch.count} />
          </Link>)}
        </nav>
      </div>
    </div>
    {!articles.length && <p className="galley-tree-empty">还没有已发布的文章。</p>}
  </section>;
}

export function ArticleBranch({ title, articles, id }: { title: string; articles: TreeArticle[]; id?: string }) {
  return <section className="galley-article-branch" id={id} aria-label={title}>
    <div className="galley-branch-heading">
      <Link href="/notes">← 文章树</Link>
      <h1>{title}</h1><p>{articles.length} 篇手记</p>
    </div>
    {articles.length ? <ul className="galley-leaves">
      {articles.map((article, i) => <li key={article.slug} style={{ "--leaf-delay": Math.min(i, 6) * 45 + "ms" } as CSSProperties}>
        <BambooSprig leaves={1} />
        <Link href={"/posts/" + article.slug} prefetch={false}>
          <ViewTransition name={`post-title-${article.id}`} share="morph-title" default="none"><span>{article.title}</span></ViewTransition>
          <i aria-hidden="true">↗</i>
        </Link>
      </li>)}
    </ul> : <p>这个分枝还没有文章。</p>}
  </section>;
}
