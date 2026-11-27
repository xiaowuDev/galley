import type { CSSProperties } from "react";
import Link from "next/link";
import { BookOpen } from "lucide-react";
import { GalleryTrack } from "./gallery/track";
import { Portrait } from "./gallery/portrait";
import { VaultScrub } from "./gallery/vault-scrub";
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
  return <GalleryTrack name={name}>
    <section id="intro" className="galley-deck-frame galley-intro-sheet" aria-label="自我介绍">
      <Portrait name={name} />
      <div className="galley-intro-copy galley-intro-signature">
        <header>
          <h1 aria-label={name}>{tokens.map((token, i) => <span key={i} aria-hidden="true"
            className={token.trim() ? undefined : "galley-ink-space"} style={{ "--i": i } as CSSProperties}><span className="galley-signature-glyph">{token}</span></span>)}</h1>
          <p>{profileTitle || "个人博客"}</p>
        </header>
        <div className="galley-intro-now">
          <h2>近况</h2>
          <p>我在海鸟国际旅行负责技术，做旅游 OTA 平台、微信小程序「海鸟旅游」和供应商 App。</p>
        </div>
        <p>从数据开发到企业本地部署的 AI 产品，再到旅行平台，我把一路遇到的技术问题写在这里。</p>
        <p>工作之外，喜欢玩《王者荣耀》、陪猫，或者出门散步。</p>
        <nav aria-label="个人手记"><a href="#writing" className="galley-magnetic"><span>读我的文章 <BookOpen size={14} aria-hidden="true" /></span></a></nav>
      </div>
    </section>
    <section id="desk" className="galley-deck-frame galley-desk-sheet" aria-label="书桌"><Desk name={name} firstPost={posts[0]} /></section>
    <section id="tech-stack" className="galley-deck-frame galley-word-sheet" aria-label="技术与框架">
      <VaultScrub />
    </section>
    <Career />
    <LifeAlbum />
    <section id="writing" className="galley-deck-frame" aria-label="文章">
      <ArticleTree articles={posts} categories={categories} inGallery />
    </section>
    <section id="clock" className="galley-deck-frame" aria-label="北京时间"><ClockScene /></section>
    <section id="contact" className="galley-deck-frame galley-contact-sheet" aria-label="联系">
      <Link href="/search">搜索</Link>
      {social.github && <a href={social.github} target="_blank" rel="noreferrer">GitHub</a>}
      <a className="galley-contact-center galley-magnetic" href={messageURL || "/notes"}><span>{messageURL ? "给我留言" : "阅读手记"} ↗</span></a>
      {social.csdn && <a href={social.csdn} target="_blank" rel="noreferrer">CSDN</a>}
      {siteURL ? <a href={siteURL} target="_blank" rel="noreferrer">在线站点</a> : <Link href="/notes">文章</Link>}
    </section>
  </GalleryTrack>;
}
