import { preload } from "react-dom";
import { Suspense } from "react";
import { SiteIndex } from "./site-index";

export default function Home() {
  preload("/art/deck/portrait-pixel.png", { as: "image", fetchPriority: "high" });
  return (
    <div className="galley-site flex-1">
      <Suspense fallback={null}>
        <SiteIndex />
      </Suspense>
    </div>
  );
}
