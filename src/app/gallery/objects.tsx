"use client";

import { ViewTransition, useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight, BookOpen, Search } from "lucide-react";
import { TechnologyNames } from "./vault-scrub";

function DeskObject({ className, href, label, children }: { className: string; href?: string; label?: string; children: ReactNode }) {
  const node = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; dx: number; dy: number } | null>(null);
  const moved = useRef(false);
  const [offset, setOffset] = useState([0, 0]);
  return <div className={"galley-desk-object " + className} ref={node} style={{ translate: offset[0] + "px " + offset[1] + "px" }}
    onPointerDown={e => {
      if (e.button !== 0) return;
      moved.current = false;
      if (e.pointerType === "touch" && e.currentTarget.closest(".galley-gallery[data-enhanced]")) return;
      (e.target as Element).setPointerCapture(e.pointerId);
      drag.current = { x: e.clientX, y: e.clientY, dx: offset[0], dy: offset[1] };
    }} onPointerMove={e => {
      const g = drag.current, box = node.current;
      if (!g || !box || !box.parentElement) return;
      const dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (Math.hypot(dx,dy) < 6 && !moved.current) return;
      moved.current = true;
      setOffset([
        Math.max(-box.offsetLeft, Math.min(box.parentElement.clientWidth - box.offsetLeft - box.offsetWidth, g.dx + dx)),
        Math.max(-box.offsetTop, Math.min(box.parentElement.clientHeight - box.offsetTop - box.offsetHeight, g.dy + dy)),
      ]);
    }} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
    onClickCapture={e => { if (moved.current) { e.preventDefault(); moved.current = false; } }}>
    {href ? <Link href={href} aria-label={label} draggable={false}>{children}</Link> : children}
  </div>;
}

export function Desk({ name, firstPost }: { name: string; firstPost?: { id: string; title: string; slug: string } }) {
  const [showStack, setShowStack] = useState(false);
  const stackId = useId();
  return <>
    <DeskObject className="galley-desk-ticket">
      <button type="button" aria-label="FULL STACK 技术名称" aria-expanded={showStack} aria-controls={stackId}
        onClick={event => { if (!event.defaultPrevented) setShowStack(open => !open); }}>
        <b>FULL STACK</b><small>Java / Python / Rust</small>
      </button>
    </DeskObject>
    <DeskObject href="#intro" label="查看自我介绍" className="galley-desk-tag"><small>自我介绍</small><b>{name}</b></DeskObject>
    <DeskObject href="/notes" label="查看全部文章" className="galley-desk-card"><span>文章索引</span><i aria-hidden="true" /></DeskObject>
    <DeskObject href={firstPost ? "/posts/" + firstPost.slug : "/notes"} label={firstPost?.title ?? "打开手记"} className="galley-desk-book"><BookOpen aria-hidden="true"/>
      {firstPost ? <ViewTransition name={`post-title-${firstPost.id}`} share="morph-title" default="none"><span>{firstPost.title}</span></ViewTransition> : <span>写作手记</span>}</DeskObject>
    <DeskObject href="/search" label="搜索本站" className="galley-desk-loupe"><Search aria-hidden="true" /></DeskObject>
    <DeskObject href="/notes" label="按分类浏览文章" className="galley-desk-print"><i /><small>文章 <ArrowUpRight size={11}/></small></DeskObject>
    <TechnologyNames id={stackId} hidden={!showStack} className="galley-desk-technologies" />
  </>;
}

export function ClockScene() {
  const [clockState, setClockState] = useState({ time: "", phase: "day" });
  useEffect(() => {
    const clock = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Shanghai", hourCycle: "h23" });
    const requested = new URLSearchParams(window.location.search).get("scene");
    const override = requested && ["day", "golden", "night"].includes(requested) ? requested : null;
    let timer = 0;
    function refresh() {
      const now = new Date();
      const time = clock.format(now);
      const [hour, minute] = time.split(":").map(Number);
      const minutes = hour * 60 + minute;
      const phase = minutes < 360 || minutes >= 1140 ? "night" : minutes < 450 || minutes >= 1050 ? "golden" : "day";
      setClockState({ time, phase: override ?? phase });
      timer = window.setTimeout(refresh, 60000 - now.getSeconds() * 1000 - now.getMilliseconds());
    }
    function visibility() {
      window.clearTimeout(timer);
      if (!document.hidden) refresh();
    }
    visibility();
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);
  return <div className="galley-clock-scene" data-scene={clockState.phase} onPointerMove={e => {
    if (e.pointerType === "touch" || !matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)").matches) return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--light-x", Math.max(-r.width * .4, Math.min(r.width * .4, e.clientX - r.left - r.width / 2)) + "px");
    e.currentTarget.style.setProperty("--light-y", Math.max(-r.height * .35, Math.min(r.height * .35, e.clientY - r.top - r.height / 2)) + "px");
  }} onPointerLeave={e => { e.currentTarget.style.removeProperty("--light-x"); e.currentTarget.style.removeProperty("--light-y"); }}>
    <span className="galley-scene-golden" aria-hidden="true" />
    <span className="galley-scene-night" aria-hidden="true" />
    <i aria-hidden="true"/><p>北京时间 <time>{clockState.time}</time></p>
  </div>;
}
