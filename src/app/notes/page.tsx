import { Suspense } from "react";
import { SiteIndex } from "../site-index";
export const metadata = { title: "文章树" };
export default function NotesPage() {
  return <div className="galley-site flex-1"><Suspense fallback={null}><SiteIndex notes /></Suspense></div>;
}
