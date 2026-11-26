import { useId, type CSSProperties } from "react";
import "./atlas-growth.css";

type Culm = readonly [foot: number, height: number, lean: number, girth: number];
type Plant = { shoot: number; foot: number; culms: readonly Culm[] };

// Local coordinates are relative to the soil fissure. Later stops grow lateral culms
// from the same underground rhizome rather than enlarging an earlier silhouette.
const plants: readonly Plant[] = [
  { shoot: 13, foot: 0, culms: [] },
  { shoot: 23, foot: 0, culms: [] },
  { shoot: 38, foot: 1, culms: [] },
  { shoot: 24, foot: -4, culms: [[3, 58, 9, 2.1]] },
  { shoot: 19, foot: 7, culms: [[-3, 76, -9, 2.3], [2, 48, 12, 1.5]] },
  { shoot: 21, foot: -10, culms: [[4, 103, 8, 2.6], [-4, 62, -19, 1.8]] },
  { shoot: 17, foot: 12, culms: [[-5, 115, -13, 2.7], [2, 92, 23, 2.1], [-10, 62, -26, 1.6]] },
  { shoot: 19, foot: -11, culms: [[-2, 139, -6, 3.1], [5, 118, 23, 2.5], [-7, 102, -29, 2.3], [10, 78, 34, 1.8]] },
];

const round = (value: number) => Math.round(value * 10) / 10;

function bamboo([foot, height, lean, girth]: Culm, cane: number) {
  const x = (t: number) => round(foot + lean * t ** 1.63);
  const y = (t: number) => round(-height * t);
  const width = (t: number) => girth * (1 - .8 * t);
  const jointCount = Math.max(3, Math.round(height / 18));
  let body = "", rings = "", light = "";
  const sprays = [];
  for (let joint = 1; joint <= jointCount; joint++) {
    const start = (joint - 1) / jointCount, end = joint / jointCount;
    const a = x(start), b = x(end), c = y(start), d = y(end);
    const w = width(start), v = width(end);
    body += `M${round(a - w)} ${c + 1}Q${round(a - w * .7)} ${round((c+d)/2)} ${round(b-v)} ${d}l${round(v*2)} -.4Q${round(a + w * .75)} ${round((c+d)/2)} ${round(a+w)} ${c+1}Z`;
    light += `M${round(a - w*.52)} ${c-1}L${round(b-v*.55)} ${d+1.5}`;
    rings += `M${round(b-v-.6)} ${d}q${round(v+.4)} 1.8 ${round(2*v+1.2)} -.4`;
    if (end >= .42) {
      const side = (joint + cane) % 2 ? -1 : 1;
      const span = (.23 + .12 * Math.sin(end * Math.PI)) * height;
      const scale = round(span / 45);
      const angle = round(8 - 21 * end + 7 * Math.sin(joint * 2 + cane));
      sprays.push(`translate(${b} ${d}) scale(${side * scale} ${scale}) rotate(${angle})`);
    }
  }
  return { body, light, rings, sprays };
}

const drawings = plants.map(plant => plant.culms.map(bamboo));

function roots(index: number) {
  let ridges = "", fibers = "";
  for (let fan = 0; fan < 3 + index; fan++) {
    const side = fan % 2 ? 1 : -1;
    const foot = side * (3 + fan % 4);
    const reach = round(side * (9 + index * 2.8 + (fan * 9) % 21));
    const depth = 8 + (fan * 8 + index * 3) % 21;
    ridges += `M${foot} 1Q${round(reach * .36)} 7 ${round(reach * .55)} ${depth*.56}T${reach} ${depth}`;
    fibers += `M${round(reach*.56)} ${round(depth*.57)}q${side*4} 3 ${side*3} 8m${side*6} -4q${side*3} 2 ${side*5} 6`;
  }
  return { ridges, fibers };
}

export function AtlasGrowth({ index }: { index: number }) {
  const sprayId = useId() + "-bamboo-spray";
  const { shoot, foot, culms } = plants[index];
  const ink = drawings[index], root = roots(index);
  const tallest = Math.max(shoot, ...culms.map(c => c[1]));
  const style = { "--crown-origin": (152 - tallest * .56) / 188 * 100 + "%" } as CSSProperties;
  return <svg className="galley-atlas-growth" viewBox="-80 -152 160 188" width="160" height="188"
    style={style} aria-hidden="true" focusable="false">
    <defs><g id={sprayId}>
      <path className="galley-growth-twig" d="M0 0Q12-10 24-10T45-20M13-7q2-4 2-7M27-11q2-4 4-7"/>
      <path fill="currentColor" d="M9-6Q10-15 15-23Q16-16 9-6ZM14-8Q25-13 31-10Q25-6 14-8ZM24-10Q24-20 33-27Q32-17 24-10ZM29-12Q40-15 48-9Q39-8 29-12ZM36-15Q42-24 54-25Q48-19 36-15Z" />
      <path className="galley-growth-leaf-light" d="M16-13Q15-21 19-27Q20-21 16-13ZM31-18Q34-26 40-29Q39-23 31-18Z" />
    </g></defs>
    <g className="galley-growth-root" fill="none" strokeLinecap="round">
      <path className="galley-growth-root-ridge" d={root.ridges}/>
      <path className="galley-growth-root-fibers" d={root.fibers}/>
    </g>
    <g className="galley-growth-culms">
      {ink.map(({ body, light, rings }, i) => <g key={i}>
        <path className="galley-growth-culm" d={body}/>
        <path className="galley-growth-highlight" d={light}/>
        <path className="galley-growth-rings" d={rings}/>
      </g>)}
    </g>
    <g className="galley-growth-foliage">
      {ink.map(({ sprays }, i) => <g key={i}>{sprays.map(transform =>
        <use key={transform} href={"#" + sprayId} transform={transform}/>)}</g>)}
    </g>
    <g className="galley-growth-shoot">
      <g transform={`translate(${foot} 0) scale(${round(shoot / 38)})`}>
        <path className="galley-growth-culm" d="M-8 .8Q-8-11-3-24L6-39Q5-28 7-20T9 0Q2 2-8 .8Z"/>
        <path className="galley-growth-sheath" d="M-8-2Q-3-9 7-15L9-8Q1-6-8 0ZM-5-15Q-1-23 6-27L7-21Q0-19-5-13ZM0-27Q3-34 6-38L5-31Z"/>
        <path className="galley-growth-highlight" d="M-5-5q3-4 9-8m-6-6 6-6"/>
      </g>
    </g>
    <path className="galley-growth-slit" d="M-24 1q13-3 19-2l6 1 6-2 16 3-18 1-5-1-7 1Z"/>
    <path className="galley-growth-soil-left" d="m-25 1 11-3 5-3 4 .5 3 4-6 .8-6-.5Z"/>
    <path className="galley-growth-soil-right" d="m2 .2 4-5 5 .6 5 3.2L24 1l-12-.5-5 1Z"/>
    <g className="galley-growth-clods"><path d="m-6-3 2-2 1 2-2 1Zm-7 1 1.7-1.2.8 1.4-1.6.6ZM7-4l1-2 2 1.3-.8 1.5Z"/></g>
    <g className="galley-growth-clods galley-growth-grit"><path d="m3-3 1-.8 1 .7-1 1Zm9 .6 1.6-1 .7 1.4-1.4.6Zm-9-2.2 1-1 1.3.4-.7 1.1Z"/></g>
  </svg>;
}
