import fs from "node:fs/promises";
import { profileLinks } from "../src/app/gallery/content";
import path from "node:path";
import { getDb } from "../src/core/db/client";
import { parseMarkup, splitWrittenDate } from "../src/core/markup/parse";
import { plainText } from "../src/core/markup/text";
import { listCategories } from "../src/core/services/categories";
import { getPublishedDocument, listPublished } from "../src/core/services/documents";
import { findMediaFile } from "../src/core/services/media";
import { getSiteSettings } from "../src/core/services/settings";
import { runTraces } from "../src/core/algo/trace";

// 只从前台的已发布文档生成阅读包。数据库、账号和后台配置留在服务器。
async function exportLibrary() {
  const db = getDb();
  const output = path.resolve("mobile/www");
  const articles = listPublished(db);
  const about = getPublishedDocument(db, "about");
  const profile = about?.kind === "page" ? about : null;
  const { name, description, author } = getSiteSettings(db);
  const siteURL = process.env.GALLEY_MOBILE_SITE_URL ? new URL(process.env.GALLEY_MOBILE_SITE_URL) : null;
  if (siteURL && (siteURL.protocol !== "https:" || siteURL.username || siteURL.password || siteURL.origin + "/" !== siteURL.href)) {
    throw new Error("GALLEY_MOBILE_SITE_URL 需填写线上站点的 HTTPS 根地址。");
  }
  const categories = listCategories(db).filter(c => c.publishedCount > 0).map(({ slug, name }) => ({ slug, name }));
  const media = new Set<string>();
  const posts = [];

  await fs.mkdir(path.join(output, "articles"), { recursive: true });
  for (const row of articles) {
    const doc = getPublishedDocument(db, row.slug);
    if (!doc) throw new Error(`文章已变更，请重新打包：${row.slug}`);
    const { body, writtenDate } = splitWrittenDate(doc.body);
    const blocks = Object.fromEntries(Object.entries(doc.blocks).filter(([, b]) => b.visibility === "public" && !b.isDraft)
      .map(([id, b]) => [id, { id, type: b.type, title: b.title, body: b.body, values: b.values, sources: b.sources, data: b.data }]));
    for (const source of [body, ...Object.values(blocks).map(b => b.body)]) {
      for (const image of parseMarkup(source).images) media.add(image.name);
    }
    const item = { id: doc.id, slug: doc.slug, title: doc.title, summary: doc.summary, category: doc.category, publishedAt: doc.publishedAt, writtenDate };
    if (doc.kind === "article") posts.push({ ...item, text: plainText(body) });
    const page = { ...item, body, blocks, posts: doc.posts, traces: await runTraces(body), tags: doc.tags };
    await fs.writeFile(path.join(output, "articles", doc.slug + ".json"), JSON.stringify(page));
  }
  await fs.mkdir(path.join(output, "media"), { recursive: true });
  for (const name of media) {
    const file = findMediaFile(db, name);
    if (!file) throw new Error("正文引用的图片缺失：" + name);
    await fs.copyFile(file.path, path.join(output, "media", name));
  }
  await fs.writeFile(path.join(output, "library.json"), JSON.stringify({ name, description, author, siteURL: siteURL?.origin, profileTitle: profile?.title, social: profileLinks(profile?.body ?? ""), hasAbout: !!profile, categories, posts }));
  console.log(`已打包 ${posts.length} 篇文章、${media.size} 张站内图片`);
}
exportLibrary().catch(error => { console.error(error); process.exitCode = 1; });
