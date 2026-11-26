// CSS draws the first pass. Capture its current phase only when the visitor
// changes direction, then let the browser keep running the same effects.
export function atlasFlow(world: HTMLElement) {
  const parts = world.getAnimations({ subtree: true }).flatMap(animation => {
    const name = (animation as CSSAnimation).animationName;
    const effect = animation.effect;
    if (!effect || !/^galley-(root-|atlas-)/.test(name) || name === "galley-atlas-local-emergence") return [];
    const end = Number(effect.getComputedTiming().endTime);
    if (!Number.isFinite(end) || end <= 0) return [];
    return [{ animation, effect, end, stream: /^galley-root-(extend|advance|ripple)$/.test(name) }];
  });
  if (!parts.length) return null;
  const leader = parts.reduce((a, b) => a.end >= b.end ? a : b);
  const duration = leader.end;
  for (const part of parts) {
    if (!part.stream) part.effect.updateTiming({ endDelay: duration - part.end, fill: "both" });
  }
  const timeOf = (animation: Animation, end: number) => Math.max(0, Math.min(end, Number(animation.currentTime) || 0));
  return {
    rewind(onEmpty: () => void) {
      const time = timeOf(leader.animation, duration);
      if (time <= 1) { onEmpty(); return; }
      for (const part of parts) {
        // Water starts retreating immediately, including when the foliage kept
        // unfolding after the last portion of the channel had already filled.
        const start = part.stream ? timeOf(part.animation, part.end) : time;
        part.animation.currentTime = start;
        if (!start) { part.animation.pause(); continue; }
        part.animation.playbackRate = -1.45 * start / time;
        part.animation.play();
      }
      void leader.animation.finished.then(onEmpty, () => {});
    },
    forward() {
      const time = timeOf(leader.animation, duration);
      for (const part of parts) {
        const end = part.stream ? part.end : duration;
        const start = part.stream ? timeOf(part.animation, end) : time;
        part.animation.currentTime = start;
        if (start >= end) continue;
        part.animation.playbackRate = 1;
        part.animation.play();
      }
    },
    suspend() { parts.forEach(({ animation }) => { if (animation.playState === "running") animation.pause(); }); },
    resume() {
      for (const { animation, end, stream } of parts) {
        const time = timeOf(animation, stream ? end : duration);
        if (animation.playState === "paused" && (animation.playbackRate > 0 ? time < (stream ? end : duration) : time > 0)) animation.play();
      }
    },
  };
}
