"use client";

import { useEffect, useRef, type ReactNode, type KeyboardEvent } from "react";
import { ReelInput } from "./reel-input";
import { enablePointerDepth } from "./pointer-depth";
import Link from "next/link";

export const frameNames = ["自我介绍", "文章树", "工作轨迹", "书桌", "技术与框架", "生活相册", "北京时间", "联系"];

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
  const shell = useRef<HTMLElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  const active = useRef(0);
  const finale = useRef<HTMLDivElement>(null);
  const suppressTap = useRef(false);
  const swipe = useRef<{ x: number; y: number; scroll: number; moved: boolean } | null>(null);
  const resetReel = useRef<() => void>(() => {});
  const layout = useRef({ horizontal: true, step: 0, top: 0 });
  function go(index: number, smooth = true) {
    const { step, top } = layout.current;
    const card = rail.current?.children[index];
    if (!card) return;
    const animate = smooth && !shell.current?.hasAttribute("data-folding") && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    resetReel.current();
    window.scrollTo({ top: top + step * index, behavior: animate ? "smooth" : "instant" });
    if (menu.current) menu.current.open = false;
  }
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
    const period = 16000;
    const unfoldDuration = 360;
    let rotation: Animation | null = null;
    let pinned = false;
    let unfoldStart: number | null = null;
    let releaseAngle = 0;
    let touch: { x: number; y: number } | null = null;
    let lastFold = -1;
    let currentPosition = 0;
    let foldProgress = 0;

    function resetReelState() {
      rotation?.cancel();
      rotation = null;
      pinned = false;
      unfoldStart = null;
      releaseAngle = 0;
      input.reset();
      el!.removeAttribute("data-spinning");
    }
    resetReel.current = resetReelState;

    function pin() {
      pinned = true;
      el!.setAttribute("data-spinning", "");
      if (!reduced.matches) rotation = viewport.animate(
        [{ rotate: "0deg" }, { rotate: "360deg" }], { duration: period, iterations: Infinity },
      );
    }
    function unfold() {
      const phase = (Number(rotation?.currentTime ?? 0) % period) * 2 * Math.PI / period;
      resetReelState();
      releaseAngle = Math.atan2(Math.sin(phase), Math.cos(phase));
      unfoldStart = performance.now();
      queue();
    }
    function reelInput(delta: number) {
      if (!pinned) return unfoldStart !== null;
      if (delta === 0) return true;
      const brake = input.brake(delta, performance.now());
      if (brake >= 1) unfold();
      else if (rotation) rotation.playbackRate = delta < 0 ? Math.max(.12, .5 - brake / 2) : 1;
      return true;
    }
    function queue() { if (!tick) tick = requestAnimationFrame(paint); }
    function paint(now: number) {
      tick = 0;
      const { horizontal, step, top } = layout.current;
      if (!step || !tail) return;
      const railLength = step * last;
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
      const halfAngle = Math.PI / cards.length - .008;
      const chord = 2 * radius * 1.022 * Math.sin(halfAngle);
      const scale = 1 + (chord / cardWidth - 1) * fold;
      if (fold !== lastFold) {
        el!.style.setProperty("--fold-clip", reelOutline(cardWidth, cardHeight, radius, halfAngle, scale, fold));
        lastFold = fold;
      }
      const shift = -position * step;
      belt!.style.transform = `translate3d(${horizontal ? shift : 0}px,${horizontal ? 0 : shift}px,0)`;
      active.current = Math.round(position);
      cards.forEach((card, index) => {
        if (fold > 0) {
          // Each panel's center travels from its place on the rail to a tangent on the reel.
          const turn = (index - last) * 2 * Math.PI / cards.length + spin;
          const offset = (index - position) * step;
          const dx = (Math.sin(turn) * radius - (horizontal ? offset : 0)) * fold;
          const dy = (-Math.cos(turn) * radius - (horizontal ? 0 : offset)) * fold;
          card.style.transform = `translate3d(${dx}px,${dy}px,0) rotate(${turn * fold}rad) scale(${scale}) rotateX(${58 * fold}deg)`;
        } else {
          card.style.removeProperty("transform");
          const offset = Math.max(-1, Math.min(1, position - index));
          card.style.setProperty("--shift", String(offset));
          card.style.setProperty("--away", String(Math.min(1, Math.abs(index - position))));
          card.style.setProperty("--yaw", offset * 2.2 + "deg");
        }
        if (card.inert !== (fold > .12)) card.inert = fold > .12;
      });
      el!.toggleAttribute("data-folding", fold > 0);
      el!.toggleAttribute("data-reel", fold >= .94);
      if (finale.current && finale.current.inert !== (fold < .94)) finale.current.inert = fold < .94;
      meter?.style.setProperty("--progress", String((position + 1) / cards.length));
    }
    function measure() {
      const horizontal = !matchMedia("(max-aspect-ratio: 2/3)").matches;
      const first = cards[0], second = cards[1];
      const step = horizontal ? second.offsetLeft - first.offsetLeft : second.offsetTop - first.offsetTop;
      const top = el!.getBoundingClientRect().top + scrollY;
      cardWidth = first.offsetWidth;
      cardHeight = first.offsetHeight;
      lastFold = -1;
      radius = Math.min(stage.clientWidth * .39, stage.clientHeight * .345);
      tail = stage.clientHeight * .9;
      const previous = layout.current;
      layout.current = { horizontal, step, top };
      const end = step * last + tail;
      el!.style.setProperty("--travel", end + "px");
      if (pinned) window.scrollTo({ top: top + end, behavior: "instant" });
      else if (previous.step && (step !== previous.step || horizontal !== previous.horizontal)) {
        window.scrollTo({ top: top + currentPosition * step + foldProgress * tail, behavior: "instant" });
      }
      el!.style.setProperty("--reel-radius", radius + "px");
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
      if (location.hash !== link.hash) history.pushState(history.state, "", link.hash);
      go(index);
    }
    function wheel(event: WheelEvent) {
      if (event.ctrlKey) return;
      const sideways = Math.abs(event.deltaX) > Math.abs(event.deltaY);
      const delta = (sideways ? event.deltaX : event.deltaY) * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1);
      if (reelInput(delta)) { event.preventDefault(); return; }
      if (sideways && layout.current.horizontal) { event.preventDefault(); window.scrollBy(0, delta); }
    }
    function touchStart(event: TouchEvent) {
      const finger = event.touches[0];
      touch = event.touches.length === 1 ? { x: finger.clientX, y: finger.clientY } : null;
    }
    function touchMove(event: TouchEvent) {
      if (!touch || event.touches.length !== 1) return;
      const finger = event.touches[0];
      const dx = touch.x - finger.clientX, dy = touch.y - finger.clientY;
      touch = { x: finger.clientX, y: finger.clientY };
      const delta = layout.current.horizontal && Math.abs(dx) > Math.abs(dy) ? dx : dy;
      if (reelInput(delta) && event.cancelable) event.preventDefault();
    }
    function changeMotion() {
      if (pinned) { resetReelState(); pin(); }
      queue();
    }
    function reelKey(event: globalThis.KeyboardEvent) {
      if (!pinned || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "ArrowUp" || event.key === "PageUp") { event.preventDefault(); unfold(); }
    }
    function outside(event: PointerEvent) {
      if (menu.current?.open && !menu.current.contains(event.target as Node)) menu.current.open = false;
    }
    const removePointerDepth = enablePointerDepth(el);
    el.dataset.enhanced = "";
    measure();
    followHash();
    const initialHashFrame = requestAnimationFrame(followHash);
    const observer = new ResizeObserver(measure);
    observer.observe(cards[0]); observer.observe(stage);
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", measure);
    window.addEventListener("hashchange", followHash);
    el.addEventListener("click", followFrameLink);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("touchstart", touchStart, { passive: true });
    el.addEventListener("touchmove", touchMove, { passive: false });
    window.addEventListener("keydown", reelKey);
    reduced.addEventListener("change", changeMotion);
    document.addEventListener("pointerdown", outside);
    return () => {
      removePointerDepth();
      observer.disconnect(); cancelAnimationFrame(tick); cancelAnimationFrame(initialHashFrame);
      resetReelState();
      resetReel.current = () => {};
      reduced.removeEventListener("change", changeMotion);
      el.removeEventListener("touchstart", touchStart);
      el.removeEventListener("touchmove", touchMove);
      window.removeEventListener("keydown", reelKey);
      window.removeEventListener("scroll", queue); window.removeEventListener("resize", measure); window.removeEventListener("hashchange", followHash);
      el.removeEventListener("click", followFrameLink);
      el.removeEventListener("wheel", wheel); document.removeEventListener("pointerdown", outside);
    };
  }, []);
  function keyboard(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape" && menu.current?.open) { menu.current.open = false; menu.current.querySelector("summary")?.focus(); return; }
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    go(Math.max(0, Math.min(frameNames.length - 1, active.current + (event.key === "ArrowRight" ? 1 : -1))));
  }
  return <section className="galley-gallery" ref={shell} aria-label="个人博客画廊" onKeyDown={keyboard}>
    <div className="galley-deck-stage">
      <div className="galley-deck-nav"><details ref={menu}>
        <summary aria-label="画廊导航" title="画廊导航"><i /></summary>
        <nav aria-label="画廊章节">{frameNames.map((name, i) => <button key={name} type="button" onClick={() => go(i)}>{name}</button>)}
          <Link href="/notes">全部文章 ↗</Link><Link href="/search">搜索 ↗</Link>
        </nav>
      </details></div>
      <div className="galley-deck-viewport"><div ref={rail} className="galley-deck-rail"
        onPointerDown={event => {
          swipe.current = null; suppressTap.current = false;
          if (shell.current?.hasAttribute("data-folding") || event.pointerType === "mouse" || !layout.current.horizontal || (event.target as HTMLElement).closest(".galley-deck-portrait,.galley-desk-object")) return;
          swipe.current = { x: event.clientX, y: event.clientY, scroll: scrollY, moved: false };
        }}
        onPointerMove={event => {
          const gesture = swipe.current;
          if (!gesture || shell.current?.hasAttribute("data-spinning")) return;
          const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
          if (!gesture.moved && (Math.abs(dx) < 8 || Math.abs(dx) <= Math.abs(dy))) return;
          gesture.moved = true;
          event.currentTarget.setPointerCapture(event.pointerId);
          window.scrollTo(0, gesture.scroll - dx);
        }}
        onPointerCancel={() => { swipe.current = null; }}
        onPointerUp={() => { suppressTap.current = !!swipe.current?.moved; swipe.current = null; }}
        onClickCapture={event => {
          if (suppressTap.current) { event.preventDefault(); event.stopPropagation(); suppressTap.current = false; }
        }}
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
        <Link href="/notes">文章树 ↗</Link>
      </div>
      <div className="galley-deck-meter" aria-hidden="true"><i /></div>
    </div>
  </section>;
}
