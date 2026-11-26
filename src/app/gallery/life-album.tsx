"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { ZoomImage } from "../../render/client/image";

const albums = [
  {
    title: "我的猫",
    className: "galley-album-cats",
    photos: [
      { file: "cat-portrait", x: 145, y: 47, z: 85, w: 190, h: 62, speed: 0.016, caption: "看镜头", alt: "我的猫坐在浅色靠垫旁，歪着头看镜头" },
      { file: "cat-sofa", x: 480, y: 26, z: -220, w: 245, h: 43, speed: 0.008, caption: "沙发上的一只爪", alt: "猫趴在灰色沙发靠背上，一只前爪垂下来" },
      { file: "cat-asleep", x: 635, y: 70, z: -55, w: 235, h: 44, speed: 0.012, caption: "睡成一团", alt: "猫蜷在被子上睡着了，蓬松的尾巴环在身前" },
    ],
  },
  {
    title: "王者荣耀",
    className: "galley-album-games",
    photos: [
      { file: "game-profile", x: 845, y: 35, z: 45, w: 270, h: 42, speed: 0.016, caption: "我的游戏主页", alt: "我的王者荣耀个人主页，截图里记录着 2925 场对战" },
      { file: "game-ying", x: 330, y: 78, z: -110, w: 265, h: 38, speed: 0.008, caption: "影的战绩", alt: "英雄影的个人荣誉页，截图里是 133 场对战和 63.2% 胜率" },
    ],
  },
];

const photos = albums.flatMap(album => album.photos);

export function LifeAlbum() {
  const field = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = field.current;
    if (!node) return;
    const items = Array.from(node.querySelectorAll<HTMLElement>(".galley-album-item"));
    const x = photos.map(photo => photo.x);
    const motion = matchMedia("(orientation: landscape) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
    const gallery = node.closest<HTMLElement>(".galley-gallery")!;
    let frame = 0, previous = 0, visible = false;

    let fieldWidth = 0, focusedIndex = -1;
    function position(index: number) {
      if (!fieldWidth) return;
      const z = photos[index].z;
      const projectedX = (x[index] - 500) * fieldWidth / 1000 * (760 - z) / 760;
      items[index].style.transform = `translate3d(${projectedX.toFixed(3)}px,0,${z}px) translate(-50%,-50%)`;
    }
    function drift(now: number) {
      const dt = previous ? Math.min(now - previous, 64) : 0;
      previous = now;
      photos.forEach((photo, index) => {
        if (index === focusedIndex) return;
        x[index] -= photo.speed * dt;
        // Both ends of the orbit are outside the camera, including pointer travel.
        const margin = 180 + photo.w / 2;
        if (x[index] < -margin) x[index] += Math.max(1560, 1000 + 2 * margin);
        position(index);
      });
      frame = requestAnimationFrame(drift);
    }
    function update() {
      cancelAnimationFrame(frame);
      previous = 0;
      node!.toggleAttribute("data-field", motion.matches);
      if (!motion.matches) items.forEach(item => item.style.removeProperty("transform"));
      if (visible && motion.matches && !document.hidden && !gallery.hasAttribute("data-folding")) {
        frame = requestAnimationFrame(drift);
      }
    }
    function focus(event: FocusEvent) {
      const item = (event.target as HTMLElement).closest<HTMLElement>(".galley-album-item");
      const index = item ? items.indexOf(item) : -1;
      if (index >= 0 && (event.target as HTMLElement).matches(":focus-visible") && motion.matches) {
        focusedIndex = index;
        x[index] = Math.max(180, Math.min(820, x[index]));
        position(index);
      }
      update();
    }
    function releaseFocus() { focusedIndex = -1; }
    const resize = new ResizeObserver(([entry]) => {
      fieldWidth = entry.contentRect.width;
    });
    resize.observe(node);
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio >= .05;
      if (!visible) releaseFocus();
      update();
    }, { threshold: [0, .05] });
    const fold = new MutationObserver(update);
    fold.observe(gallery, { attributes: true, attributeFilter: ["data-folding"] });
    observer.observe(node);
    motion.addEventListener("change", update);
    document.addEventListener("visibilitychange", update);
    node.addEventListener("focusin", focus);
    node.addEventListener("focusout", releaseFocus);
    update();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      resize.disconnect();
      fold.disconnect();
      motion.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", update);
      node.removeEventListener("focusin", focus);
      node.removeEventListener("focusout", releaseFocus);
    };
  }, []);
  return <section id="life-album" className="galley-deck-frame galley-album-sheet" aria-labelledby="life-album-title">
    <header className="galley-album-header">
      <h2 id="life-album-title">生活相册</h2>
      <p>我喜欢玩《王者荣耀》，也喜欢在家陪猫。有空就出门散步。</p>
    </header>
    <div ref={field} className="galley-album-groups galley-album-field">
      {albums.map(album => <section key={album.title} className={album.className}>
        <h3>{album.title}</h3>
        <div className="galley-album-photos">
          {album.photos.map(photo => <div key={photo.file} className="galley-album-item" style={{
            "--photo-x": photo.x, "--photo-y": photo.y + "%", "--photo-z": photo.z + "px",
            "--photo-w": photo.w / 10 + "%", "--photo-h": photo.h + "%",
            "--photo-projection": (760 - photo.z) / 760,
            "--photo-fog": .55 - .5 * (photo.z + 230) / 385,
            "--photo-parallax": photo.z < -100 ? "-120px" : photo.z < 0 ? "-40px" : "120px",
          } as CSSProperties}>
            <ZoomImage src={`/art/deck/life/${photo.file}.webp`} alt={photo.alt} caption={photo.caption} />
            <span className="galley-album-fog" aria-hidden="true" />
          </div>)}
        </div>
      </section>)}
    </div>
  </section>;
}
