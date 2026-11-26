// Regenerate with pnpm exec tsx scripts/make-grain.ts. The browser uses the PNG.
import { writeFileSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";

const size = 128;
let seed = 72329;
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2 ** 32;
}
const pixels = Array.from({ length: size * size }, (_, i) => i);
const dots: string[] = [];
for (let i = 0; i < Math.floor(pixels.length * .2); i++) {
  const j = i + Math.floor(random() * (pixels.length - i));
  [pixels[i], pixels[j]] = [pixels[j], pixels[i]];
  const tone = Math.floor(random() * 4) * 80;
  const alpha = (1 + Math.floor(random() * 3)) * 10 / 255;
  dots.push(`<rect x="${pixels[i] % size}" y="${Math.floor(pixels[i] / size)}" width="1" height="1" fill="rgb(${tone},${tone},${tone})" opacity="${alpha}"/>`);
}
const image = new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">${dots.join("")}</svg>`).render().asPng();
writeFileSync("public/art/deck/grain.png", image);
