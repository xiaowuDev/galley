"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { ZoomImage } from "../../render/client/image";
import "./life-album.css";

const photos = [
  { file: "cat-portrait", alt: "我的猫坐在浅色靠垫旁，歪着头看镜头", desktop: [36, 27, 17], phone: [27, 24, 36], ratio: "3 / 4", speed: 1.54, depth: 46, fog: .03 },
  { file: "cat-sofa", alt: "猫趴在灰色沙发靠背上，一只前爪垂下来", desktop: [75, 20, 24], phone: [73, 12, 34], ratio: "4 / 3", speed: .81, depth: -46, fog: .28 },
  { file: "cat-asleep", alt: "猫蜷在被子上睡着了，蓬松的尾巴环在身前", desktop: [16, 69, 24], phone: [68, 44, 43], ratio: "4 / 3", speed: 1.19, depth: -15, fog: .13 },
  { file: "game-profile", alt: "我的王者荣耀个人主页，截图里记录着 2925 场对战", desktop: [78, 59, 29], phone: [32, 63, 53], ratio: "2622 / 1206", speed: 1.42, depth: 31, fog: .04 },
  { file: "game-ying", alt: "英雄影的个人荣誉页，截图里是 133 场对战和 63.2% 胜率", desktop: [48, 83, 23], phone: [63, 80, 48], ratio: "2622 / 1206", speed: .92, depth: -28, fog: .18 },
] as const;

export function LifeAlbum() {
  const field = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = field.current!;
    const observer = new IntersectionObserver(([entry]) => {
      node.toggleAttribute("data-visible", entry.isIntersecting);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return <section id="life-album" className="galley-deck-frame galley-album-sheet galley-photography" aria-label="生活相册">
    <div ref={field} className="galley-photography-field">
      {photos.map(photo => {
        const [x, y, width] = photo.desktop;
        const [phoneX, phoneY, phoneWidth] = photo.phone;
        // Start each continuous drift at its composed position. Wrap only when
        // both edges of the picture have moved outside the frame.
        const start = 130 - x;
        const style = {
          "--photo-x": x + "%", "--photo-y": y + "%", "--photo-width": width + "%",
          "--phone-x": phoneX + "%", "--phone-y": phoneY + "%", "--phone-width": phoneWidth + "%",
          "--ratio": photo.ratio, "--depth": photo.depth + "px", "--fog": photo.fog,
          "--from": start + "cqw", "--to": (-30 - x) + "cqw",
          "--duration": 160 / photo.speed + "s", "--delay": -start / photo.speed + "s",
        } as CSSProperties;
        return <div key={photo.file} className="galley-photography-print" style={style}>
          <ZoomImage src={"/art/deck/life/" + photo.file + ".webp"} alt={photo.alt} />
        </div>;
      })}
    </div>
    <details className="galley-photography-note" onKeyDown={event => {
      if (event.key === "Escape" && event.currentTarget.open) {
        event.currentTarget.open = false;
        event.currentTarget.querySelector("summary")?.focus();
        event.stopPropagation();
      }
    }}>
      <summary aria-label="关于生活相册"><span aria-hidden="true">+</span></summary>
      <p>在王者峡谷打几局，在家陪猫。天气好的时候，我喜欢出门散步。</p>
    </details>
  </section>;
}
