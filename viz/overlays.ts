/** Lyrics, artwork and the title share the same space. The voice takes priority. */
import { activeCue, fitSize, lyricColors, lyricCues, lyricIndex, type Cue } from "./lyricLayout";
import type { LyricsMode, VizLyricLine, VizSection, VizSong } from "./protocol";

export type LyricStyle = "extrude" | "glitch" | "ascii" | "neon" | "ink" | "none";

const CSS = `
.vz-lyr{position:fixed;inset:max(19vh,env(safe-area-inset-top)) max(8vw,env(safe-area-inset-right)) max(21vh,env(safe-area-inset-bottom)) max(8vw,env(safe-area-inset-left));display:grid;place-items:center;pointer-events:none;z-index:5;grid-template-columns:100%;grid-template-rows:100%;font:800 48px/1.29 system-ui,sans-serif;text-align:center;letter-spacing:-.018em;color:${lyricColors.waiting};--accent:${lyricColors.focus};-webkit-text-size-adjust:none}
.vz-phrase{position:relative;width:fit-content;max-width:100%;min-width:0;overflow-wrap:anywhere;white-space:normal;text-wrap:balance;text-shadow:0 .035em .09em #000;isolation:isolate}
.vz-phrase:before{content:"";position:absolute;inset:-1.12em -1.25em;background:rgba(5,3,14,.86);border-radius:1em;filter:blur(.56em);z-index:-1}
.vz-w.sung{color:${lyricColors.sung}}
.vz-w.now{color:var(--accent);text-shadow:0 .035em .09em #000,0 0 .42em var(--glow)}
.vz-neon{--accent:${lyricColors.lavender}}
.vz-glitch{--accent:${lyricColors.ice}}
.vz-glitch .now{text-shadow:-.025em 0 #c02372,.025em 0 #196ba2}
.vz-extrude .sung,.vz-extrude .now{text-shadow:0 .034em #47385d,0 .064em .025em #291c3c,0 .095em .135em #000}
.vz-ascii{font-family:ui-monospace,Menlo,monospace;font-weight:700;--accent:${lyricColors.mint}}
.vz-chorus{--accent:${lyricColors.focus}}
.vz-phrase:after{content:"";position:absolute;top:calc(100% + max(12px,.28em));left:50%;width:min(1.7em,65%);height:max(2px,.043em);border-radius:1em;background:var(--accent);box-shadow:0 0 .26em var(--accent);transform:translateX(-50%) scaleX(var(--progress,0))}
.vz-pages .vz-phrase:before{inset:0;background:rgba(5,3,14,.8);filter:none;border-radius:0}
.vz-pages .vz-phrase:after,.vz-quiet .vz-phrase:after{display:none}
.vz-quiet .now{text-shadow:0 .035em .09em #000}
.vz-card{position:fixed;left:6vw;bottom:14vh;pointer-events:none;z-index:6;color:#fff;transition:opacity .8s ease,transform .8s ease}
.vz-card b{display:block;font-family:OMSWide,system-ui,sans-serif;font-size:min(6vw,64px);line-height:1;text-shadow:3px 3px 0 #000,6px 6px 0 rgba(0,0,0,.4)}
.vz-card span{display:inline-block;margin-top:.6em;font:600 min(2.4vw,22px)/1 system-ui,sans-serif;background:#fff;color:#000;padding:.3em .6em}
.vz-art{position:fixed;left:50%;top:50%;width:min(46vmin,420px);height:min(46vmin,420px);margin:calc(min(46vmin,420px)/-2) 0 0 calc(min(46vmin,420px)/-2);pointer-events:none;z-index:4;perspective:900px}
.vz-art > div{position:absolute;inset:0;background-size:cover;background-position:center;box-shadow:0 30px 80px rgba(0,0,0,.6);border-radius:6px}
`;

let styleAdded = false;
const addStyle = () => {
  if (styleAdded) return;
  styleAdded = true;
  const el = document.createElement("style");
  el.textContent = CSS;
  document.head.appendChild(el);
};

const repeated = (lines: VizLyricLine[]): Set<string> => {
  const count = new Map<string, number>();
  for (const l of lines) {
    const k = l.text.trim().toLowerCase();
    if (k) count.set(k, (count.get(k) ?? 0) + 1);
  }
  return new Set([...count].filter(([, n]) => n >= 2).map(([k]) => k));
};

/**
 * As palavras da linha com o tempo de cada uma (s da música), ou null quando
 * a linha não as tem (as cenas estimam pelo tamanho). Numa linha `whole` (o
 * alinhador não confia) todas acendem no início da linha.
 */
export const lineWordTimes = (line: VizLyricLine | null): [number, number, string][] | null => {
  if (!line) return null;
  if (line.words && line.words.length && !line.whole) return line.words;
  if (line.whole) return line.text.split(/\s+/).filter(Boolean).map((w): [number, number, string] => [line.t, line.end, w]);
  return null;
};

export class Overlays {
  private lines: VizLyricLine[] | null = null;
  private songId = "";
  private chorusText = new Set<string>();
  private lineEl: HTMLDivElement | null = null;
  private lineIndex = -1;
  private wordEls: HTMLSpanElement[] = [];
  private cues: Cue[] = [];
  private active = -2;
  private progress = -1;
  private pageHeight = 0;
  private pages = 1;
  private page = -1;
  private art: HTMLDivElement | null = null;
  private card: HTMLDivElement | null = null;
  private lastBigAt = -99;


  constructor() {
    addStyle();
  }

  setLyrics(songId: string, lines: VizLyricLine[] | null) {
    this.songId = songId;
    this.lines = lines?.length ? lines.filter(l => Number.isFinite(l.t) && Number.isFinite(l.end) && l.end >= l.t).sort((a,b) => a.t - b.t) : null;
    this.chorusText = this.lines ? repeated(this.lines) : new Set();
    this.clearLine();
  }

  /** O cartão do título, no início da música, a sair sozinho. */
  titleCard(song: VizSong | null) {
    this.card?.remove();
    if (!song) return;
    const c = document.createElement("div");
    c.className = "vz-card";
    const b = document.createElement("b");
    b.textContent = song.title;
    const s = document.createElement("span");
    s.textContent = song.artist;
    c.append(b, s);
    c.style.opacity = "0";
    c.style.transform = "translateX(-40px)";
    document.body.appendChild(c);
    requestAnimationFrame(() => {
      c.style.opacity = "1";
      c.style.transform = "none";
    });
    setTimeout(() => {
      c.style.opacity = "0";
      c.style.transform = "translateX(40px)";
      setTimeout(() => c.remove(), 900);
    }, 4800);
    this.card = c;

  }

  /** Um momento grande (queda, refrão): a letra fica à vista 10 s, e a capa entra. */
  bigMoment(t: number, cover: HTMLImageElement | null, intensity: number) {
    this.lastBigAt = t;
    if (cover && this.artFits(t) && Math.random() < 0.75) this.artMoment(cover, intensity);
  }

  private artFits(t: number) {
    return !this.lines?.some(line => line.t < t + 3.6 && line.end > t);
  }

  minorMoment(t: number, cover: HTMLImageElement | null) {
    if (cover && this.artFits(t) && Math.random() < 0.25) this.artMoment(cover, 0.4);
  }

  /** A capa a entrar: voo com volta 3D, estilhaço em ladrilhos, píxeis, ou caleidoscópio. */
  artMoment(cover: HTMLImageElement, intensity: number) {
    if (this.lineEl) return;
    this.art?.remove();
    const host = document.createElement("div");
    this.art = host;
    host.className = "vz-art";
    document.body.appendChild(host);
    const url = `url("${cover.src}")`;
    const kind = ["fly", "shatter", "pixel", "kaleido"][Math.floor(Math.random() * 4)];
    const done = () => setTimeout(() => host.remove(), 3400);
    if (kind === "fly" || kind === "pixel") {
      const d = document.createElement("div");
      d.style.backgroundImage = url;
      if (kind === "pixel") d.style.imageRendering = "pixelated";
      host.appendChild(d);
      d.animate(
        kind === "fly"
          ? [
              { transform: "translateZ(-1600px) rotateY(-540deg) rotateX(30deg)", opacity: 0 },
              { transform: "translateZ(0) rotateY(0) rotateX(0)", opacity: 1, offset: 0.45 },
              { transform: "translateZ(0) rotateY(12deg)", opacity: 1, offset: 0.8 },
              { transform: "translateZ(600px) rotateY(90deg)", opacity: 0 },
            ]
          : [
              { transform: "scale(.2)", filter: "blur(0) contrast(2)", opacity: 0 },
              { transform: "scale(1)", opacity: 1, offset: 0.2 },
              { transform: "scale(1.05)", opacity: 1, offset: 0.8 },
              { transform: "scale(1.6)", opacity: 0 },
            ],
        { duration: 3000 + 600 * intensity, easing: "cubic-bezier(.2,.8,.2,1)", fill: "forwards" },
      );
    } else if (kind === "shatter") {
      const n = 4;
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          const d = document.createElement("div");
          Object.assign(d.style, {
            inset: "auto",
            left: `${(x / n) * 100}%`,
            top: `${(y / n) * 100}%`,
            width: `${100 / n}%`,
            height: `${100 / n}%`,
            backgroundImage: url,
            backgroundSize: `${n * 100}% ${n * 100}%`,
            backgroundPosition: `${(x / (n - 1)) * 100}% ${(y / (n - 1)) * 100}%`,
            borderRadius: "0",
            boxShadow: "none",
          });
          host.appendChild(d);
          const dx = (x - 1.5) * 260 * (0.6 + Math.random()), dy = (y - 1.5) * 260 * (0.6 + Math.random());
          d.animate(
            [
              { transform: "none", opacity: 0 },
              { transform: "none", opacity: 1, offset: 0.15 },
              { transform: "none", opacity: 1, offset: 0.45 },
              { transform: `translate(${dx}px,${dy}px) rotate(${(Math.random() - 0.5) * 220}deg) scale(.6)`, opacity: 0 },
            ],
            { duration: 2600, easing: "cubic-bezier(.5,0,.2,1)", fill: "forwards" },
          );
        }
    } else {
      for (let k = 0; k < 6; k++) {
        const d = document.createElement("div");
        d.style.backgroundImage = url;
        d.style.clipPath = "polygon(50% 50%, 100% 20%, 100% 80%)";
        host.appendChild(d);
        d.animate(
          [
            { transform: `rotate(${k * 60}deg) scale(.3)`, opacity: 0 },
            { transform: `rotate(${k * 60 + 60}deg) scale(1.4)`, opacity: 0.95, offset: 0.4 },
            { transform: `rotate(${k * 60 + 180}deg) scale(2.2)`, opacity: 0 },
          ],
          { duration: 3200, easing: "ease-in-out", fill: "forwards" },
        );
      }
    }
    done();
  }

  private clearLine() {
    // Removing synchronously avoids painting two lines in the same frame.
    this.lineEl?.remove();
    this.lineEl = null;
    this.lineIndex = -1;
    this.wordEls = [];
    this.cues = [];
    this.active = -2;
    this.progress = -1;
  }

  resize() {
    if (this.lineEl) this.fit(this.lineEl);
  }

  private fit(el: HTMLDivElement) {
    const phrase = el.firstElementChild as HTMLElement;
    el.style.maxHeight = "";
    const width = el.clientWidth, height = el.clientHeight;
    if (!width || !height) return;
    const max = Math.min(88, Math.max(20, Math.round(Math.min(width * .102, height * .255))));
    const size = fitSize(16, max, (px) => {
      el.style.fontSize = px + "px";
      const bounds = phrase.getBoundingClientRect();
      return bounds.width <= width + 1 && bounds.height <= height;
    });
    el.style.fontSize = size + "px";
    // Extremely long paragraphs can exceed even the smallest comfortable
    // font. Page them on whole rows without cutting graphemes or shrinking.
    const row = parseFloat(getComputedStyle(el).lineHeight);
    const rows = Math.max(1, Math.floor(height / row));
    this.pageHeight = rows * row;
    this.pages = Math.max(1, Math.ceil(Math.round(phrase.getBoundingClientRect().height / row) / rows));
    this.page = -1;
    el.scrollTop = 0;
    phrase.style.alignSelf = this.pages > 1 ? "start" : "center";
    el.style.overflow = this.pages > 1 ? "hidden" : "visible";
    el.classList.toggle("vz-pages", this.pages > 1);
    el.style.maxHeight = this.pages > 1 ? this.pageHeight + "px" : "";
  }

  private show(line: VizLyricLine, idx: number, style: LyricStyle, chorus: boolean, color: string) {
    this.clearLine();
    this.card?.remove();
    this.art?.remove();
    this.lineIndex = idx;
    const el = document.createElement("div");
    el.className = `vz-lyr vz-${style}${chorus ? " vz-chorus" : ""}`;
    el.style.setProperty("--glow", /^#[0-9a-f]{6}$/i.test(color) ? color + "66" : "transparent");
    const phrase = document.createElement("div");
    phrase.className = "vz-phrase";
    phrase.dir = "auto";
    this.cues = lyricCues(line);
    this.wordEls = this.cues.map(({ text }, i) => {
      const word = document.createElement("span");
      word.className = "vz-w";
      word.textContent = text;
      if (i) phrase.append(" ");
      phrase.append(word);
      return word;
    });
    el.append(phrase);
    document.body.append(el);
    this.lineEl = el;
    this.fit(el);
  }

  frame(t: number, mode: LyricsMode, style: LyricStyle, section: VizSection | null, color: string, songId: string | undefined, quiet = false) {
    const idx = this.lines && songId === this.songId && mode !== "never" && style !== "none"
      ? lyricIndex(this.lines, t) : -1;
    const line = this.lines?.[idx];
    const chorus = !!line && this.chorusText.has(line.text.trim().toLowerCase());
    const moment = mode === "always" || chorus || section?.type === "chorus" || section?.type === "drop" ||
      section?.type === "high" || (t >= this.lastBigAt && t - this.lastBigAt < 10) || idx % 4 === 0;
    if (!line || !moment) {
      if (this.lineEl) this.clearLine();
      return null;
    }
    // A scene change never restyles a sentence halfway through singing it.
    if (idx !== this.lineIndex) this.show(line, idx, style, chorus, color);
    const el = this.lineEl!;
    if (el.classList.contains("vz-quiet") !== quiet) el.classList.toggle("vz-quiet", quiet);
    const active = activeCue(this.cues, t);
    const changed = active !== this.active;
    if (changed) {
      this.active = active;
      this.wordEls.forEach((word, i) => {
        word.className = i === active ? "vz-w now" : i < active ? "vz-w sung" : "vz-w";
      });
    }
    const ratio = Math.min(1, Math.max(0, (t - line.t) / Math.max(.01, line.end - line.t)));
    const progress = Math.round(ratio * 100);
    const tail = t - line.end;
    const next = this.lines?.[idx + 1];
    if (!quiet && tail > .1 && (!next || next.t - line.end > 1.4)) {
      el.style.opacity = String(Math.max(0, 1 - (tail - .1) / .2));
    } else if (el.style.opacity) el.style.opacity = "";
    if (!quiet && this.progress !== progress) {
      this.progress = progress;
      el.style.setProperty("--progress", String(progress / 100));
    }
    if (this.pages > 1 && (changed || this.page < 0 || this.cues.length === 1)) {
      const page = Math.min(this.pages - 1, this.cues.length === 1 ? Math.floor(ratio * this.pages) :
        Math.floor((this.wordEls[active]?.offsetTop ?? 0) / this.pageHeight));
      if (page !== this.page) {
        this.page = page;
        el.scrollTop = page * this.pageHeight;
      }
    }
    return line;
  }

  clearAll() {
    this.clearLine();
    this.card?.remove();
    this.art?.remove();
    this.lastBigAt = -99;
  }
}
