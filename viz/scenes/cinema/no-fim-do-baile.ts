/** A última rosa ficou junto dos pedais. A sala vista à escala de uma caixa de música. */
import { damp } from "../../lib/ease";
import { cachedProgram, prewarmProgram, deleteTarget, sharedTriangle, target, uniforms, type Target } from "../../lib/gl";
import { lookAt, mat4, multiply, perspective } from "../../lib/math3d";
import { rng } from "../../lib/random";
import { defineScene, type SceneEnv } from "../../lib/scene";
import { GLSL_HEAD } from "../../lib/shader";

type Point = [number, number, number];
const { cos, sin, PI } = Math;
const key: Point = [-3.25, 4.5, 2.45];
const focus: Point = [0, 0.72, 0];
const up: Point = [0, 1, 0];

// RGB e acabamento. A malha, incluindo as sementes da poeira, é enviada uma só vez.
const ebony = 0x171728,
  brass = 0xd99b50,
  wine = 0x8c1f37;
const satin = 0,
  lacquer = 1,
  metal = 2,
  boards = 3,
  velvet = 4,
  lit = 5,
  tabletop = 6;

function club() {
  const mesh: number[] = [];
  const lights: number[] = [];
  const random = rng(1937);
  let angle = -0.83;
  function vertex([x, y, z]: Point, rgb: number, finish: number, out = mesh) {
    out.push(
      x * cos(angle) + z * sin(angle),
      y,
      z * cos(angle) - x * sin(angle),
      (rgb >> 16) / 255,
      ((rgb >> 8) & 255) / 255,
      (rgb & 255) / 255,
      finish,
    );
  }
  function quad(a: Point, b: Point, c: Point, d: Point, rgb: number, finish = satin) {
    for (const p of [a, b, c, a, c, d]) vertex(p, rgb, finish);
  }
  function box(x: number, y: number, z: number, w: number, h: number, d: number, rgb = ebony, finish = lacquer) {
    const l = x - w / 2,
      r = x + w / 2,
      b = y - h / 2,
      t = y + h / 2,
      f = z + d / 2,
      k = z - d / 2;
    quad([l, t, k], [r, t, k], [r, t, f], [l, t, f], rgb, finish);
    quad([l, b, k], [r, b, k], [r, b, f], [l, b, f], rgb, finish);
    for (const a of [l, r]) quad([a, b, k], [a, t, k], [a, t, f], [a, b, f], rgb, finish);
    for (const a of [f, k]) quad([l, b, a], [l, t, a], [r, t, a], [r, b, a], rgb, finish);
  }
  // Tronco de cone entre dois pontos, com tampas.
  function rod(a: Point, b: Point, r: number, rgb = brass, finish = metal, end = r, n = 8) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      dz = b[2] - a[2];
    const h = Math.hypot(dx, dz),
      len = Math.hypot(h, dy);
    const u = h ? dz / h : 1,
      v = h ? -dx / h : 0;
    const ring = (p: Point, radius: number, i: number): Point => {
      const t = (2 * PI * i) / n,
        c = radius * cos(t),
        s = (radius * sin(t)) / len;
      return [p[0] + u * c + dy * v * s, p[1] + h * s, p[2] + v * c - dy * u * s];
    };
    let l = ring(a, r, 0),
      m = ring(b, end, 0);
    for (let i = 1; i <= n; i++) {
      const p = ring(a, r, i),
        q = ring(b, end, i);
      quad(l, m, q, p, rgb, finish);
      for (const point of [a, l, p, b, m, q]) vertex(point, rgb, finish);
      l = p;
      m = q;
    }
  }
  function disc(x: number, y: number, z: number, radius: number, height: number, rgb = brass, finish = metal, n = 24) {
    rod([x, y, z], [x, y + height, z], radius, rgb, finish, radius, n);
  }

  // A espinha esquerda é a charneira. O aro, a tábua harmónica e o tampo
  // aberto partilham a mesma curva, incluindo a cintura do lado dos agudos.
  const contour = [
    [0.68, 0.84],
    [0.19, 0.84],
    [0.05, 0.82],
    [-0.08, 0.77],
    [-0.22, 0.65],
    [-0.37, 0.46],
    [-0.52, 0.31],
    [-0.68, 0.23],
    [-0.9, 0.19],
    [-1.12, 0.18],
    [-1.29, 0.13],
    [-1.43, 0.02],
    [-1.51, -0.13],
    [-1.54, -0.35],
    [-1.51, -0.55],
    [-1.43, -0.7],
    [-1.33, -0.79],
    [-1.2, -0.84],
  ];
  const lid = (x: number, z: number, h = 0): Point => [
    -0.84 + (x + 0.84) * cos(0.64) - h * sin(0.64),
    1.032 + (x + 0.84) * sin(0.64) + h * cos(0.64),
    z,
  ];
  for (let i = 1; i < contour.length; i++) {
    const [z, x] = contour[i - 1],
      [w, u] = contour[i];
    const left = Math.max(z, -1.2),
      next = Math.max(w, -1.2);
    quad([-0.84, 0.79, left], [x, 0.79, z], [u, 0.79, w], [-0.84, 0.79, next], 0x753615, satin);
    quad([-0.84, 0.69, left], [x, 0.69, z], [u, 0.69, w], [-0.84, 0.69, next], ebony, lacquer);
    quad([x, 0.69, z], [x, 1.02, z], [u, 1.02, w], [u, 0.69, w], ebony, lacquer);
    quad([x, 1.02, z], [x - 0.03, 1.02, z], [u - 0.03, 1.02, w], [u, 1.02, w], brass, metal);
    quad([x - 0.03, 1.02, z], [x - 0.03, 0.79, z], [u - 0.03, 0.79, w], [u - 0.03, 1.02, w], 0x572118, lacquer);
    for (const h of [0, 0.043]) quad(lid(-0.84, left, h), lid(x, z, h), lid(u, w, h), lid(-0.84, next, h), ebony, lacquer);
    quad(lid(x, z), lid(u, w), lid(u, w, 0.043), lid(x, z, 0.043), 0x38212a, lacquer);
    rod(lid(x, z, 0.01), lid(u, w, 0.01), 0.006, brass, metal, 0.006, 5);
  }
  quad(lid(-0.84, 0.68), lid(0.84, 0.68), lid(0.84, 0.68, 0.043), lid(-0.84, 0.68, 0.043), ebony, lacquer);
  box(-0.826, 0.85, -0.26, 0.034, 0.34, 1.88);
  box(0, 0.84, 0.645, 1.68, 0.36, 0.065);
  box(0, 0.7, 0.8, 1.68, 0.09, 0.37);
  box(0, 0.75, 0.797, 1.57, 0.013, 0.35, wine, satin);
  box(0, 0.951, 0.683, 1.6, 0.01, 0.01, brass, metal);
  rod([0.819, 1.016, 0.23], lid(0.58, 0.13), 0.017, 0x231619, lacquer);
  for (let i = 0; i < 48; i++) {
    const x = -0.74 + i * 0.031;
    const z = contour.find(([, u]) => u < x + 0.02)![0] + 0.12;
    rod([x, 0.825, 0.52], [x, 0.825, z], 0.0035, 0xc88c51, metal, 0.0035, 4);
    if (i % 12 === 0) rod([x, 0.845, 0.55], [x, 0.845, z], 0.023);
  }
  for (const [x, z] of [
    [-0.46, -1.23],
    [-0.26, -1.17],
    [-0.06, -1.08],
    [0.43, -0.13],
    [0.61, 0.02],
  ]) {
    disc(x, 0.857, z, 0.072, 0.012, brass, metal, 12);
    disc(x, 0.869, z, 0.052, 0.007, 0x261722, satin, 12);
  }
  rod([-0.75, 0.875, -1.36], [0.01, 0.875, -1.15], 0.024);
  rod([0.03, 0.875, -1.13], [0.15, 0.875, -0.26], 0.024);
  rod([0.14, 0.875, -0.26], [0.71, 0.875, 0.19], 0.024);
  rod([-0.76, 0.866, 0.5], [0.74, 0.866, 0.5], 0.034);
  // Lá a dó, com os intervalos entre si/dó e mi/fá.
  for (let i = 0; i < 52; i++) {
    const x = (i - 25.5) * 0.029;
    box(x, 0.773, 0.845, 0.0278, 0.042, 0.28, 0xffebc7, satin);
    if (i < 51 && i % 7 !== 1 && i % 7 !== 4) box(x + 0.0145, 0.811, 0.791, 0.017, 0.041, 0.177);
  }
  for (const x of [-0.8, 0.8]) box(x, 0.775, 0.82, 0.08, 0.134, 0.332);
  for (const [x, z] of [
    [-0.73, 0.76],
    [0.73, 0.76],
    [-0.37, -1.34],
  ]) {
    disc(x, 0, z, 0.042, 0.064);
    rod([x, 0.059, z], [x, 0.65, z], 0.036, ebony, lacquer, 0.069);
    disc(x, 0.088, z, 0.046, 0.017);
    disc(x, 0.61, z, 0.073, 0.02);
    box(x, 0.668, z, 0.16, 0.09, 0.16);
  }
  for (const side of [-1, 1]) {
    box(side * 0.083, 0.39, 0.66, 0.033, 0.55, 0.045);
    rod([side * 0.09, 0.15, 0.65], [side * 0.22, 0.68, 0.15], 0.011);
  }
  box(0, 0.125, 0.66, 0.24, 0.08, 0.085);
  for (const x of [-0.06, 0, 0.06]) box(x, 0.085, 0.758, 0.042, 0.025, 0.173, brass, metal);

  // Banco estofado ligeiramente desalinhado, galão e botões.
  angle -= 0.12;
  box(0.14, 0.425, 1.39, 0.75, 0.085, 0.38);
  box(0.14, 0.47, 1.39, 0.746, 0.011, 0.384, brass, metal);
  box(0.14, 0.507, 1.39, 0.765, 0.068, 0.39, 0x6a172b, velvet);
  for (const x of [-0.17, 0.45])
    for (const z of [1.25, 1.53]) {
      box(x, 0.22, z, 0.047, 0.39, 0.047);
      disc(x, 0, z, 0.034, 0.042);
    }
  for (let i = -2; i <= 2; i++)
    for (const z of [1.32, 1.46]) disc(0.14 + i * 0.137, 0.54, z, 0.013, 0.005, 0x401020, satin, 8);
  angle = 0;

  // Microfone de fita na forquilha, com cabo largado no chão.
  const mx = 1.29,
    mz = 0.57;
  disc(mx, 0, mz, 0.159, 0.033, ebony);
  disc(mx, 0.033, mz, 0.105, 0.009);
  disc(mx, 0.04, mz, 0.016, 1.19, 0xa6a7a5, metal, 10);
  disc(mx, 0.04, mz, 0.026, 0.55, ebony, metal, 10);
  disc(mx, 0.58, mz, 0.03, 0.046);
  for (const side of [-1, 1]) {
    rod([mx, 1.2, mz], [mx + side * 0.096, 1.24, mz], 0.01);
    rod([mx + side * 0.096, 1.24, mz], [mx + side * 0.096, 1.36, mz], 0.01);
    rod([mx + side * 0.104, 1.35, mz], [mx + side * 0.065, 1.35, mz], 0.022);
  }
  disc(mx, 1.255, mz, 0.068, 0.204, ebony);
  for (let i = -5; i <= 5; i++) disc(mx, 1.35 + i * 0.019, mz, 0.074 - i * i * 0.0005, 0.01, 0xd1bb93, metal, 16);
  box(mx, 1.355, mz + 0.072, 0.014, 0.195, 0.012, brass, metal);
  let last: Point = [mx, 0.008, mz];
  for (let i = 1; i <= 48; i++) {
    const a = i / 48;
    const p: Point = [mx + 0.93 * a + 0.26 * sin(a * PI * 3), 0.007, mz + 0.32 * (1 - cos(a * PI * 3)) - a * a * 2.35];
    rod(last, p, 0.007, 0x140e19, satin, 0.007, 4);
    last = p;
  }
  // Rosa esquecida e pétalas soltas.
  rod([-0.42, 0.012, 1.32], [0.01, 0.025, 1.04], 0.006, 0x506339, satin);
  for (let i = 0; i < 24; i++) {
    const a = i * 2.4,
      r = i < 14 ? 0.012 + i * 0.003 : 0.18 + random() * 0.72;
    const x = -0.42 + r * cos(a),
      z = 1.32 + 0.54 * r * sin(a),
      y = i < 14 ? 0.078 - i * 0.003 : 0.008;
    quad(
      [x - 0.03, y, z],
      [x, y + 0.01, z - 0.022],
      [x + 0.035, y, z],
      [x, y + 0.008, z + 0.023],
      i % 2 ? 0xf12236 : 0xb60823,
    );
  }

  // Estrado curvo, molduras de latão e pequenas luzes de ribalta.
  disc(0, -0.36, -1.32, 3.2, 0.326, 0x45201a, lacquer, 96);
  disc(0, -0.034, -1.32, 3.22, 0.034, 0xb6754f, boards, 96);
  for (const y of [-0.07, -0.3]) disc(0, y, -1.32, 3.213, 0.016, brass, metal, 96);
  function bulb(x: number, y: number, z: number, size: number) {
    vertex([x, y, z], 0xff9a42, size, lights);
  }
  for (let i = -10; i <= 10; i++) {
    const a = i * 0.127,
      x = sin(a) * 3.2,
      z = cos(a) * 3.2 - 1.32;
    rod([x, -0.174, z], [x * 1.008, -0.174, z + 0.025 * cos(a)], 0.029, 0xffcf76, lit);
    bulb(x * 1.013, -0.174, z + 0.042 * cos(a), 0.28);
  }
  box(0, -0.39, 0, 20, 0.06, 14, 0x613326, boards);

  // Veludo plissé. As pregas descem mas abrem ligeiramente junto à bainha.
  const fold = (i: number, y: number): Point => {
    const x = i * 0.042;
    return [x, y, -3.3 + (0.135 + 0.06 * Math.exp(-y)) * sin(14 * x + 0.15 * y) + 0.04 * sin(27 * x) + 0.028 * cos(4 * x)];
  };
  for (let i = -240; i < 240; i++) {
    for (const [b, t] of [
      [-0.36, 0.4],
      [0.4, 2.4],
      [2.4, 8],
    ]) {
      quad(fold(i, b), fold(i + 1, b), fold(i + 1, t), fold(i, t), wine, velvet);
    }
  }
  for (const s of [-1, 1]) {
    const x = s * 2.72;
    box(x, 3, -2.77, 0.68, 7, 0.28, 0x19313a);
    for (let i = -3; i <= 3; i++) box(x + i * 0.092, 3, -2.61, 0.019, 7, 0.041, brass, metal);
    for (let j = -1; j <= 1; j++) {
      const h = 0.46 - 0.13 * Math.abs(j),
        p = x + j * 0.095;
      disc(p, 1.52, -2.5, 0.035, h, 0xffcc87, lit, 10);
      disc(p, 1.31, -2.5, 0.042, 0.22);
      disc(p, 1.52 + h, -2.5, 0.04, 0.027);
    }
    bulb(x, 1.69, -2.42, 1.55);

    // Mesas de café na penumbra, candeeiros de seda e bancos altos.
    for (let i = 0; i < 2; i++) {
      const tx = s * (i ? 2.84 : 1.46),
        tz = i ? 1.27 : 2.44 + s * 0.16;
      disc(tx, -0.36, tz, 0.21, 0.06, ebony);
      disc(tx, -0.3, tz, 0.04, 0.71);
      disc(tx, 0.392, tz, 0.49, 0.038);
      disc(tx, 0.43, tz, 0.495, 0.036, 0x672c1a, tabletop, 40);
      disc(tx, 0.466, tz, 0.099, 0.022);
      disc(tx, 0.48, tz, 0.014, 0.265);
      rod([tx, 0.708, tz], [tx, 0.88, tz], 0.154, 0xff9c46, lit, 0.089, 20);
      disc(tx, 0.706, tz, 0.157, 0.012);
      disc(tx, 0.874, tz, 0.094, 0.009);
      // Uma taça por levantar, com o último gole.
      const gx = tx - 0.26 * s;
      disc(gx, 0.466, tz, 0.059, 0.006, 0xc0a480, metal, 12);
      disc(gx, 0.472, tz, 0.006, 0.094, 0xd7b481, metal, 6);
      rod([gx, 0.565, tz], [gx, 0.609, tz], 0.024, 0x78152b, lacquer, 0.078, 16);
      disc(gx, 0.609, tz, 0.079, 0.004, 0xffd48d, metal, 16);
      disc(gx, 0.613, tz, 0.074, 0.002, 0x5d0d20, lacquer, 16);
      bulb(tx, 0.769, tz + 0.11, 1.09);
      for (const v of [-1, 1]) {
        const bx = tx + v * 0.54,
          bz = tz + 0.3 + s * v * 0.12;
        disc(bx, 0.159, bz, 0.21, 0.082, wine, velvet);
        disc(bx, 0.137, bz, 0.205, 0.026);
        for (let j = 0; j < 4; j++) {
          const a = (PI * j) / 2 + 0.5;
          rod([bx + 0.18 * sin(a), -0.36, bz + 0.18 * cos(a)], [bx + 0.11 * sin(a), 0.14, bz + 0.11 * cos(a)], 0.019, ebony);
        }
      }
    }
  }
  const solid = mesh.length / 7;
  mesh.push(...lights);
  const dust = mesh.length / 7;
  for (let i = 0; i < 740; i++) {
    const y = random() * 3.8;
    vertex([random() * 3.8 - 1.9 - 0.65 * y, y, random() * 3.4 - 1.7 + 0.4 * y], 0xffdfa2, -1 - random(), mesh);
  }
  return { data: new Float32Array(mesh), solid, dust };
}

const vertexSource = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec4 paint;
uniform mat4 vp;
uniform float time, scale, maxPoint;
out vec3 p;
flat out vec4 surface;
void main(){
  p=position;
  surface=paint;
  float seed=-paint.a;
  if(seed>0.){
    float phase=seed*42.;
    p.y=mod(p.y-time*(.025+.015*cos(phase)),3.8);
    p.xz+=.105*vec2(sin(time*.39+phase),cos(time*.28+phase));
  }
  gl_Position=vp*vec4(p,1.);
  gl_PointSize=min(maxPoint,scale*(seed>0. ? .009*seed : paint.a)/gl_Position.w);
}`;

const fragmentSource = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 p;
flat in vec4 surface;
uniform vec3 eye, lamp, axis, tint, lining, bounce;
uniform mat4 shadow;
uniform sampler2DShadow depthMap;
uniform float warmth, glints, focusDistance;
uniform bool points;
out vec4 colour;

float visibility(vec3 q){
  if(any(greaterThan(abs(q.xy-.5),vec2(.497)))) return 0.;
  vec2 d=vec2(.0009,.00045);
  return .25*(texture(depthMap,q+vec3(d,0.))+texture(depthMap,q-vec3(d,0.))
             +texture(depthMap,q+vec3(d.y,-d.x,0.))+texture(depthMap,q+vec3(-d.y,d.x,0.)));
}

void main(){
  vec3 v=eye-p, l=lamp-p;
  float distanceToEye=length(v);
  v/=distanceToEye;
  l=normalize(l);
  vec4 projected=shadow*vec4(p,1.);
  vec3 q=.5+.5*projected.xyz/projected.w;
  float cone=1.-smoothstep(.02,.32,length(q.xy-.5));
  float material=surface.a;
  if(points){
    vec2 uv=gl_PointCoord*2.-1.;
    float r=dot(uv,uv);
    float power=.55*exp(-4.5*r);
    if(material<0.) power=glints*cone*visibility(q)*exp(-3.2*r)*smoothstep(0.,.32,p.y)*(1.-smoothstep(3.2,3.8,p.y));
    colour=vec4(surface.rgb*power*warmth,0.);
    return;
  }
  vec3 n=normalize(cross(dFdx(p),dFdy(p)));
  vec3 refl=reflect(-v,n);
  float ndl=max(0.,dot(n,l));
  q.z-=.00038+.00085*(1.-ndl);
  float spot=cone*visibility(q)*warmth;
  vec3 base=surface.rgb;
  if(material==3. && n.y>.8){
    vec2 plank=p.xz*vec2(.66,6.);
    float row=floor(plank.y);
    plank.x+=row*.41;
    vec2 seam=abs(fract(plank)-.5);
    float grain=sin(plank.y*61.+sin(plank.x*12.+row)*1.6+sin(plank.y*8.));
    base*=.86+.09*sin(row*25.+floor(plank.x)*63.)+.045*grain;
    base*=1.-.44*smoothstep(.455,.5,max(seam.y,.5-7.*(.5-seam.x)));
  }
  vec3 amber=vec3(1.,.72,.44)+.12*tint;
  vec3 cool=vec3(.18,.28,.41)+.29*bounce;
  vec3 rim=normalize(vec3(.64,.37,-.7));
  float edge=pow(1.-clamp(dot(n,v),0.,1.),3.);
  vec3 ambient=vec3(.115,.073,.105)+cool*(.12+.14*n.y+.45*max(0.,dot(n,rim)));
  vec3 c=base*(ambient+amber*spot*(.13+1.13*ndl));
  if(material==3.){
    float contact=exp(-1.6*dot(p.xz,p.xz));
    vec2 piano=mat2(.6749,-.7379,.7379,.6749)*p.xz;
    float foot=min(length(vec2(abs(piano.x)-.73,piano.y-.76)),length(piano-vec2(-.37,-1.34)));
    vec2 stool=mat2(.5817,-.8134,.8134,.5817)*p.xz-vec2(.14,1.39);
    foot=min(foot,length(abs(stool)-vec2(.31,.14)));
    c*=.53+.47*smoothstep(.02,.17,foot);
    c*=.66+.34*smoothstep(.12,.38,length(p.xz-vec2(1.29,.57)));
    c*=1.-.6*contact;
  }
  if(material==4.){
    float folds=pow(max(0.,dot(n,normalize(vec3(-.84,.17,.42)))),2.);
    float pool=1./(1.+.82*pow(abs(abs(p.x)-2.7),2.)+.5*(p.y-1.6)*(p.y-1.6));
    c=base*(ambient+(.11+folds)*amber*(.066+.73*pool)+amber*spot*ndl);
    c+=lining*(.03+.16*folds)*pool+edge*base*.23;
  }
  if(material==1. || material==2. || material==3.){
    bool gold=material==2.;
    vec3 shine=gold ? base : vec3(.54,.56,.63);
    float strip=pow(max(0.,dot(refl,rim)),18.);
    float gloss=pow(max(0.,dot(refl,l)),material==3. ? 19. : 79.);
    c+=shine*(cool*(strip+edge*.63)+amber*gloss*spot)*(material==3. ? .18 : 1.);
    if(gold) c+=base*(.19+.44*abs(refl.y)+.27*edge);
    if(material==1.) c+=vec3(.16,.04,.018)*smoothstep(.4,.96,-refl.z);
  }
  if(material==5.) {
    float fabric=.5+.5*cos(64.*atan(n.z,n.x));
    c=base*(1.15+.16*warmth+.08*fabric-.23*n.y);
    c+=vec3(.22,.15,.07)*(1.-smoothstep(.7,.88,p.y));
  }
  if(material==6.){
    vec2 table=abs(p.x)>2.17 ? vec2(2.84,1.27) : vec2(1.46,2.44+sign(p.x)*.16);
    vec2 delta=vec2(abs(p.x),p.z)-table;
    c+=vec3(.8,.32,.075)*exp(-9.*dot(delta,delta));
  }

  // Distância entre o raio da câmara e o eixo do feixe,
  // limitada pela primeira superfície opaca.
  vec3 delta=eye-lamp;
  vec3 across=v-axis*dot(v,axis);
  float t=clamp(dot(delta,across)/max(.001,dot(across,across)),0.,distanceToEye);
  vec3 nearBeam=delta-t*v;
  float along=dot(nearBeam,axis);
  vec3 off=nearBeam-axis*along;
  float mist=exp(-dot(off,off)/max(.01,.017*along*along))*smoothstep(0.,.75,distanceToEye-t+.3);
  c+=amber*mist*.31*warmth*mix(.19,1.,smoothstep(.0,.44,p.y));
  c*=.93+.07*smoothstep(0.,.25,p.y);
  c+=vec3(.012,.012,.025);
  colour=vec4(c,clamp((abs(distanceToEye-focusDistance)-.8)*.58,.0,1.));
}`;

// A distância ao plano focal fica no alfa. Difusão óptica só fora do palco.
const lens =
  GLSL_HEAD +
  `
void main(){
  vec2 p=pixuv(uv);
  vec4 src=texture(PREV,p);
  vec3 c=src.rgb;
  vec2 d=vec2(1.,.42)*(R.y*.004*src.a+.36)/R;
  vec2 e=vec2(-d.y*R.y/R.x,d.x*R.x/R.y);
  c=.32*c+.17*(texture(PREV,p+d).rgb+texture(PREV,p-d).rgb+texture(PREV,p+e).rgb+texture(PREV,p-e).rgb);
  vec2 q=uv-.5;
  c*=1.08-.98*dot(q,q);
  c+=.015*(hash(gl_FragCoord.xy)-.5);
  o=vec4(post(c,gl_FragCoord.xy),1.);
}`;

const names = [
  "vp",
  "time",
  "scale",
  "maxPoint",
  "eye",
  "lamp",
  "axis",
  "tint",
  "lining",
  "bounce",
  "shadow",
  "depthMap",
  "warmth",
  "glints",
  "focusDistance",
  "points",
] as const;
const fx = ["R", "PIX", "DITHER", "PREV"] as const;

const depthFragment = "#version 300 es\nvoid main(){}";

export default defineScene({
  meta: {
    id: "no-fim-do-baile",
    name: "No fim do baile",
    names: { en: "After the dance" },
    layer: "gl",
    families: ["calm"],
    intensity: 1,
    cost: 2,
    lyrics: "ink",
    tags: ["jazz", "blues", "soul", "fado", "piano", "acoustic", "bossa nova", "noite", "3d"],
    signals: ["energy", "bass", "high", "palette"],
  },
  prewarm(g) {
    prewarmProgram(g, fragmentSource, vertexSource);
    prewarmProgram(g, depthFragment, vertexSource);
    prewarmProgram(g, lens);
  },
  create() {
    const eye = new Float32Array(3),
      view = mat4(),
      projection = mat4(),
      vp = mat4(),
      shadow = mat4();
    let g: WebGL2RenderingContext, env: SceneEnv, vao: WebGLVertexArrayObject, buffer: WebGLBuffer;
    let triangle: WebGLVertexArrayObject;
    let scene: WebGLProgram, post: WebGLProgram, depth: WebGLRenderbuffer, map: WebGLTexture;
    let u: Record<(typeof names)[number], WebGLUniformLocation | null>,
      f: Record<(typeof fx)[number], WebGLUniformLocation | null>;
    let film: Target | null = null;
    let solid = 0,
      dust = 0,
      count = 0,
      energy = 0.3,
      breath = 0.3,
      high = 0.3;

    return {
      init(host) {
        if (!host.gl) throw new Error("sem WebGL2");
        g = host.gl;
        env = host.env;
        scene = cachedProgram(g, fragmentSource, vertexSource);
        u = uniforms(g, scene, names);
        post = cachedProgram(g, lens);
        triangle = sharedTriangle(g);
        f = uniforms(g, post, fx);
        const model = club();
        solid = model.solid;
        dust = model.dust;
        count = model.data.length / 7;
        vao = g.createVertexArray()!;
        g.bindVertexArray(vao);
        buffer = g.createBuffer()!;
        g.bindBuffer(g.ARRAY_BUFFER, buffer);
        g.bufferData(g.ARRAY_BUFFER, model.data, g.STATIC_DRAW);
        g.enableVertexAttribArray(0);
        g.vertexAttribPointer(0, 3, g.FLOAT, false, 28, 0);
        g.enableVertexAttribArray(1);
        g.vertexAttribPointer(1, 4, g.FLOAT, false, 28, 12);
        g.bindBuffer(g.ARRAY_BUFFER, null);

        // A fonte está fixa. Fazemos uma única fotografia de profundidade a partir dela.
        const size = env.lowPower ? 512 : 1024;
        map = g.createTexture()!;
        g.activeTexture(g.TEXTURE0);
        g.bindTexture(g.TEXTURE_2D, map);
        g.texStorage2D(g.TEXTURE_2D, 1, g.DEPTH_COMPONENT24, size, size);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_COMPARE_MODE, g.COMPARE_REF_TO_TEXTURE);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
        const fb = g.createFramebuffer();
        g.bindFramebuffer(g.FRAMEBUFFER, fb);
        g.framebufferTexture2D(g.FRAMEBUFFER, g.DEPTH_ATTACHMENT, g.TEXTURE_2D, map, 0);
        g.drawBuffers([g.NONE]);
        g.readBuffer(g.NONE);
        const caster = cachedProgram(g, depthFragment, vertexSource);
        g.useProgram(caster);
        multiply(shadow, perspective(projection, 1.19, 1, 1.6, 12), lookAt(view, key, focus, up));
        g.uniformMatrix4fv(g.getUniformLocation(caster, "vp"), false, shadow);
        g.viewport(0, 0, size, size);
        g.enable(g.DEPTH_TEST);
        g.clear(g.DEPTH_BUFFER_BIT);
        g.drawArrays(g.TRIANGLES, 0, solid);
        g.disable(g.DEPTH_TEST);
        g.bindFramebuffer(g.FRAMEBUFFER, null);
        g.deleteFramebuffer(fb);
        g.useProgram(scene);
        g.uniform1f(u.maxPoint, g.getParameter(g.ALIASED_POINT_SIZE_RANGE)[1]);
        g.uniformMatrix4fv(u.shadow, false, shadow);
        g.uniform3fv(u.lamp, key);
        g.uniform3f(u.axis, -view[2], -view[6], -view[10]);
        g.uniform1i(u.depthMap, 0);
        g.useProgram(null);
        g.bindTexture(g.TEXTURE_2D, null);
        g.bindVertexArray(null);
        g.viewport(0, 0, g.drawingBufferWidth, g.drawingBufferHeight);
        depth = g.createRenderbuffer()!;
      },
      resize(w, h) {
        if (film) deleteTarget(g, film);
        film = target(g, w, h);
        g.bindFramebuffer(g.FRAMEBUFFER, film.fb);
        g.bindRenderbuffer(g.RENDERBUFFER, depth);
        g.renderbufferStorage(g.RENDERBUFFER, g.DEPTH_COMPONENT24, w, h);
        g.framebufferRenderbuffer(g.FRAMEBUFFER, g.DEPTH_ATTACHMENT, g.RENDERBUFFER, depth);
        g.bindRenderbuffer(g.RENDERBUFFER, null);
        g.bindFramebuffer(g.FRAMEBUFFER, null);
        g.bindTexture(g.TEXTURE_2D, null);
      },
      frame(t, s, { w, h, dt }) {
        if (!film) return;
        energy = damp(energy, s.energy, 2.1, dt);
        breath = damp(breath, s.bass, 1.2, dt);
        high = damp(high, s.high, 4, dt);
        const azimuth = 0.237 * sin(0.126 * t),
          distance = 5.32 + 0.25 * cos(0.15 * t) - 0.19 * breath;
        eye[0] = distance * sin(azimuth);
        eye[1] = 2.61 + 0.49 * sin(0.105 * t + 0.45);
        eye[2] = distance * cos(azimuth);
        const focal = Math.hypot(distance, eye[1] - focus[1]);
        const height = Math.max(3.57, (3.84 * h) / w);
        perspective(projection, 2 * Math.atan(height / 11.4), w / h, 0.12, 24);
        lookAt(view, eye, focus, up);
        multiply(vp, projection, view);
        g.bindFramebuffer(g.FRAMEBUFFER, film.fb);
        g.viewport(0, 0, w, h);
        g.enable(g.DEPTH_TEST);
        g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
        g.useProgram(scene);
        g.bindVertexArray(vao);
        g.activeTexture(g.TEXTURE0);
        g.bindTexture(g.TEXTURE_2D, map);
        g.uniformMatrix4fv(u.vp, false, vp);
        g.uniform1f(u.time, t);
        g.uniform1f(u.scale, (h * 5.7) / height);
        g.uniform3fv(u.eye, eye);
        g.uniform3fv(u.tint, env.colorVecs[0]);
        g.uniform3fv(u.lining, env.colorVecs[1]);
        g.uniform3fv(u.bounce, env.colorVecs[2]);
        g.uniform1f(u.warmth, 0.92 + 0.31 * energy);
        g.uniform1f(u.glints, 0.58 + 0.66 * high);
        g.uniform1f(u.focusDistance, focal);
        g.uniform1i(u.points, 0);
        g.drawArrays(g.TRIANGLES, 0, solid);
        g.uniform1i(u.points, 1);
        g.enable(g.BLEND);
        g.blendFunc(g.ONE, g.ONE);
        g.depthMask(false);
        g.drawArrays(g.POINTS, solid, (env.lowPower ? dust + 185 : count) - solid);
        g.depthMask(true);
        g.blendFunc(g.ONE, g.ZERO);
        g.disable(g.BLEND);
        g.disable(g.DEPTH_TEST);

        g.bindFramebuffer(g.FRAMEBUFFER, null);
        g.useProgram(post);
        g.bindVertexArray(triangle);
        g.bindTexture(g.TEXTURE_2D, film.tex);
        g.uniform1i(f.PREV, 0);
        g.uniform2f(f.R, w, h);
        g.uniform1f(f.PIX, env.fx.pixel ? 6 : 0);
        g.uniform1f(f.DITHER, env.fx.dither ? 1 : 0);
        g.drawArrays(g.TRIANGLES, 0, 3);
        g.bindTexture(g.TEXTURE_2D, null);
        g.bindVertexArray(null);
        g.useProgram(null);
      },
      dispose() {
        if (film) deleteTarget(g, film);
        film = null;
        g.deleteRenderbuffer(depth);
        g.deleteTexture(map);
        g.deleteBuffer(buffer);
        g.deleteVertexArray(vao);
      },
    };
  },
});
