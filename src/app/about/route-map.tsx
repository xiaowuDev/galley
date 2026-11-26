"use client";

import { useRef } from "react";
import type { CSSProperties } from "react";

import { families } from "./tech-stack";

// Path samples use the same percentage coordinates as the terrain artwork.
const legs = [
  [[19.6,48.9],[26.8,38.4],[33.2,32.4],[39.5,29.2],[44.9,30.9],[55.1,32],[59.9,26.4],[65.5,19.5]],
  [[65.5,19.5],[67.2,24.6],[68.3,30],[70.2,34.8],[71.5,40.7],[72.4,49],[73.2,58.3],[74,68.1]],
];

export function RouteMap({ active, onSelect }: { active: number | null; onSelect: (value: number) => void }) {
  const signal = useRef<HTMLSpanElement>(null);
  function visit(next: number) {
    if (active === next) return;
    onSelect(next);
    const from = active ?? (next === 1 ? 0 : 1);
    const dot = signal.current;
    if (!dot) return;
    dot.getAnimations().forEach(animation => animation.cancel());
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const path = legs.slice(Math.min(from, next), Math.max(from, next)).flat();
    if (next < from) path.reverse();
    dot.animate(path.map(([x, y]) => ({ left: x + "%", top: y + "%", opacity: 1 })), {
      duration: 600 * Math.abs(next - from), easing: "ease-in-out",
    });
  }
  return <figure className="galley-route-map">
    <div className="galley-route-chart" role="group" aria-label="技术地图，选择领域查看框架">
      <span className="galley-route-signal" ref={signal} aria-hidden="true" />
      {families.map((station, index) => <button type="button" key={station.name}
        style={{ "--x": station.position[0] + "%", "--y": station.position[1] + "%" } as CSSProperties}
        aria-pressed={active === index} onClick={() => visit(index)}>
        <i aria-hidden="true" /><span>{station.name}</span>
      </button>)}
    </div>
    <figcaption><span className="galley-route-index">技术图谱</span>
      <span aria-live="polite">{active === null ? "点选地图上的技术领域" : families[active].label}</span></figcaption>
  </figure>;
}
