"use client";

import { useEffect, useRef, type ComponentProps } from "react";
import { families } from "../about/tech-stack";
import "./vault.css";

export function TechnologyNames(props: ComponentProps<"ul">) {
  return <ul {...props} aria-label="技术名称">
    {families.map(family => <li key={family.name}>{family.label}</li>)}
  </ul>;
}

export function VaultScrub() {
  const trigger = useRef<HTMLElement>(null);
  const disclosure = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const host = trigger.current!, details = disclosure.current!;
    const eligible = matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
    const canPlay = () => eligible.matches && navigator.maxTouchPoints === 0 && !details.open;
    let pair: HTMLVideoElement[] = [];
    let request = 0, frame = 0, near = false, wanted = false, failed = false;
    let cleanSwitch = () => {};

    function release() {
      request++;
      cleanSwitch();
      cancelAnimationFrame(frame);
      host.removeAttribute("data-video");
      for (const clip of pair) {
        clip.pause();
        clip.removeEventListener("error", fail);
        clip.removeAttribute("src");
        clip.load();
        clip.remove();
      }
      pair = [];
    }
    function fail() {
      failed = true;
      release();
    }
    function play(open: boolean) {
      wanted = open;
      if (!pair.length || !canPlay() || document.hidden) return;
      const current = pair[open ? 0 : 1], other = pair[open ? 1 : 0];
      const id = ++request;
      cleanSwitch();
      cancelAnimationFrame(frame);
      other.pause();
      if (!open && !host.hasAttribute("data-video")) {
        current.pause();
        return;
      }
      let callback = 0;
      function begin() {
        if (id !== request) return;
        const duration = current.duration;
        if (!Number.isFinite(duration)) return;
        const position = host.hasAttribute("data-video") && Number.isFinite(other.duration)
          ? Math.max(0, duration - other.currentTime) : 0;
        current.currentTime = Math.min(position, Math.max(0, duration - 1 / 60));
        current.playbackRate = open ? 2.2 : 2.86;
        const start = performance.now();
        function rate(now: number) {
          if (id !== request || current.ended) return;
          const elapsed = (now - start) / 1000;
          const i = Math.min(1, Math.max(0, (elapsed - .6) / .4));
          current.playbackRate = Math.max(.25, 2.2 * (1 + .6 * Math.exp(-3.5 * elapsed) * Math.sin(11 * elapsed)) * (1 - .62 * i * i * (3 - 2 * i)));
          frame = requestAnimationFrame(rate);
        }
        function show() {
          if (id !== request) return;
          host.dataset.video = open ? "opening" : "closing";
          if (open) frame = requestAnimationFrame(rate);
        }
        if (typeof current.requestVideoFrameCallback === "function") callback = current.requestVideoFrameCallback(show);
        else if (current.seeking) current.addEventListener("seeked", show, { once: true });
        else current.addEventListener("playing", show, { once: true });
        const ended = () => { if (id === request && !open) host.removeAttribute("data-video"); };
        current.addEventListener("ended", ended, { once: true });
        cleanSwitch = () => {
          if (callback) current.cancelVideoFrameCallback(callback);
          current.removeEventListener("seeked", show);
          current.removeEventListener("playing", show);
          current.removeEventListener("ended", ended);
        };
        current.play().catch(() => { if (id === request) fail(); });
      }
      if (current.readyState >= 1) begin();
      else {
        current.addEventListener("loadedmetadata", begin, { once: true });
        cleanSwitch = () => current.removeEventListener("loadedmetadata", begin);
      }
    }
    function configure() {
      if (!canPlay() || document.hidden) { release(); return; }
      if (!near || failed || pair.length) return;
      pair = ["vault.alpha.webm", "vault-rev.alpha.webm"].map((file, index) => {
        const clip = document.createElement("video");
        clip.className = index ? "galley-vault-reverse" : "galley-vault-forward";
        clip.setAttribute("aria-hidden", "true");
        clip.playsInline = clip.muted = true;
        clip.preload = "metadata";
        clip.addEventListener("error", fail, { once: true });
        clip.src = "/art/vault/" + file;
        host.append(clip);
        return clip;
      });
      if (wanted) play(true);
    }
    const enter = () => play(true);
    const leave = () => play(false);
    const observer = new IntersectionObserver(([entry]) => {
      near = entry.isIntersecting;
      if (near) configure();
      else { wanted = false; release(); }
    });
    observer.observe(host);
    details.addEventListener("toggle", configure);
    host.addEventListener("pointerenter", enter);
    host.addEventListener("pointerleave", leave);
    eligible.addEventListener("change", configure);
    document.addEventListener("visibilitychange", configure);
    return () => {
      observer.disconnect();
      details.removeEventListener("toggle", configure);
      host.removeEventListener("pointerenter", enter);
      host.removeEventListener("pointerleave", leave);
      eligible.removeEventListener("change", configure);
      document.removeEventListener("visibilitychange", configure);
      release();
    };
  }, []);
  return <details className="galley-vault" ref={disclosure}>
    <summary className="galley-vault-trigger galley-vault-link" ref={trigger} aria-label="Vault 技术名称">
      <span>Vault</span>
    </summary>
    <TechnologyNames className="galley-vault-names" />
  </details>;
}
