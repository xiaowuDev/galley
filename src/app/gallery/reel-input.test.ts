import { expect, it } from "vitest";
import { ReelInput } from "./reel-input";

it("holds the reel on forward input, one large reverse notch, or brief jitter", () => {
  const input = new ReelInput();
  for (let t = 0; t < 3000; t += 50) expect(input.brake(120, t)).toBe(0);
  expect(input.brake(-600, 3010)).toBe(0);
  expect(input.brake(-1, 3050)).toBeLessThan(1);
  expect(input.brake(10, 3060)).toBe(0);
  expect(input.brake(-1, 3200)).toBe(0);
});

it("exits only on sustained reverse travel from the current gesture", () => {
  const input = new ReelInput();
  expect(input.brake(-45, 0)).toBe(0);
  expect(input.brake(-45, 800)).toBe(0);
  expect(input.brake(-25, 910)).toBeGreaterThan(0);
  expect(input.brake(-20, 1010)).toBe(1);
  input.reset();
  expect(input.brake(-2, 2000)).toBe(0);
  expect(input.brake(-2, 2220)).toBeLessThan(1);
});
