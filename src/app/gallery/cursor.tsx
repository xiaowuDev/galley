// The track owns the animation frame. Pointer events only sample coordinates.
export function mountGalleryCursor(gallery: HTMLElement, queue: () => void) {
  const enabled = matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
  const landscape = matchMedia("(orientation: landscape)");
  const native = "input, textarea, select, [contenteditable]:not([contenteditable=false]), [data-cursor-native], .galley-deck-portrait";
  let layer: HTMLDivElement | null = null;
  let cross: HTMLElement, ring: HTMLElement;
  let target: HTMLElement | null = null;
  let bounds: DOMRect | null = null;
  let album: HTMLElement | null = null;
  let albumBounds: DOMRect | null = null;
  let x = 0, y = 0, cx = 0, cy = 0, rx = 0, ry = 0;
  let visible = false;
  let pointerChanged = false;
  let lastFrame = 0;

  function clearTarget() {
    target?.style.removeProperty("--px");
    target?.style.removeProperty("--py");
    target = null;
    bounds = null;
  }
  function clearAlbum() {
    album?.style.removeProperty("--px");
    album?.style.removeProperty("--py");
    album = null;
    albumBounds = null;
  }
  function offset(node: HTMLElement, rect: DOMRect) {
    node.style.setProperty("--px", String(Math.max(-1, Math.min(1, 2 * (x - rect.left) / rect.width - 1))));
    node.style.setProperty("--py", String(Math.max(-1, Math.min(1, 2 * (y - rect.top) / rect.height - 1))));
  }
  function hide() {
    if (!visible) return;
    visible = false;
    lastFrame = 0;
    clearTarget();
    clearAlbum();
    gallery.removeAttribute("data-edge-hover");
    document.documentElement.removeAttribute("data-cursor");
    if (layer) layer.hidden = true;
  }
  function move(e: PointerEvent) {
    const origin = e.target instanceof Element ? e.target : null;
    if (!origin || e.buttons || e.pointerType === "touch" || origin.closest(native) || document.hidden) return hide();
    x = e.clientX;
    y = e.clientY;
    if (!layer) {
      layer = document.createElement("div");
      layer.className = "galley-cursor";
      layer.setAttribute("aria-hidden", "true");
      cross = document.createElement("i");
      ring = document.createElement("i");
      cross.className = "galley-cursor-cross";
      ring.className = "galley-cursor-ring";
      layer.append(cross, ring);
      document.body.append(layer);
    }
    if (!visible) {
      cx = rx = x; cy = ry = y;
      visible = true;
      layer.hidden = false;
      document.documentElement.dataset.cursor = "on";
    }
    pointerChanged = true;
    const item = origin.closest<HTMLElement>("a, button, summary, [data-magnetic]");
    const sheet = landscape.matches ? origin.closest<HTMLElement>(".galley-album-sheet") : null;
    if (sheet !== album) {
      clearAlbum();
      album = sheet;
      albumBounds = sheet?.getBoundingClientRect() ?? null;
    }
    gallery.toggleAttribute("data-edge-hover", Math.min(x, y, innerWidth - x, innerHeight - y) < 24);
    if (item !== target) {
      clearTarget();
      target = item;
      bounds = item?.getBoundingClientRect() ?? null;
    }
    queue();
  }
  function paint(now: number) {
    if (!visible || !layer) return false;
    const magnetic = !!target && !gallery.hasAttribute("data-folding");
    const tx = magnetic && bounds ? bounds.left + bounds.width / 2 : x;
    const ty = magnetic && bounds ? bounds.top + bounds.height / 2 : y;
    const frames = lastFrame ? Math.min(64, now - lastFrame) / (1000 / 60) : 1;
    lastFrame = now;
    const crossGain = 1 - .65 ** frames;
    const ringGain = 1 - .84 ** frames;
    cx += (x - cx) * crossGain; cy += (y - cy) * crossGain;
    rx += (tx - rx) * ringGain; ry += (ty - ry) * ringGain;
    cross.style.transform = `translate3d(${cx}px,${cy}px,0)`;
    ring.style.transform = `translate3d(${rx}px,${ry}px,0) scale(${magnetic ? 2.2 : 1})`;
    layer.toggleAttribute("data-magnet", magnetic);
    if (pointerChanged) {
      if (magnetic && target && bounds) offset(target, bounds);
      if (album && albumBounds && !gallery.hasAttribute("data-folding")) offset(album, albumBounds);
      pointerChanged = false;
    }
    return Math.max(Math.abs(cx-x), Math.abs(cy-y), Math.abs(rx-tx), Math.abs(ry-ty)) > .12;
  }
  function configure() {
    hide();
    gallery.removeEventListener("pointermove", move);
    if (enabled.matches) gallery.addEventListener("pointermove", move, { passive: true });
    else { layer?.remove(); layer = null; }
  }
  configure();
  enabled.addEventListener("change", configure);
  gallery.addEventListener("pointerleave", hide);
  window.addEventListener("keydown", hide);
  window.addEventListener("blur", hide);
  window.addEventListener("scroll", hide, { passive: true });
  document.addEventListener("visibilitychange", hide);
  return { paint, destroy() {
    hide(); layer?.remove();
    gallery.removeEventListener("pointermove", move);
    gallery.removeEventListener("pointerleave", hide);
    enabled.removeEventListener("change", configure);
    window.removeEventListener("keydown", hide);
    window.removeEventListener("blur", hide);
    window.removeEventListener("scroll", hide);
    document.removeEventListener("visibilitychange", hide);
  }};
}
