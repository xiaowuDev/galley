import { useId, type CSSProperties } from "react";
import "./atlas-terrain.css";

type TerrainProps = { format: "wide" | "narrow"; surface: string; roots: string };

// The atlas supplies an initial move followed by a cubic between each stop.
// Keep the ground, feeder roots and minerals on that very same section.
function knots(path: string) {
  return path.trim().split(/\s*C\s*/).map(segment => {
    const coords = segment.replace(/^M\s*/, "").trim().split(/[\s,]+/);
    return [Number(coords.at(-2)), Number(coords.at(-1))] as const;
  });
}

function mineralSeam(stops: ReturnType<typeof knots>, depth: number) {
  let path = "";
  let prevX = 0, prevY = 0;
  for (let i = 0; i < stops.length; i++) {
    const [x, surfaceY] = stops[i];
    const y = surfaceY + depth * (1 + .18 * Math.sin(i * 1.71 + depth));
    if (!i) path = `M -16 ${y + 5} Q -2 ${y - 1}, ${x} ${y}`;
    else {
      const run = (x - prevX) * .47;
      path += ` C ${prevX + run} ${prevY}, ${x - run} ${y + .6}, ${x} ${y}`;
    }
    prevX = x;
    prevY = y;
  }
  return path + ` Q 106 ${prevY - 2}, 121 ${prevY + 5}`;
}

export function AtlasTerrain({ format, surface, roots }: TerrainProps) {
  const id = useId().replace(/:/g, "");
  const url = (name: string) => `url(#${id}-${name})`;
  const stops = knots(surface);
  const rootKnots = knots(roots);
  const [startX, startY] = stops[0], [endX, endY] = stops[stops.length - 1];
  const edge = `M -52 ${startY + 6} C -30 ${startY + 1}, -4 ${startY + 3}, ${startX} ${startY} ` +
    surface.slice(surface.indexOf("C")) + ` C ${endX + 9} ${endY}, 124 ${endY - 4}, 152 ${endY + 8}`;
  // The cutaway continues beyond the camera and tapers to a bank at either end.
  const bank = edge + ` C 135 106, 98 135, 52 144 C 4 140, -37 118, -52 ${startY + 6} Z`;

  return <svg className={`galley-atlas-line galley-atlas-terrain galley-atlas-${format}`} viewBox="0 0 100 100"
    preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={id + "-earth"} x1="0" x2=".12" y1="0" y2="1">
        <stop className="galley-terrain-humus" />
        <stop offset=".32" className="galley-terrain-loam" />
        <stop offset=".68" className="galley-terrain-clay" stopOpacity=".75" />
        <stop offset="1" className="galley-terrain-clay" stopOpacity="0" />
      </linearGradient>
      <linearGradient id={id + "-water"} x1="0" x2=".18" y1="0" y2="1">
        <stop stopColor="var(--water-light)" />
        <stop offset=".38" stopColor="var(--water-jade)" />
        <stop offset=".76" stopColor="var(--water-current)" />
        <stop offset="1" stopColor="var(--water-jade)" />
      </linearGradient>
      <mask id={id + "-wet"} maskUnits="userSpaceOnUse" x="-10" y="-10" width="120" height="120">
        <path className="galley-terrain-wet-mask" d={roots} pathLength={1} fill="none" stroke="white" />
      </mask>
      <pattern id={id + "-silt"} width="7.13" height="5.68" patternUnits="userSpaceOnUse">
        <path d="M.4 1.17l.17-.1.13.04-.18.11ZM2.9 3.3l.12-.03.05.09-.17.03ZM6.54 1.4l.14-.04.11.05-.2.08Z"
          fill="var(--earth-grit)" />
        <path d="M1.35 4.2l.26-.12m2.92-1.7.36-.05m.84 2.73.15-.09" stroke="var(--earth-grit)" strokeWidth=".073" />
      </pattern>
    </defs>
    <g className="galley-terrain-soil">
      <path d={bank} fill={url("earth")} />
      <path d={bank} fill={url("silt")} opacity=".43" />
      <path d={edge} className="galley-terrain-surface" vectorEffect="non-scaling-stroke" />
      <path d={edge} className="galley-terrain-moss" vectorEffect="non-scaling-stroke" />
      {[2, 7, 12, 20].map(depth => <path key={depth} d={mineralSeam(stops, depth)} className="galley-terrain-seam"
        strokeDasharray={depth < 10 ? "4.7 .22 .65 .14 2.17 1.18" : "8 2.85 .42 .85 2.25 1.7"} />)}
    </g>
    <path d={roots} className="galley-terrain-stream-bed" />
    <path d={roots} className="galley-terrain-root-track" />
    <g className="galley-terrain-feeders">
      {stops.map(([x, y], i) => {
        const [rx, ry] = rootKnots[i], side = i % 2 ? 1 : -1;
        return <g key={i} style={{
          "--feeder-at": i / (stops.length - 1), "--feeder-delay": i * 220 + "ms",
        } as CSSProperties}>
          <path className="galley-terrain-feeder" pathLength={1} d={`M${rx} ${ry} Q${x + .76 * side} ${(ry+y)/2}, ${x} ${y}`} />
          <path className="galley-terrain-radicle" d={`M${rx+.45} ${ry} q.2 .81 1.05 1.56 t.91 2.36 m-.75-1.91 q.77.02 1.28.75
            M${rx-.26} ${ry+.05} q-.32 1.12-1.07 1.49t-.96 1.74`}/>
        </g>;
      })}
    </g>
    <path d={roots} className="galley-terrain-root-progress" pathLength={1} stroke={url("water")} />
    <g mask={url("wet")}>
      <path d={roots} className="galley-terrain-water-shadow" />
      <path d={roots} className="galley-terrain-water-ripple" pathLength={1} />
    </g>
    <path d={roots} className="galley-terrain-root-tip" pathLength={1} />
  </svg>;
}
