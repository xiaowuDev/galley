// Pointer effects share one scheduled write. Hit targets stay in place.
export function enablePointerDepth(gallery: HTMLElement) {
  const pointer = matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
  const landscape = matchMedia("(orientation: landscape)");
  let frame = 0;
  let current: HTMLElement | null = null;
  let px = 0, py = 0;
  function reset() {
    cancelAnimationFrame(frame);
    frame = 0;
    current?.style.removeProperty("--px");
    current?.style.removeProperty("--py");
    current = null;
  }
  function move(event: PointerEvent) {
    const item = (event.target as Element).closest<HTMLElement>(".galley-magnetic, .galley-album-sheet");
    if (item !== current) reset();
    if (!item || event.pointerType === "touch" || gallery.hasAttribute("data-folding") ||
        (item.classList.contains("galley-album-sheet") && !landscape.matches) || item.matches(":focus-visible")) return reset();
    current = item;
    px = event.clientX; py = event.clientY;
    if (!frame) frame = requestAnimationFrame(() => {
      frame = 0;
      const box = item.getBoundingClientRect();
      const normalize = (position: number, start: number, length: number) => Math.max(-1, Math.min(1, 2 * (position - start) / length - 1));
      item.style.setProperty("--px", String(normalize(px, box.left, box.width)));
      item.style.setProperty("--py", String(normalize(py, box.top, box.height)));
    });
  }
  function configure() {
    reset();
    gallery.removeEventListener("pointermove", move);
    gallery.removeEventListener("pointerleave", reset);
    if (pointer.matches) {
      gallery.addEventListener("pointermove", move, { passive: true });
      gallery.addEventListener("pointerleave", reset);
    }
  }
  configure();
  pointer.addEventListener("change", configure);
  landscape.addEventListener("change", configure);
  window.addEventListener("scroll", reset, { passive: true });
  return () => {
    reset();
    pointer.removeEventListener("change", configure);
    landscape.removeEventListener("change", configure);
    window.removeEventListener("scroll", reset);
    gallery.removeEventListener("pointermove", move);
    gallery.removeEventListener("pointerleave", reset);
  };
}
