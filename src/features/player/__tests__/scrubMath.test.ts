import { describe, expect, it } from "bun:test";
import { scrubLeft, scrubTilt } from "../scrubMath";

describe("tempo durante o arrasto", () => {
  it("centra a bolha sobre o dedo e mantém-na dentro da barra", () => {
    expect(scrubLeft(0.5, 300, 80)).toBe(110);
    expect(scrubLeft(0, 300, 80)).toBe(0);
    expect(scrubLeft(1, 300, 80)).toBe(220);
    expect(scrubLeft(0.9, 60, 80)).toBe(0);
  });
  it("inclina em função do sentido e da velocidade, sem saltos extremos", () => {
    expect(scrubTilt(-8, 16)).toBe(-5);
    expect(scrubTilt(8, 16)).toBe(5);
    expect(scrubTilt(8, 32)).toBe(2.5);
    expect(scrubTilt(140, 16)).toBe(11);
    expect(scrubTilt(8, 0)).toBe(0);
    expect(scrubTilt(8, 200)).toBe(0);
  });
});
