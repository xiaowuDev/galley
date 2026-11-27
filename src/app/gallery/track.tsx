"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ReelInput } from "./reel-input";
import { mountGalleryCursor } from "./cursor";
import Link from "next/link";

import "./ring.css";

// Map an annular sector back into the untransformed card. All panels share this
// outline and keep displaying their real content as the straight edges bend.
function reelOutline(width: number, height: number, radius: number, halfAngle: number, scale: number, fold: number) {
  const bend = Math.max(0, (fold - .72) / .28);
  if (!bend) return "none";
  const points: string[] = [];
  const projection = scale * Math.cos(58 * fold * Math.PI / 180);
  for (const side of [-1, 1]) {
    const edge = radius * (1 - side * .022);
    for (let i = 0; i <= 20; i++) {
      const fraction = side === -1 ? i / 20 : 1 - i / 20;
      const angle = (2 * fraction - 1) * halfAngle;
      const x = .5 + edge * Math.sin(angle) / (scale * width);
      const y = .5 + (radius - edge * Math.cos(angle)) / (projection * height);
      points.push(`${((fraction * (1 - bend) + x * bend) * 100).toFixed(2)}% ${(((side + 1) / 2 * (1 - bend) + y * bend) * 100).toFixed(2)}%`);
    }
  }
  return `polygon(${points.join(",")})`;
}

export function GalleryTrack({ children, name }: { children: ReactNode; name: string }) {
  const [frames, setFrames] = useState<{ id: string; label: string }[]>([]);
  const shell = useRef<HTMLElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  const active = useRef(0);
  const finale = useRef<HTMLDivElement>(null);
  const paused = useRef(false);
  const [pauseLabel, setPauseLabel] = useState(false);
  const repaint = useRef<() => void>(() => {});
  const navigate = useRef<(index: number, smooth: boolean) => void>(() => {});
  function go(index: number, smooth = true) {
    navigate.current(index, smooth);
    if (menu.current) menu.current.open = false;
  }
  const layout = useRef({ horizontal: true, step: 0, top: 0 });
  useEffect(() => {
    const el = shell.current, belt = rail.current;
    if (!el || !belt) return;
    const cards = Array.from(belt.children) as HTMLElement[];
    const meter = el.querySelector<HTMLElement>(".galley-deck-meter");
    const stage = el.querySelector<HTMLElement>(".galley-deck-stage")!;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const last = cards.length - 1;
    let tick = 0;
    let radius = 0, cardWidth = 0, cardHeight = 0, tail = 0;
    const viewport = belt.parentElement!;
    const input = new ReelInput();
    const unfoldDuration = 360;
    let pinned = false, returning = false, inView = true;
    let unfoldStart: number | null = null;
    let releaseAngle = 0, angle = 0, phaseTime = 0, rate = 1, lastPaint = 0;
    let clipDirty = true;
    let lastFold = -1, currentPosition = 0, foldProgress = 0, lastPosition = NaN;
    let lastScrollY = window.scrollY, lastScrollTime = performance.now(), velocity = 0;
    let snapTimer = 0, wheelTime = -Infinity, wheelOrigin = 0, clickGuardUntil = 0;
    let drag: { id: number; x: number; y: number; startY: number; index: number; axis: "x" | "y" | null; last: number; time: number; speed: number } | null = null;
    let snap: { target: number; delta: number; start: number; duration: number; slope: number } | null = null;
    const offsets = cards.map(() => NaN);
    const cursor = mountGalleryCursor(el, queue);
    const anchorFor = (index: number) => layout.current.top + Math.min(index, last) * layout.current.step + (index > last ? tail : 0);
    function cancelSnap() { window.clearTimeout(snapTimer); snap = null; }
    function resetReelState() {
      pinned = false; unfoldStart = null; releaseAngle = angle = phaseTime = lastPaint = 0; rate = 1;
      input.reset();
      viewport.style.removeProperty("transform");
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
      const folded = foldProgress > 0;
      resetReelState(); returning = false;
      align(index, smooth && !folded);
    };
    function pin() {
      cancelSnap(); pinned = true; lastPaint = 0;
      el!.setAttribute("data-spinning", "");
    }
    function unfold() {
      const phase = angle;
      resetReelState();
      returning = true;
      releaseAngle = Math.atan2(Math.sin(phase), Math.cos(phase));
      unfoldStart = performance.now();
      queue();
    }
    function reelInput(delta: number) {
      if (!pinned) return unfoldStart !== null;
      if (delta === 0) return true;
      const brake = input.brake(delta, performance.now());
      if (brake >= 1) unfold();
      else {
        rate = delta < 0 ? Math.max(.12, .5 - brake / 2) : 1;
        if (delta > 0 && !paused.current && !reduced.matches) {
          angle = (angle + Math.min(delta / tail, .18)) % (2 * Math.PI);
          queue();
        }
      }
      return true;
    }
    function queue() { if (!tick && !document.hidden && inView) tick = requestAnimationFrame(paint); }
    repaint.current = queue;
    function paint(now: number) {
      tick = 0;
      const { horizontal, step, top } = layout.current;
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
      const spin = releaseAngle * fold;
      if (pinned && !reduced.matches) {
        const dt = lastPaint ? Math.min(64, Math.max(0, now - lastPaint)) : 0;
        lastPaint = now;
        if (!paused.current) {
          phaseTime += dt * rate;
          angle = (angle + dt * rate * Math.PI / 90000) % (2 * Math.PI);
          queue();
        }
        const scale = 1 + .006 * Math.sin(2 * Math.PI * phaseTime / 6000);
        viewport.style.transform = `rotate(${angle}rad) scale(${scale})`;
      }
      if (lastPosition === position && lastFold === fold && unfoldStart === null) return;
      lastPosition = position;
      const leavingFold = lastFold > 0 && fold === 0;
      const halfAngle = Math.PI / cards.length - .008;
      const chord = 2 * radius * 1.022 * Math.sin(halfAngle);
      const scale = 1 + (chord / cardWidth - 1) * fold;
      if (clipDirty || fold !== lastFold) {
        clipDirty = false;
        el!.style.setProperty("--fold-clip", reelOutline(cardWidth, cardHeight, radius, halfAngle, scale, fold));
        lastFold = fold;
      }
      const shift = -position * step;
      belt!.style.transform = `translate3d(${horizontal ? shift : 0}px,${horizontal ? 0 : shift}px,0)`;
      const index = Math.round(position);
      if (active.current !== index || !cards[index].hasAttribute("data-current")) {
        cards[active.current].removeAttribute("data-current");
        cards[index].setAttribute("data-current", "");
        active.current = index;
      }
      cards.forEach((card, index) => {
        card.toggleAttribute("data-distant", fold === 0 && Math.abs(index - position) > 1.8);
        if (card.inert !== (fold > .12)) card.inert = fold > .12;
        if (fold > 0) {
          // Each panel's center travels from its place on the rail to a tangent on the reel.
          const turn = (index - last) * 2 * Math.PI / cards.length + spin;
          const offset = (index - position) * step;
          const dx = (Math.sin(turn) * radius - (horizontal ? offset : 0)) * fold;
          const dy = (-Math.cos(turn) * radius - (horizontal ? 0 : offset)) * fold;
          card.style.transform = `translate3d(${dx}px,${dy}px,0) rotate(${turn * fold}rad) scale(${scale}) rotateX(${58 * fold}deg)`;
        } else {
          if (leavingFold) card.style.removeProperty("transform");
          const offset = Math.max(-1, Math.min(1, position - index));
          if (offset === offsets[index]) return;
          offsets[index] = offset;
          card.style.setProperty("--shift", String(horizontal ? offset : 0));
          card.style.setProperty("--shift-y", String(horizontal ? offset * .45 : offset));
          card.style.setProperty("--away", String(Math.min(1, Math.abs(index - position))));
          card.style.setProperty("--yaw", offset * 2.2 + "deg");
        }
      });
      el!.toggleAttribute("data-folding", fold > 0);
      el!.toggleAttribute("data-reel", fold >= .94);
      if (finale.current && finale.current.inert !== (fold < .94)) finale.current.inert = fold < .94;
      meter?.style.setProperty("--progress", String((position + 1) / cards.length));
    }
    function measure() {
      const horizontal = !matchMedia("(orientation: portrait)").matches;
      el!.dataset.orientation = horizontal ? "landscape" : "portrait";
      const first = cards[0], second = cards[1];
      const step = horizontal ? second.offsetLeft - first.offsetLeft : second.offsetTop - first.offsetTop;
      const top = el!.getBoundingClientRect().top + scrollY;
      cardWidth = first.offsetWidth;
      cardHeight = first.offsetHeight;
      clipDirty = true;
      offsets.fill(NaN);
      lastPosition = NaN;
      radius = Math.min(stage.clientWidth * .39, stage.clientHeight * .375);
      tail = stage.clientHeight * .9;
      const previous = layout.current;
      layout.current = { horizontal, step, top };
      const end = step * last + tail;
      el!.style.setProperty("--travel", end + "px");
      cancelSnap();
      if (pinned) window.scrollTo({ top: top + end, behavior: "instant" });
      else if (previous.step && (step !== previous.step || horizontal !== previous.horizontal)) {
        window.scrollTo({ top: top + currentPosition * step + foldProgress * tail, behavior: "instant" });
      }
      el!.style.setProperty("--reel-radius", radius + "px");
      el!.style.setProperty("--reel-sector", 360 / cards.length + "deg");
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
      returning = false;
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
      if (event.button !== 0 || target.closest(".galley-deck-nav,input,textarea,select,[contenteditable=true],[data-resize]")) return;
      if (event.pointerType !== "touch" && target.closest(".galley-deck-portrait,.galley-desk-object")) return;
      cancelSnap();
      if (!pinned && unfoldStart === null) returning = false;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, startY: scrollY,
        index: active.current, axis: null, last: 0, speed: 0, time: performance.now() };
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
      if (!delta || unfoldStart !== null) return;
      if (pinned) {
        if (drag.axis === "y" || delta > 0) reelInput(delta);
        return;
      }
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
        if (pinned && dx >= 32) unfold();
        else if (!pinned && unfoldStart === null) {
          returning = false;
          const direction = Math.abs(dx) >= 32 ? -Math.sign(dx) : 0;
          align(gesture.index + direction, true, gesture.speed, gesture.index === last && direction > 0 ? 360 : 130);
        }
        return;
      }
      if (returning || pinned || unfoldStart !== null) return;
      const swipe = Math.abs(gesture.last) >= Math.min(64, layout.current.step * .1);
      const direction = swipe ? Math.sign(gesture.last) : 0;
      align(gesture.index + direction, true, gesture.speed, gesture.index === last && direction > 0 ? 360 : 130);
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
      if (reduced.matches) { angle = phaseTime = 0; viewport.style.removeProperty("transform"); }
      lastPaint = 0; queue();
    }
    function visibility() {
      el!.toggleAttribute("data-motion-hidden", document.hidden || !inView);
      lastPaint = 0;
      if (document.hidden || !inView) { cancelAnimationFrame(tick); tick = 0; }
      else queue();
    }
    function keys(event: globalThis.KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
          (event.target as Element)?.closest("input,textarea,select,[contenteditable=true],[role=slider]")) return;
      if (event.key === "Escape" && menu.current?.open) {
        menu.current.open = false; menu.current.querySelector("summary")?.focus(); return;
      }
      if (pinned && ["ArrowLeft", "ArrowUp", "PageUp"].includes(event.key)) { event.preventDefault(); unfold(); return; }
      if (pinned && ["ArrowRight", "ArrowDown", "PageDown", "End"].includes(event.key)) { event.preventDefault(); return; }
      const base = snap ? Math.round((snap.target-layout.current.top)/layout.current.step) : active.current;
      const targets: Record<string, number> = {
        ArrowLeft:base-1, ArrowUp:base-1, PageUp:base-1, ArrowRight:base+1, ArrowDown:base+1, PageDown:base+1, Home:0, End:last+1,
      };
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
    const initialHashFrame = requestAnimationFrame(() => {
      setFrames(cards.map(card => ({ id: card.id, label: card.getAttribute("aria-label") || card.id })));
      followHash();
    });
    const observer = new ResizeObserver(measure);
    observer.observe(cards[0]); observer.observe(stage);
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
      <div className="galley-deck-nav"><details ref={menu}>
        <summary aria-label="画廊导航" title="画廊导航"><i /></summary>
        <nav aria-label="画廊章节">{frames.map(({ id, label }, i) => <button key={id} type="button" onClick={() => go(i)}>{label}</button>)}
          <button type="button" className="galley-reel-pause" aria-pressed={pauseLabel} onClick={() => {
            paused.current = !paused.current; setPauseLabel(paused.current); repaint.current();
          }}>{pauseLabel ? "继续旋转" : "暂停旋转"}</button>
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
      <div className="galley-reel-center" ref={finale} inert>
        <strong>{name}</strong>
      </div>
      <div className="galley-deck-meter" aria-hidden="true"><i /></div>
    </div>
  </section>;
}
