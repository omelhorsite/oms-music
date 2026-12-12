import React, { memo } from "react";
import { BRAND, BRAND_LOGO } from "@/theme/tokens";

// Keep the continuous animation on the compositor. The outer stroke handles
// gathering and spreading, the inner stroke oscillates independently.
const css = `
@keyframes omsLevel {
  0%,100% { transform:scaleY(.28) }
  21% { transform:scaleY(.91) }
  44% { transform:scaleY(.47) }
  58% { transform:scaleY(.72) }
  77% { transform:scaleY(.17) }
}
.oms-levels { position:relative; flex:none; width:32px; height:32px; pointer-events:none }
.oms-levels i,.oms-levels b { position:absolute; border-radius:4px; background:currentColor }
.oms-levels i {
  left:15px; top:4px; width:2px; height:24px;
  background:none; transition:transform 370ms cubic-bezier(.22,.75,.22,1), opacity 220ms ease;
}
.oms-levels i b { inset:0; animation:omsLevel ease-in-out infinite }
.oms-levels[data-paused=true] i { opacity:0; transition-delay:0ms,120ms }
.oms-levels[data-paused=true] i b { animation-play-state:paused }
.oms-levels > b {
  width:4px; height:17px; top:7.5px; opacity:0; transform:scale(.45);
  transition:transform 220ms ease-out,opacity 150ms ease-out
}
.oms-levels[data-paused=true] > b {
  opacity:1; transform:scale(1); transition:transform 250ms 95ms cubic-bezier(.22,1.5,.4,1),opacity 140ms 95ms
}
@media (prefers-reduced-motion:reduce) {
  .oms-levels i,.oms-levels b { animation:none !important; transition:none !important }
}
`;

const periods = [1190, 1420, 1040, 1580, 1280, 1110, 1530, 1320];

export const DesktopSignal = memo(function DesktopSignal({ playing, dark }: { playing: boolean; dark: boolean }) {
  const gold = dark ? BRAND_LOGO : "#876400";
  const violet = dark ? "#cb84f6" : BRAND;
  return (
    <div className="oms-levels" data-paused={!playing} aria-hidden="true">
      <style>{css}</style>
      {periods.map((ms, i) => {
        const offset = i - 3.5;
        const x = playing ? offset * 3.8 : Math.sign(offset) * 4;
        const height = playing ? 1 - 0.15 * Math.abs(offset) : 0.7;
        return (
          <i key={ms} style={{
            color: i === 2 || i === 5 || i === 7 ? violet : gold,
            transform: `translateX(${x}px) scaleY(${height})`,
          }}>
            <b style={{ animationDuration: ms + "ms", animationDelay: -i * 247 + "ms" }} />
          </i>
        );
      })}
      <b style={{ left: 10, color: gold }} />
      <b style={{ left: 18, color: violet }} />
    </div>
  );
});
