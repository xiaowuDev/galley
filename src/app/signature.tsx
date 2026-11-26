import type { CSSProperties } from "react";

export function Signature({ name, text }: { name: string; text: string }) {
  // 按字符宽度排弧线，混排中文和拉丁字母时也能看出词间的停顿。
  const words = (text.trim() || name).replace(/[ ·]+$/u, "") + "  ·  ";
  const ring = Array.from(words);
  const widths = ring.map((ch) => /[\x20-\x7e]/.test(ch) ? 0.58 : 1);
  const total = widths.reduce((sum, w) => sum + w, 0);
  let offset = 0;
  const glyphs = ring.map((ch, index) => {
    const angle = ((offset + widths[index] / 2) / total) * 360;
    offset += widths[index];
    return <span key={index} style={{ transform: `rotate(${angle}deg)` }}>{ch}</span>;
  });
  return (
    <div className="galley-signature">
      <span aria-hidden="true" className="galley-ring" style={{ "--ring-type": `${Math.min(7, 286 / total)}cqi` } as CSSProperties}>
        {glyphs}
      </span>
      <div className="galley-signature-center">
        <span className={name.length > 12 ? "galley-signature-name galley-signature-long" : "galley-signature-name"}>{name}</span>
      </div>
    </div>
  );
}
