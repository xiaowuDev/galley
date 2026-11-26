// One blade per published article. A full branch gets several smaller twigs so
// the silhouette changes with its contents without changing link hit areas.
export function BambooSprig({ leaves }: { leaves: number }) {
  const groups = Math.max(1, Math.min(7, Math.ceil(leaves / 7)));
  const twigs = Array.from({ length: groups }, (_, index) => {
    const share = Math.floor(leaves / groups) + (index < leaves % groups ? 1 : 0);
    const t = (index + 1) / (groups + 1);
    const x = 10 + 134 * t, y = 63 - 42 * t;
    const side = index % 2 === 0 ? -1 : 1;
    const dx = 25 + t * 7, dy = side * (10 + (1 - t) * 13);
    let blades = "";
    for (let i = 0; i < share; i++) {
      const at = (i + 1) / (share + 1);
      const px = x + dx * at, py = y + dy * at;
      const lift = (i % 2 ? 1 : -1) * (8 + 8 * at);
      const length = 13 + (i % 3) * 4;
      blades += `M${px},${py} q${length * .5},${lift * .2} ${length},${lift} q${-length * .3},${lift * .08} ${-length},${-lift}z `;
    }
    return <g key={index}><path className="galley-bamboo-twig" d={`M${x} ${y} q${dx * .48} ${dy * .18} ${dx} ${dy}`} />
      <path className="galley-bamboo-blades" d={blades} /></g>;
  });
  return <svg className="galley-bamboo-sprig" viewBox="0 0 184 70" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <g><path className="galley-bamboo-branch-ink" d="M0 69 Q72 40 159 15 Q78 43 0 66Z" />{twigs}</g>
  </svg>;
}

export function BambooStem({ joints }: { joints: number[] }) {
  return <svg className="galley-bamboo-stem" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <g className="galley-culm-growth"><path className="galley-bamboo-culm" d="M48 93 Q49.3 62 52.1 26 L54.2 6 Q54.3 22 53.4 32 L50.1 93Z" />
    {joints.map(y => {
      const x = stemX(y), width = .6 + y * .008;
      return <g key={y}><path className="galley-bamboo-joint" d={`M${x-width} ${y} q${width} .8 ${width*2} -.16`} vectorEffect="non-scaling-stroke" />
        <path className="galley-bamboo-joint-light" d={`M${x-width} ${y-.48} q${width} .65 ${width*2} -.14`} vectorEffect="non-scaling-stroke" /></g>;
    })}
    <path className="galley-bamboo-tip" d="M54 10q4-5 5.6-4-1.6 2.9-5.6 4z M54 9q-3-3.8-4.3-3.3 1.4 2.6 4.3 3.3z" />
    </g>
    <path className="galley-bamboo-tip galley-soil-left" d="M26 95.3q9-1.8 19-2l3.8-.9-1.7 1.4-7.2.2z" />
    <path className="galley-bamboo-tip galley-soil-right" d="M50.3 93l3.3-.8 5.1 1 14.5 1.4-16.2-.5-4.3 0z" />
    <path className="galley-bamboo-culm" d="M47.7 93.8l1.2-4.6 1.3 4.3z M51 93.6l2.1-6.1.6 5.8z" />
    <g className="galley-soil-grains" fill="currentColor">
      <path d="M45 93l1.25-.5.6.5-1.1.36z M53.8 93.3l.7-.3.6.4-.9.3z" />
      <path d="M47.3 92.8l.8-.36.35.4-.7.23z M52.4 92.5l.9-.5.5.6-1.2.2z" />
    </g>
  </svg>;
}

export const stemX = (height: number) => 49 + (93 - height) * .06;
