import type { CSSProperties } from "react";

const strokes = [
  "M0 1 Q17 .6 32 1 T62 1 Q83 1.4 100 1",
  "M0 1 Q19 1.4 35 1 T65 1 Q81 .6 100 1",
  "M0 1 Q23 .2 39 1.1 T69 .8 Q82 1.8 100 1",
  "M0 1 Q12 1.3 28 1 T58 1 Q78 1.35 100 1",
];

export function BoilLine({ vertical = false }: { vertical?: boolean }) {
  return <svg className={vertical ? "galley-boil galley-boil-vertical" : "galley-boil"} viewBox={vertical ? "0 0 2 100" : "0 0 100 2"} preserveAspectRatio="none" aria-hidden="true">
    {strokes.map((d, i) => <path key={d} d={d} transform={vertical ? "matrix(0 1 1 0 0 0)" : undefined} vectorEffect="non-scaling-stroke" style={{ "--k": i } as CSSProperties} />)}
  </svg>;
}
