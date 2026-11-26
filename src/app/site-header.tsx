import Link from "next/link";
import { loadHasAboutPage } from "./data";
import { loadSite } from "./site";

export async function SiteHeader({ section }: { section?: "about" | "writing" } = {}) {
  const [site, hasAbout] = await Promise.all([loadSite(), loadHasAboutPage()]);
  return (
    <header className="galley-header">
      <Link href="/" className="galley-sitename">{site.name}</Link>
      <nav className="galley-nav" aria-label="主导航">
        <Link href="/notes" aria-current={section === "writing" ? "location" : undefined}>文章</Link>
        {hasAbout && <Link href="/#intro" aria-current={section === "about" ? "page" : undefined}>关于我</Link>}
        <Link href="/search">搜索</Link>
      </nav>
    </header>
  );
}
