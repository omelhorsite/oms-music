import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DesktopSignal } from "../DesktopSignal";
import { BRAND_LOGO } from "@/theme/tokens";

const render = (playing) => renderToStaticMarkup(createElement(DesktopSignal, { playing, dark: true }));

test("desktop playback gathers the same eight bars into two columns on pause", () => {
  const running = render(true);
  const paused = render(false);
  const positions = (html) => Array.from(html.matchAll(/translateX\(([^)]*)\)/g), (match) => match[1]);
  expect(new Set(positions(running)).size).toBe(8);
  expect(positions(paused)).toEqual([...Array(4).fill("-4px"), ...Array(4).fill("4px")]);
  expect(running).toContain('data-paused="false"');
  expect(paused).toContain('data-paused="true"');
  expect(paused).toContain(BRAND_LOGO);
  expect(paused).toContain('aria-hidden="true"');
});
