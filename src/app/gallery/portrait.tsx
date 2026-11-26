"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

type Pose = { x: number; y: number; scale: number };
const origin: Pose = { x: 0, y: 0, scale: 1 };
const limit = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export function Portrait({ name }: { name: string }) {
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; start: Pose; resize: boolean; id: number } | null>(null);
  const [pose, setPose] = useState(origin);
  function fit(candidate: Pose): Pose {
    const box = frame.current;
    const parent = box?.parentElement;
    if (!box || !parent) return candidate;
    const scale = limit(candidate.scale, .58, 1.65);
    return {
      scale,
      x: limit(candidate.x, -box.offsetLeft, parent.clientWidth - box.offsetLeft - box.offsetWidth * scale),
      y: limit(candidate.y, -box.offsetTop, parent.clientHeight - box.offsetTop - box.offsetHeight * scale),
    };
  }
  function start(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    const resize = (event.target as HTMLElement).hasAttribute("data-resize");
    if (!resize && event.pointerType === "touch" && event.currentTarget.closest(".galley-gallery[data-enhanced]")) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, start: pose, resize, id: event.pointerId };
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const gesture = drag.current;
    if (!gesture || gesture.id !== event.pointerId || !frame.current) return;
    const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
    setPose(fit(gesture.resize ? { ...gesture.start, scale: gesture.start.scale + (dx + dy) / (2 * frame.current.offsetWidth) }
      : { ...gesture.start, x: gesture.start.x + dx, y: gesture.start.y + dy }));
  }
  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    const vectors: Record<string, [number, number]> = { ArrowLeft: [-8,0], ArrowRight: [8,0], ArrowUp: [0,-8], ArrowDown: [0,8] };
    const vector = vectors[event.key];
    if (vector) setPose(fit({ ...pose, x: pose.x + vector[0], y: pose.y + vector[1] }));
    else if (event.key === "+" || event.key === "=" || event.key === "-") setPose(fit({ ...pose, scale: pose.scale + (event.key === "-" ? -.1 : .1) }));
    else if (event.key === "0" || event.key === "Home") setPose(origin);
    else return;
    event.preventDefault(); event.stopPropagation();
  }
  return <div ref={frame} className="galley-deck-portrait" role="group" tabIndex={0}
    aria-label={name + " 的头像，可拖动，方向键移动，加减键缩放，双击或按 0 复位"}
    onPointerDown={start} onPointerMove={move} onLostPointerCapture={() => { drag.current = null; }}
    onDoubleClick={() => setPose(origin)} onKeyDown={keyboard}
    style={{ transform: `translate(${pose.x}px,${pose.y}px) scale(${pose.scale})` }}>
    {/* The palette image is already at its final resolution, including before hydration. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src="/art/deck/portrait-pixel.png" width={48} height={48} alt="" draggable={false} fetchPriority="high" />
    <i data-resize="" aria-hidden="true" /><span aria-hidden="true">{Math.round(pose.scale * 100)}%</span>
  </div>;
}
