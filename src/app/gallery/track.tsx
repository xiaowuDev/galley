"use client";

import { atlasFlow } from "./atlas-flow";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ReelInput } from "./reel-input";
import { mountGalleryCursor } from "./cursor";
import Link from "next/link";
import { BambooAtlas, routePoint, stations } from "./bamboo-atlas";
import { FieldWeather } from "./field-weather";

export function GalleryTrack({ children }: { children: ReactNode }) {
  const shell = useRef<HTMLElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  const active = useRef(0);
  const world = useRef<HTMLDivElement>(null);
  const paused = useRef(false);
  const [pauseLabel, setPauseLabel] = useState(false);
  const repaint = useRef<() => void>(() => {});
  const navigate = useRef<(index: number, smooth: boolean) => void>(() => {});
  function go(index: number, smooth = true) {
    navigate.current(index, smooth);
    if (menu.current) menu.current.open = false;
  }
  const layout = useRef({ step: 0, top: 0 });
  useEffect(() => {
    const el = shell.current, belt = rail.current;
    if (!el || !belt) return;
    const cards = Array.from(belt.children) as HTMLElement[];
    const meter = el.querySelector<HTMLElement>(".galley-deck-meter");
    const stage = el.querySelector<HTMLElement>(".galley-deck-stage")!;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const last = cards.length - 1;
    let tick = 0;
    const atlas = world.current!;
    const needle = atlas.querySelector<HTMLElement>(".galley-atlas-compass i")!;
    const markers = atlas.querySelectorAll(".galley-atlas-station");
    const soil = atlas.querySelectorAll<SVGSVGElement>(".galley-atlas-line");
    let mapWidth = 0, mapHeight = 0, closeScale = 1, routeX = 0, routeY = 0, tail = 0;
    let format: "wide" | "narrow" = "wide";
    const viewport = belt.parentElement!;
    const input = new ReelInput();
    const unfoldDuration = 460;
    let pinned = false, returning = false, inView = true;
    let unfoldStart: number | null = null;
    let flow: ReturnType<typeof atlasFlow> = null;
    let draining = false, flowRevision = 0;
    let angle = 0, rate = 1, lastPaint = 0;
    let lastFold = -1, currentPosition = 0, foldProgress = 0, lastPosition = NaN;
    let lastGrown = -1;
    let lastScrollY = window.scrollY, lastScrollTime = performance.now(), velocity = 0;
    let snapTimer = 0, wheelTime = -Infinity, wheelOrigin = 0, clickGuardUntil = 0;
    let drag: { id: number; x: number; y: number; startY: number; index: number; fromMap: boolean; pivot: number; axis: "x" | "y" | null; last: number; time: number; speed: number } | null = null;
    let snap: { target: number; delta: number; start: number; duration: number; slope: number } | null = null;
    const offsets = cards.map(() => NaN);
    const cursor = mountGalleryCursor(el, queue);
    const anchorFor = (index: number) => layout.current.top + Math.min(index, last) * layout.current.step + (index > last ? tail : 0);
    function cancelSnap() { window.clearTimeout(snapTimer); snap = null; }
    function resetReelState() {
      pinned = false; unfoldStart = null; angle = lastPaint = 0; rate = 1;
      input.reset();
      flowRevision++; flow = null; draining = false;
      el!.removeAttribute("data-draining");
      el!.removeAttribute("data-map-return");
      needle.style.removeProperty("transform");
      el!.removeAttribute("data-spinning");
      if (paused.current) { paused.current = false; setPauseLabel(false); }
    }
    function align(index: number, smooth: boolean, speed = 0, duration = 280) {
      cancelSnap();
      const target = anchorFor(Math.max(0, Math.min(last + 1, index)));
      if (!smooth || reduced.matches || Math.abs(target - scrollY) < 2) {
        window.scrollTo({ top: target, behavior: "instant" });
      } else {
        const delta = target - scrollY;
        snap = { target, delta, duration, start: performance.now(), slope: Math.max(0, Math.min(2, speed * duration / delta)) };
      }
      queue();
    }
    navigate.current = (index, smooth) => {
      if (pinned && index > last) { refill(); return; }
      const folded = foldProgress > 0;
      resetReelState(); returning = false;
      align(index, smooth && !folded);
    };
    function pin() {
      cancelSnap(); pinned = true; lastPaint = 0;
      el!.setAttribute("data-spinning", "");
    }
    function unfold() {
      resetReelState();
      el!.setAttribute("data-map-return", "");
      returning = true;
      unfoldStart = performance.now();
      queue();
    }
    function drain() {
      if (draining) return;
      if (reduced.matches) { unfold(); return; }
      flow ??= atlasFlow(atlas);
      if (!flow) { unfold(); return; }
      const revision = ++flowRevision;
      draining = true; el!.setAttribute("data-draining", "");
      rate = 0;
      flow.rewind(() => { if (revision === flowRevision && draining) unfold(); });
      queue();
    }
    function refill() {
      if (!draining) return;
      flowRevision++; draining = false;
      el!.removeAttribute("data-draining");
      input.reset(); rate = 1;
      flow?.forward(); queue();
    }
    function reelInput(delta: number) {
      if (!pinned) return unfoldStart !== null;
      if (delta === 0) return true;
      if (draining) { if (delta > 0) refill(); return true; }
      const brake = input.brake(delta, performance.now());
      if (brake >= 1) drain();
      else rate = delta < 0 ? Math.max(.12, .5 - brake / 2) : 1;
      return true;
    }
    function queue() { if (!tick && !document.hidden && inView) tick = requestAnimationFrame(paint); }
    repaint.current = queue;
    function paint(now: number) {
      tick = 0;
      const { step, top } = layout.current;
      if (!step || !tail) return;
      const railLength = step * last;
      if (cursor.paint(now)) queue();
      if (snap) {
        const t = Math.min(1, Math.max(0, now - snap.start) / snap.duration);
        const rest = (1 - t) ** 2 * (1 + (2 - snap.slope) * t);
        window.scrollTo({ top: snap.target - snap.delta * rest, behavior: "instant" });
        if (t === 1) snap = null; else queue();
      }
      let travel = Math.max(0, window.scrollY - top);
      if (unfoldStart !== null) {
        const elapsed = reduced.matches ? 1 : Math.min(1, Math.max(0, now - unfoldStart) / unfoldDuration);
        travel = railLength + tail * (1 - elapsed) ** 2;
        window.scrollTo({ top: top + travel, behavior: "instant" });
        if (elapsed === 1) resetReelState();
        else queue();
      }
      const position = Math.min(last, travel / step);
      const full = travel >= railLength + tail - 2;
      if (pinned && !full) resetReelState(); // Scrollbar, browser history or an explicit jump.
      if (full && !pinned && unfoldStart === null) pin();
      // scrollTo rounds to the device pixel grid at non-integer browser zoom.
      const distancePastContact = travel - railLength;
      const progress = full ? 1 : distancePastContact <= 1 ? 0 : distancePastContact / tail;
      currentPosition = position;
      foldProgress = progress;
      const fold = reduced.matches ? Number(full) : progress * progress * (3 - 2 * progress);
      if (pinned && !reduced.matches) {
        const dt = lastPaint ? Math.min(64, Math.max(0, now - lastPaint)) : 0;
        lastPaint = now;
        if (!paused.current && rate > 0) {
          angle = (angle + dt * rate * Math.PI / 90000) % (2 * Math.PI);
          queue();
        }
        needle.style.transform = `rotate(${angle}rad)`;
      }
      if (lastPosition === position && lastFold === fold && unfoldStart === null) return;
      if (lastPosition !== position) {
        const progress = String(position / last);
        soil.forEach(layer => layer.style.setProperty("--root-progress", progress));
      }
      lastPosition = position;
      lastFold = fold;
      const [x, y] = routePoint(position, format);
      const zoom = reduced.matches ? 1 : closeScale ** (1 - fold);
      const cameraX = routeX * (1 - fold) - (x / 100 * (1 - fold) + .5 * fold) * mapWidth * zoom;
      const cameraY = routeY * (1 - fold) - (y / 100 * (1 - fold) + .5 * fold) * mapHeight * zoom;
      atlas.style.transform = full ? "translate3d(-50%,-50%,0)" : `translate3d(${cameraX}px,${cameraY}px,0) scale(${zoom})`;
      const stationIndex = Math.round(position);
      if (active.current !== stationIndex || !markers[stationIndex].hasAttribute("data-current")) {
        cards[active.current].removeAttribute("data-current");
        cards[stationIndex].setAttribute("data-current", "");
        markers[active.current].removeAttribute("data-current");
        markers[stationIndex].setAttribute("data-current", "");
      }
      const grown = Math.min(last, Math.floor(position + .06));
      if (lastGrown !== grown) {
        markers.forEach((marker, i) => marker.toggleAttribute("data-grown", i <= grown));
        lastGrown = grown;
      }
      if (fold === 0) {
        viewport.style.removeProperty("transform");
        viewport.style.removeProperty("opacity");
      } else {
        const destination = stations[last][format];
        const dx = (destination[0] / 100 - .5) * mapWidth * fold;
        const dy = (destination[1] / 100 - .5) * mapHeight * fold;
        viewport.style.transform = `translate3d(${dx}px,${dy}px,0) scale(${1 - .92 * fold})`;
        viewport.style.opacity = String(Math.max(0, 1 - fold * 1.45));
      }
      const shift = -position * step;
      belt!.style.transform = `translate3d(${shift}px,0,0)`;
      active.current = Math.round(position);
      cards.forEach((card, index) => {
        card.toggleAttribute("data-distant", Math.abs(index - position) > 1.8);
        if (card.inert !== (fold > .12)) card.inert = fold > .12;
        const offset = Math.max(-1, Math.min(1, position - index));
        if (offset === offsets[index]) return;
        offsets[index] = offset;
        card.style.setProperty("--shift", String(offset));
        card.style.setProperty("--shift-y", String(offset * .45));
        card.style.setProperty("--away", String(Math.abs(offset)));
        card.style.setProperty("--yaw", offset * 2.2 + "deg");
      });
      el!.toggleAttribute("data-folding", fold > 0);
      el!.toggleAttribute("data-map", full);
      el!.toggleAttribute("data-map-labels", fold > .58);
      if (atlas.inert === full) atlas.inert = !full;
      meter?.style.setProperty("--progress", String((position + 1) / cards.length));
    }
    function measure() {
      const first = cards[0], second = cards[1];
      const step = second.offsetLeft - first.offsetLeft;
      const top = el!.getBoundingClientRect().top + scrollY;
      mapWidth = atlas.offsetWidth;
      mapHeight = atlas.offsetHeight;
      format = matchMedia("(max-aspect-ratio: 1/1)").matches ? "narrow" : "wide";
      closeScale = format === "narrow" ? 2.6 : 2.95;
      routeX = stage.clientWidth * (format === "wide" ? .30 : .32);
      routeY = stage.clientHeight * (format === "wide" ? .34 : .36);
      offsets.fill(NaN);
      lastPosition = NaN;
      tail = Math.max(stage.clientHeight * .86, step * .65);
      const previous = layout.current;
      layout.current = { step, top };
      const end = step * last + tail;
      el!.style.setProperty("--travel", end + "px");
      cancelSnap();
      if (pinned) window.scrollTo({ top: top + end, behavior: "instant" });
      else if (previous.step && step !== previous.step) {
        window.scrollTo({ top: top + currentPosition * step + foldProgress * tail, behavior: "instant" });
      }
      queue();
    }
    function followHash() {
      const index = cards.findIndex(card => card.id && "#" + card.id === location.hash);
      if (index >= 0) go(index, false);
    }
    function followFrameLink(event: MouseEvent) {
      const link = (event.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
      if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.defaultPrevented) return;
      const index = cards.findIndex(card => card.id && "#" + card.id === link.hash);
      if (index < 0) return;
      event.preventDefault();
      if (location.hash !== link.hash) history.replaceState(history.state, "", link.hash);
      go(index);
    }
    function wheel(event: WheelEvent) {
      if (event.ctrlKey) return;
      const sideways = Math.abs(event.deltaX) > 1.45 * Math.abs(event.deltaY);
      const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1;
      const delta = (sideways ? event.deltaX : event.deltaY) * units;
      const now = performance.now();
      if (reelInput(delta)) { event.preventDefault(); return; }
      cancelSnap();
      if (delta > 0) returning = false;
      if (now - wheelTime > 180) {
        wheelOrigin = scrollY;
        wheelTime = now;
      }
      const budget = layout.current.step * 2;
      const target = Math.max(wheelOrigin - budget, Math.min(wheelOrigin + budget, scrollY + delta));
      if (sideways || Math.abs(target - scrollY - delta) > 1) {
        event.preventDefault(); window.scrollTo({ top: target, behavior: "instant" });
      }
    }
    function onScroll() {
      const now = performance.now(), y = window.scrollY;
      if (!snap && !pinned && !drag && unfoldStart === null && !returning && y >= anchorFor(0)) {
        velocity = Math.max(-3, Math.min(3, (y - lastScrollY) / Math.max(1, now - lastScrollTime)));
        window.clearTimeout(snapTimer);
        const beyondLast = y > anchorFor(last) + 1;
        snapTimer = window.setTimeout(() => {
          if (pinned || drag || unfoldStart !== null) return;
          if (beyondLast) { align(velocity < 0 ? last : last + 1, true, velocity, 360); return; }
          const index = Math.round((scrollY - layout.current.top) / layout.current.step);
          if (Math.abs(scrollY - anchorFor(index)) >= 2) align(index, true, velocity, 78);
        }, beyondLast ? 110 : 48);
      }
      lastScrollY = y; lastScrollTime = now; queue();
    }
    function pointerDown(event: PointerEvent) {
      if (!event.isPrimary) { cancelDrag(); return; }
      clickGuardUntil = 0;
      const target = event.target as Element;
      if (event.button !== 0 || target.closest(".galley-atlas-jump,.galley-deck-nav,input,textarea,select,[contenteditable=true],[data-resize]")) return;
      if (event.pointerType !== "touch" && target.closest(".galley-deck-portrait,.galley-desk-object")) return;
      cancelSnap();
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, startY: scrollY,
        index: active.current, fromMap: pinned, pivot: 0, axis: null, last: 0, speed: 0, time: performance.now() };
    }
    function dragMap(gesture: NonNullable<typeof drag>, travel: number) {
      if (!pinned) return;
      // Measure from the last turning point so the same finger can reverse the flow twice.
      gesture.pivot = draining ? Math.min(travel, gesture.pivot) : Math.max(travel, gesture.pivot);
      if (Math.abs(travel - gesture.pivot) < 32) return;
      gesture.pivot = travel;
      if (draining) refill(); else drain();
    }
    function pointerMove(event: PointerEvent) {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (!drag.axis) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 9) return;
        drag.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
        if (drag.axis === "y" && event.pointerType === "mouse") { cancelDrag(); return; }
        el!.setPointerCapture(event.pointerId);
        el!.setAttribute("data-dragging", "");
      }
      const travel = drag.axis === "x" ? -dx : -dy;
      const delta = travel - drag.last, now = performance.now();
      drag.speed = Math.max(-3, Math.min(3, delta / Math.max(1, now - drag.time)));
      drag.time = now; drag.last = travel;
      if (drag.axis === "x" && drag.fromMap) { dragMap(drag, travel); return; }
      if (!delta || (drag.axis === "x" ? pinned || unfoldStart !== null : reelInput(delta))) return;
      if (delta > 0) returning = false;
      const lower = anchorFor(Math.max(0, drag.index - 1));
      const upper = anchorFor(Math.min(last + 1, drag.index + 1));
      window.scrollTo({ top: Math.max(lower, Math.min(upper, drag.startY + travel)), behavior: "instant" });
    }
    function cancelDrag() {
      const id = drag?.id;
      drag = null;
      if (id !== undefined && el!.hasPointerCapture(id)) el!.releasePointerCapture(id);
      el!.removeAttribute("data-dragging");
    }
    function pointerUp(event: PointerEvent) {
      if (!drag || event.pointerId !== drag.id) return;
      const gesture = drag;
      cancelDrag();
      if (!gesture.axis) return;
      clickGuardUntil = performance.now() + 400;
      const dx = event.clientX - gesture.x;
      if (gesture.axis === "x") {
        if (gesture.fromMap) {
          dragMap(gesture, -dx);
        } else if (!pinned && unfoldStart === null) {
          returning = false;
          const direction = Math.abs(dx) >= 32 ? -Math.sign(dx) : 0;
          align(gesture.index + direction, true, gesture.speed, gesture.index === last && direction > 0 ? 520 : 130);
        }
        return;
      }
      if (returning || pinned || unfoldStart !== null) return;
      if (scrollY <= anchorFor(last) + 1) {
        const projected = (scrollY - layout.current.top + 180 * gesture.speed) / layout.current.step;
        align(Math.max(gesture.index - 1, Math.min(gesture.index + 1, Math.round(projected))), true, gesture.speed, 130);
      } else align(gesture.last > 0 ? last + 1 : last, true, gesture.speed, 360);
    }
    function ownDrag(event: TouchEvent) {
      // Nested scroll containers can otherwise cancel the pointer stream on iOS and Chrome.
      if (!drag || event.touches.length !== 1 || !event.cancelable) return;
      const touch = event.touches[0];
      if (drag.axis || Math.max(Math.abs(touch.clientX - drag.x), Math.abs(touch.clientY - drag.y)) >= 9) event.preventDefault();
    }
    function guardClick(event: MouseEvent) {
      if (event.detail && performance.now() < clickGuardUntil) {
        event.preventDefault(); event.stopImmediatePropagation(); clickGuardUntil = 0;
      }
    }
    function changeMotion() {
      if (reduced.matches) { angle = 0; needle.style.removeProperty("transform"); if (draining) unfold(); }
      lastPosition = NaN;
      lastPaint = 0; queue();
    }
    function visibility() {
      el!.toggleAttribute("data-motion-hidden", document.hidden || !inView);
      lastPaint = 0;
      if (document.hidden || !inView) { flow?.suspend(); cancelAnimationFrame(tick); tick = 0; }
      else { flow?.resume(); queue(); }
    }
    function keys(event: globalThis.KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
          (event.target as Element)?.closest("input,textarea,select,[contenteditable=true],[role=slider]")) return;
      if (event.key === "Escape" && menu.current?.open) {
        menu.current.open = false; menu.current.querySelector("summary")?.focus(); return;
      }
      if (pinned && (event.key === "ArrowLeft" || event.key === "ArrowUp" || event.key === "PageUp")) { event.preventDefault(); drain(); return; }
      if (pinned && (event.key === "ArrowRight" || event.key === "ArrowDown" || event.key === "PageDown")) { event.preventDefault(); refill(); return; }
      const base = snap ? Math.round((snap.target-layout.current.top)/layout.current.step) : active.current;
      const targets: Record<string, number> = { ArrowLeft:base-1, ArrowRight:base+1, Home:0, End:last+1 };
      if (event.key in targets && inView) { event.preventDefault(); go(targets[event.key]); }
    }
    function outside(event: PointerEvent) {
      if (menu.current?.open && !menu.current.contains(event.target as Node)) menu.current.open = false;
    }
    const intersection = new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; visibility(); });
    intersection.observe(stage);
    el.dataset.enhanced = "";
    measure();
    followHash();
    const initialHashFrame = requestAnimationFrame(followHash);
    const observer = new ResizeObserver(measure);
    observer.observe(cards[0]); observer.observe(stage); observer.observe(atlas);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", measure);
    window.addEventListener("hashchange", followHash);
    el.addEventListener("click", followFrameLink);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("pointerdown", pointerDown);
    window.addEventListener("pointermove", pointerMove, { passive: true });
    window.addEventListener("pointerup", pointerUp);
    window.addEventListener("pointercancel", cancelDrag);
    window.addEventListener("blur", cancelDrag);
    el.addEventListener("touchmove", ownDrag, { passive: false });
    el.addEventListener("click", guardClick, true);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("keydown", keys);
    reduced.addEventListener("change", changeMotion);
    document.addEventListener("pointerdown", outside);
    return () => {
      cursor.destroy(); cancelSnap(); intersection.disconnect();
      observer.disconnect(); cancelAnimationFrame(tick); cancelAnimationFrame(initialHashFrame);
      resetReelState();
      navigate.current = repaint.current = () => {};
      reduced.removeEventListener("change", changeMotion);
      cancelDrag();
      el.removeAttribute("data-enhanced");
      el.removeEventListener("pointerdown", pointerDown);
      window.removeEventListener("pointermove", pointerMove);
      window.removeEventListener("pointerup", pointerUp);
      window.removeEventListener("pointercancel", cancelDrag);
      window.removeEventListener("blur", cancelDrag);
      el.removeEventListener("touchmove", ownDrag);
      el.removeEventListener("click", guardClick, true);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("keydown", keys);
      window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", measure); window.removeEventListener("hashchange", followHash);
      el.removeEventListener("click", followFrameLink);
      el.removeEventListener("wheel", wheel); document.removeEventListener("pointerdown", outside);
    };
  }, []);
  return <section className="galley-gallery" ref={shell} aria-label="个人博客画廊"
    onDragStart={event => { if (event.target instanceof Element && event.target.closest("a,img")) event.preventDefault(); }}>
    <div className="galley-deck-stage">
      <BambooAtlas world={world} onStation={i => go(i, false)} />
      <FieldWeather />
      <button className="galley-atlas-jump" type="button" onClick={() => go(stations.length)}>查看全图 ↗</button>
      <div className="galley-deck-nav"><details ref={menu}>
        <summary aria-label="栏目导航" title="生长路线导航"><i /></summary>
        <nav aria-label="画廊章节">{stations.map(({ name }, i) => <button key={name} type="button" onClick={() => go(i)}>{name}</button>)}
          <button type="button" className="galley-reel-pause" aria-pressed={pauseLabel} onClick={() => {
            paused.current = !paused.current; setPauseLabel(paused.current); repaint.current();
          }}>{pauseLabel ? "启动指南针" : "暂停指南针"}</button>
          <Link href="/notes">全部文章 ↗</Link><Link href="/search">搜索 ↗</Link>
        </nav>
      </details></div>
      <div className="galley-deck-viewport"><div ref={rail} className="galley-deck-rail"
        onFocusCapture={event => {
          if (!(event.target as HTMLElement).matches(":focus-visible")) return;
          const card = (event.target as HTMLElement).closest(".galley-deck-frame");
          const index = Array.from(rail.current?.children ?? []).findIndex(item => item === card);
          if (index >= 0 && index !== active.current) go(index, false);
        }}>
        {children}
      </div></div>
      <div className="galley-deck-meter" aria-hidden="true"><i /></div>
    </div>
  </section>;
}
