import type { CSSProperties } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { GalleryTrack } from "./gallery/track";
import { Portrait } from "./gallery/portrait";
import { LifeAlbum } from "./gallery/life-album";
import { Career } from "./gallery/career";
import { ClockScene, Desk } from "./gallery/objects";
import { ArticleTree, type TreeArticle, type TreeCategory } from "./gallery/article-tree";

type GalleryProps = {
  name: string;
  role?: string;
  posts: TreeArticle[];
  categories: TreeCategory[];
  social: { github?: string; csdn?: string };
  messageURL?: string;
  siteURL?: string;
};

export function PortfolioGallery({ name, role, posts, categories, social, messageURL, siteURL }: GalleryProps) {
  const profileTitle = role?.replace(/^.*?\s*·\s*/, "").trim();
  const tokens = name.match(/[\p{Script=Latin}\p{N}\p{M}]+|\s+|./gu) ?? [];
  const links = [["#writing", "读文章"], ["#career", "工作轨迹"], ["#life-album", "生活相册"]];
  return <GalleryTrack name={name}>
    <section id="intro" className="galley-deck-frame galley-intro-sheet" aria-label="自我介绍">
      <Portrait name={name} />
      <div className="galley-intro-copy galley-intro-signature">
        <header>
          <h1 aria-label={name}>{tokens.map((token, i) => <span key={i} aria-hidden="true"
            className={token.trim() ? undefined : "galley-ink-space"} style={{ "--i": i } as CSSProperties}><span className="galley-signature-glyph">{token}</span></span>)}</h1>
          <p>{profileTitle || "个人博客"}</p>
        </header>
        <p>Java · Python · Rust · NestJS · Taro</p>
        <nav>{links.map(([href, label], i) => <a key={href} href={href} className="galley-magnetic" style={{ "--i": i } as CSSProperties}>
          <span>{label} <ArrowUpRight size={14} aria-hidden="true" /></span>
        </a>)}</nav>
      </div>
    </section>
    <section id="writing" className="galley-deck-frame galley-tree-sheet" aria-label="文章树">
      <ArticleTree articles={posts} categories={categories} />
    </section>
    <Career />
    <section className="galley-deck-frame galley-desk-sheet" aria-label="书桌"><Desk name={name} firstPost={posts[0]} /></section>
    <section id="tech-stack" className="galley-deck-frame galley-word-sheet" aria-label="技术与框架">
      <Link href="/stack" className="galley-word-link galley-vault-link"><span>Vault</span>
        <div className="galley-vault-strip" aria-hidden="true">Java　 /　 NestJS　 /　 Python　 /　 Rust　 /　 Taro</div><small>技术与框架 ↗</small></Link>
    </section>
    <LifeAlbum />
    <section className="galley-deck-frame" aria-label="北京时间"><ClockScene /></section>
    <section className="galley-deck-frame galley-contact-sheet" aria-label="联系">
      <Link href="/search">搜索</Link>
      {social.github && <a href={social.github} target="_blank" rel="noreferrer">GitHub</a>}
      <a className="galley-contact-center galley-magnetic" href={messageURL || "/notes"}><span>{messageURL ? "给我留言" : "阅读手记"} ↗</span></a>
      {social.csdn && <a href={social.csdn} target="_blank" rel="noreferrer">CSDN</a>}
      {siteURL ? <a href={siteURL} target="_blank" rel="noreferrer">在线站点</a> : <Link href="/notes">文章树</Link>}
    </section>
  </GalleryTrack>;
}
