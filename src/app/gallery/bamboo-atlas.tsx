import type { CSSProperties, RefObject } from "react";
import { AtlasGrowth } from "./atlas-growth";
import { AtlasTerrain } from "./atlas-terrain";

export const stations = [
  { name: "自我介绍", wide: [8, 68], narrow: [14, 83] },
  { name: "文章树", wide: [20, 56], narrow: [24, 72] },
  { name: "工作轨迹", wide: [32, 64], narrow: [33, 62] },
  { name: "书桌", wide: [44, 48], narrow: [42, 51] },
  { name: "技术与框架", wide: [56, 59], narrow: [51, 43] },
  { name: "生活相册", wide: [68, 46], narrow: [60, 35] },
  { name: "北京时间", wide: [80, 57], narrow: [70, 26] },
  { name: "联系", wide: [92, 48], narrow: [85, 19] },
] as const;

type MapFormat = "wide" | "narrow";

// The camera follows the same cubic Bézier used to print each section of the rhizome.
export function routePoint(position: number, format: MapFormat) {
  const index = Math.min(stations.length - 2, Math.max(0, Math.floor(position)));
  const t = Math.max(0, Math.min(1, position - index)), u = 1 - t;
  const [x, y] = stations[index][format], [endX, endY] = stations[index + 1][format];
  return [x + (endX - x) * (1.35 * u * u * t + 1.65 * u * t * t + t ** 3),
    y + (endY - y) * (3 * u * t * t + t ** 3)];
}

function routePath(format: MapFormat, depth = 0) {
  const [startX, startY] = stations[0][format];
  let path = `M${startX} ${startY + depth}`;
  for (let i = 1; i < stations.length; i++) {
    const [x, y] = stations[i - 1][format], [endX, endY] = stations[i][format];
    const bend = (endX - x) * .45;
    path += ` C ${x + bend} ${y + depth}, ${endX - bend} ${endY + depth}, ${endX} ${endY + depth}`;
  }
  return path;
}

export function BambooAtlas({ world, onStation }: {
  world: RefObject<HTMLDivElement | null>; onStation: (index: number) => void;
}) {
  return <div ref={world} className="galley-atlas-world" role="region" aria-label="栏目导航地图" inert>
    <div className="galley-atlas-compass" aria-hidden="true"><i /></div>
    {(["wide", "narrow"] as const).map(format =>
      <AtlasTerrain key={format} format={format} surface={routePath(format)} roots={routePath(format, 4)} />)}
    {stations.map(({ wide, narrow, name: station }, i) =>
      <div key={station} className="galley-atlas-station" style={{
        "--wide-x": wide[0] + "%", "--wide-y": wide[1] + "%",
        "--narrow-x": narrow[0] + "%", "--narrow-y": narrow[1] + "%",
        "--arrival-delay": i * 220 + "ms",
      } as CSSProperties}>
        <AtlasGrowth index={i} />
        <i className="galley-atlas-node" aria-hidden="true" />
        <button type="button" onClick={() => onStation(i)} aria-label={station} />
      </div>)}
  </div>;
}
