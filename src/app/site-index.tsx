import { notFound } from "next/navigation";
import { tagPath } from "@/core/tags";
import { loadCategories, loadPublishedDocument, loadPublishedList } from "./data";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";
import { loadSite } from "./site";
import { TrackView } from "./track-view";
import { PortfolioGallery } from "./profile-cover";
import { profileLinks } from "./gallery/content";
import { ArticleBranch, ArticleTree } from "./gallery/article-tree";

export async function SiteIndex({ categorySlug, tag, notes = false }: { categorySlug?: string; tag?: string; notes?: boolean }) {
  const isHome = !categorySlug && !tag && !notes;
  const [categories, posts, site, about] = await Promise.all([
    loadCategories(), loadPublishedList(categorySlug, tag), loadSite(), isHome ? loadPublishedDocument("about") : null,
  ]);
  const category = categories.find(c => c.slug === categorySlug);
  if ((categorySlug && !category) || (tag && posts.length === 0)) notFound();
  const articles = posts.map(({ id, slug, title, categorySlug }) => ({ id, slug, title, categorySlug }));
  const profile = about?.kind === "page" ? about : null;
  const heading = tag ? `标签 · ${tag}` : category?.name ?? "文章";
  const unfiled = notes ? articles.filter(article => article.categorySlug === null) : [];
  return <main>
    {isHome ?
      <PortfolioGallery name={site.author || site.name} role={profile?.title} social={profileLinks(profile?.body ?? "")}
        posts={articles} categories={categories} messageURL="/message?from=%2F" />
      : <div className="galley-paper-sheet galley-article-page">
      <div className="galley-article-column">
        <title>{`${heading} · ${site.name}`}</title>
        <SiteHeader section="writing" />
        {notes ? <><ArticleTree articles={articles} categories={categories} />
          {unfiled.length > 0 && <ArticleBranch title="未分类" articles={unfiled} id="unfiled" />}</>
          : <ArticleBranch title={heading} articles={articles} />}
        <SiteFooter />
      </div>
    </div>}
    <TrackView path={tag ? tagPath(tag) : categorySlug ? `/category/${categorySlug}` : notes ? "/notes" : "/"} />
  </main>;
}
