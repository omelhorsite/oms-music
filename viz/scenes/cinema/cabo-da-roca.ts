/** Cabo da Roca. Xilogravura ao poente, vista do mar entre dois cabos. */
import { damp } from "../../lib/ease";
import { cachedProgram, prewarmProgram, uniforms } from "../../lib/gl";
import { lookAt, mat4, multiply, perspective } from "../../lib/math3d";
import { rng } from "../../lib/random";
import { defineScene, type SceneEnv } from "../../lib/scene";
import { GLSL_HEAD } from "../../lib/shader";

type Point = [number, number, number];
const { sin, cos, PI, exp } = Math;
const SKY = 0, SEA = 1, ROCK = 2, GRASS = 3, HOUSE = 4, GULL = 5;

// Um só lote de triângulos para a terra e as aves; uma tira contínua para o mar.
// O atributo de cor guarda a distância à rebentação nos vértices da água.
function landscape() {
  const rand = rng(1643);
  const data: number[] = [];
  function vertex(p: Point, colour: number, kind: number) {
    data.push(...p, (colour >> 16) / 255, ((colour >> 8) & 255) / 255, (colour & 255) / 255, kind);
  }
  function tri(a: Point, b: Point, c: Point, colour: number, kind = HOUSE) {
    vertex(a, colour, kind); vertex(b, colour, kind); vertex(c, colour, kind);
  }
  function quad(a: Point, b: Point, c: Point, d: Point, colour: number, kind = HOUSE) {
    tri(a, b, d, colour, kind); tri(b, c, d, colour, kind);
  }

  tri([-1, -1, 0], [3, -1, 0], [-1, 3, 0], 0, SKY);
  // A linha de água serve também para assentar os escolhos e guiar a espuma.
  const shore = (z: number) => 25 - 45 * exp(-z * z / 410) + 2.4 * sin(.42 * z) + 1.3 * cos(1.3 * z)
    - 19 * exp(-((z - 61) ** 2) / 145) - 48 * exp(-((z + 96) ** 2) / 770);
  let prev: Point[] = [];
  for (let z = -178; z < 104; z += z < -40 ? 2 : 1) {
    const x = shore(z), ledge = rand() * 3;
    const fault = 1.9 * sin(z * .94) + 2.3 * cos(z * .53);
    const h = 31 + Math.min(1, Math.abs(z) / 18) * (2 * cos(z * .21) + 2.6 * sin(z * .1) + rand());
    const row: Point[] = [
      [x, -3, z], [x, 1.4 + rand(), z], [x + ledge + fault * .5, 4 + rand() * 6, z - .7],
      [x + 3 + ledge + fault, 10 + rand() * 9, z - 2.8 + 1.6 * rand()], [x + 4 + ledge + fault, 20 + rand() * 6, z - 1.6],
      [x + 5 + ledge + fault * .38, h - 1 - 2 * rand(), z - .4], [x + 7 + ledge, h - .38, z], [x + 9 + ledge, h, z],
      [55, 31 + 3 * Math.sin(z * .09), z],
    ];
    for (let j = 1; prev.length && j < row.length; j++) {
      const col = j === 8 ? 0x9c8846 : j === 7 ? 0xb78247 : j === 1 ? 0x252339 : 0x95534b;
      quad(prev[j - 1], row[j - 1], row[j], prev[j], col, j >= 7 ? GRASS : ROCK);
    }
    prev = row;
  }

  const stacks: [number, number, number, number][] = [];
  function crag(x: number, z: number, rx: number, rz: number, h: number, lean: number) {
    stacks.push([x, z, rx, rz]);
    let last: Point[] = [];
    for (const k of [0, .37, .84, 1]) {
      const ring: Point[] = [];
      for (let i = 0; i < 10; i++) {
        const a = i * PI / 5, r = (1 - k * .68) * (.8 + .4 * rand());
        ring.push([x + lean * k + rx * r * cos(a), (h + 2) * k * (.8 + .2 * rand()) - 2, z + rz * r * sin(a)]);
      }
      for (let i = 0; i < 10; i++) {
        const j = (i + 1) % 10;
        if (last.length) quad(last[i], last[j], ring[j], ring[i], 0x844741, ROCK);
        if (k === 1) tri(ring[i], ring[j], [x + lean, h, z], 0xa9644c, ROCK);
      }
      last = ring;
    }
  }
  // Esporões distantes, agulhas de granito e pedras soltas à flor da água.
  crag(-37, -223, 72, 48, 38, 19);
  crag(-55, -349, 140, 75, 47, 38);
  crag(-24, -21, 6, 9, 13, 3);
  crag(-31, -17, 3.8, 5, 7, 1);
  crag(-13, 24, 5, 6, 8, 2);
  crag(1, 47, 6, 11, 15, 4);
  for (let i = 0; i < 47; i++) {
    const z = rand() * 112 - 53, r = .55 + rand() ** 2 * 3.1;
    crag(shore(z) - rand() * 16, z, r, r * 1.27, r * (.5 + rand()), r * .4);
  }

  const chalk = 0xffe6c2, tile = 0xce4227, iron = 0x291e31, stone = 0x915e52;
  function box(x: number, y: number, z: number, w: number, h: number, d: number, colour: number, inset = 0) {
    const ring = (a: number, b: number, v: number): Point[] =>
      [[x - a, v, z - b], [x + a, v, z - b], [x + a, v, z + b], [x - a, v, z + b]];
    const base = ring(w / 2, d / 2, y), top = ring(w / 2 - inset, d / 2 - inset, y + h);
    for (let i = 0; i < 4; i++) quad(base[i], base[(i + 1) % 4], top[(i + 1) % 4], top[i], colour);
    quad(top[0], top[1], top[2], top[3], colour);
  }
  function drum(y: number, h: number, r: number, end: number, colour: number) {
    for (let i = 0; i < 16; i++) {
      const a = PI * i / 8, b = PI * (i + 1) / 8;
      quad([r * cos(a), y, r * sin(a)], [r * cos(b), y, r * sin(b)],
        [end * cos(b), y + h, end * sin(b)], [end * cos(a), y + h, end * sin(a)], colour);
    }
  }
  // Muro caiado, casas dos faroleiros, chaminés e telhados de quatro águas.
  box(7, 28, 0, 26, 3.8, 15, stone);
  box(7, 31.8, 0, 26.2, .3, 15.2, chalk);
  for (const [x, z, w] of [[7, 1, 10], [15, -1, 6], [3, -4, 12]]) {
    box(x, 32, z, w, 3.4, 5, chalk);
    box(x, 35.4, z, w + .6, 1.5, 5.6, tile, 2.77);
    box(x + w * .29, 36, z - .4, .74, 1.9, .8, chalk);
    box(x + w * .29, 37.8, z - .4, .93, .24, .99, tile);
    for (let j = 1; j < w; j += 2) {
      box(x - w / 2 + j, 32.7, z + 2.52, .88, 1.8, .12, iron);
      box(x - w / 2 + j, 32.9, z + 2.6, .47, 1.46, .08, 0xffad48);
    }
  }
  box(0, 32, 0, 5.6, 1.2, 5.6, stone);
  box(0, 33, 0, 5, 11, 5, chalk, .61);
  for (let i = 0; i < 3; i++) {
    const y = 34.2 + i * 3.4, offset = 2.41 - i * .19;
    box(0, y, offset, .72, 1.4, .15, iron);
    box(-offset, y, 0, .15, 1.4, .72, iron);
  }
  box(0, 43.6, 0, 4, .65, 4, stone, -.48);
  box(0, 44.25, 0, 5.3, .44, 5.3, chalk);
  drum(44.69, 1.06, 1.79, 1.72, tile);
  drum(45.75, .22, 1.94, 1.94, iron);
  drum(45.97, 1.96, 1.61, 1.61, 0xffdc74);
  drum(47.93, .29, 1.94, 1.94, iron);
  drum(48.22, .72, 1.83, 1.56, tile);
  drum(48.94, .76, 1.56, .54, tile);
  drum(49.7, .31, .54, 0, tile);
  box(0, 49.8, 0, .14, 1.57, .14, iron);
  for (let i = 0; i < 12; i++) {
    const a = PI * i / 6;
    box(1.63 * cos(a), 45.9, 1.63 * sin(a), .12, 2.1, .12, iron);
    const u = i * .42 - 2.31;
    box(u, 44.68, 2.48, .065, 1.06, .065, iron);
    box(-2.48, 44.68, u, .065, 1.06, .065, iron);
  }
  box(0, 45.68, 2.48, 5.1, .1, .1, iron);
  box(-2.48, 45.68, 0, .1, .1, 5.1, iron);

  // Asas articuladas no ombro e no pulso. +Z é a direcção de voo.
  for (let i = 0; i < 9; i++) {
    for (const s of [-1, 1]) {
      tri([0, .09, .46], [s * .12, 0, 0], [0, .05, -.45], 0xefd5b8, GULL + i);
      quad([0, 0, .17], [s * .57, .27, .25], [s * .53, .21, -.13], [0, 0, -.16], 0xe9c5ac, GULL + i);
      tri([s * .57, .27, .25], [s * 1.27, .01, -.23], [s * .53, .21, -.13], 0x493545, GULL + i);
    }
  }
  const seaStart = data.length / 7;

  // Malha mais apertada na zona de rebentação. Cada faixa reutiliza a linha
  // anterior; dois vértices repetidos ligam as tiras sem desenhar diagonais.
  const rows = 130, cols = 129, stride = 7;
  const vertices = new Float32Array(data.length + rows * (cols + 1) * 2 * stride);
  vertices.set(data);
  let cursor = data.length;
  const water = new Float32Array(2 * cols * 3);
  function emit(index: number) {
    vertices[cursor] = water[index];
    vertices[cursor + 2] = water[index + 1];
    vertices[cursor + 3] = water[index + 2];
    vertices[cursor + 6] = SEA;
    cursor += stride;
  }
  for (let j = 0; j <= rows; j++) {
    const z = 84 - j * 1.4 - .003 * Math.max(0, j - 94) ** 4;
    const edge = shore(z);
    const line = (j % 2) * cols * 3, other = (1 - j % 2) * cols * 3;
    const nearby = stacks.filter(([, cz, , rz]) => Math.abs(z - cz) < rz + 14);
    for (let i = 0; i < cols; i++) {
      const x = -24 + (i - 64) * (1.3 + .004 * Math.max(0, -z - 55) + .002 * Math.max(0, Math.abs(i - 64) - 40) ** 3);
      let d = Math.min(14, Math.abs(edge - x));
      for (const [cx, cz, rx, rz] of nearby) {
        if (Math.abs(x - cx) < rx + 14)
          d = Math.min(d, Math.sqrt((x - cx) ** 2 + ((z - cz) * rx / rz) ** 2) - rx);
      }
      water[line + i * 3] = x;
      water[line + i * 3 + 1] = z;
      water[line + i * 3 + 2] = d;
    }
    if (j === 0) continue;
    emit(other);
    for (let i = 0; i < cols; i++) { emit(other + i * 3); emit(line + i * 3); }
    emit(line + (cols - 1) * 3);
  }
  return { vertices, seaStart };
}

const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec4 paint;
uniform mat4 vp;
uniform float T, B;
out vec3 world, ink;
out vec2 uv;
flat out highp int kind;

vec3 fly(vec3 p, float i){
  float t=T*(.235+.011*i)+i*.68+.51;
  vec2 orbit=vec2(cos(t),sin(t));
  vec2 forward=normalize(vec2(-orbit.y,orbit.x*.69));
  float flap=sin(14.*T+i*2.7-abs(p.x)*1.4)*smoothstep(.42,.93,sin(2.1*T+i));
  p.y+=abs(p.x)*.47*flap + p.x*(.27+.11*sin(t*3.));
  p.xz=mat2(forward.y,-forward.x,forward.x,forward.y)*p.xz;
  p.xz+=vec2(-27.-i*2.7,47.-i*5.)+orbit*vec2(23.,16.);
  p.y+=37.+sin(i*4.1)*5.5+2.2*sin(2.*t+i);
  return p;
}
void main(){
  kind=int(paint.w);
  world=position;
  ink=paint.xyz;
  uv=position.xy*.5+.5;
  if(kind==${SKY}){ gl_Position=vec4(position.xy,.999999,1.); return; }
  if(kind==${SEA}){
    float swell=sin(dot(position.xz,vec2(.31,-.23))-T*1.93);
    float chop=sin(dot(position.xz,vec2(.17,.61))-T*2.48);
    world.y=(.46*swell+.21*chop)*(.85+.48*B)*smoothstep(-128.,-48.,position.z);
  }
  if(kind>=${GULL}) world=fly(world,float(kind-${GULL}));
  gl_Position=vp*vec4(world,1.);
}`;

const FRAG = GLSL_HEAD + `
uniform vec3 eye;
uniform mat4 view;
uniform vec2 lens;
uniform float detail;
in vec3 world, ink;
flat in highp int kind;
const vec3 honey=vec3(1.,.69,.32);
const vec3 mist=vec3(.95,.60,.48);

vec3 sky(vec3 ray, vec3 sun) {
  float h=max(ray.y,0.);
  float r=length(sun-ray);
  vec3 dye=textureLod(COVER,vec2(.48,.62),0.).rgb;
  vec3 top=mix(vec3(.12,.22,.35),mix(C1,dye,.25),.18);
  vec3 c=mix(vec3(1.,.685,.405),vec3(.82,.374,.39),smoothstep(.0,.185,h));
  c=mix(c,top,smoothstep(.11,.47,h));
  c+=honey*(.33+.19*E)*exp(-r*5.6);
  // Bancos de nuvens baixos, com a orla inferior em contraluz.
  vec2 p=vec2(ray.x,ray.y)/(h+.15);
  p.x-=T*.006;
  p.y+=.024*sin(p.x*3.+.4);
  vec2 q=p*vec2(1.6,12.);
  float n=.6*noise(q)+.26*noise(q*2.4)+.14*noise(q*6.);
  if(detail>.5) n+=.057*(noise(q*14.)-.5);
  vec3 cloud=mix(mix(vec3(.69,.31,.32),C2,.15),top*.77,smoothstep(.02,.31,h));
  float band=smoothstep(.48,.505,n)*smoothstep(.014,.074,h);
  cloud+=honey*(.45+.22*E)*(1.-smoothstep(.49,.57,n));
  cloud+=.052*step(.61,n);
  c=mix(c,cloud,band*.84);
  float veil=mix(1.,.39,band);
  c+=vec3(1.,.81,.46)*(.64*exp(-r*16.)+.21*exp(-r*6.))*veil;
  return mix(c,vec3(1.,.985,.79),veil*(1.-smoothstep(.045,.047,r)));
}

vec3 ocean(vec3 ray, vec3 sun) {
  float depth=-ray.y;
  vec2 p=world.xz;
  float farSea=1.-smoothstep(.035,.22,depth);
  vec2 q=p*vec2(.145,.72)+vec2(-T*.37,T*.43);
  float a=noise(q);
  float b=noise(q*vec2(3.4,2.1)+vec2(T*.46,a*2.));
  float swell=world.y*.31+a*.58+b*.42;
  vec3 deep=mix(vec3(.055,.175,.235),C3,.12);
  vec3 c=mix(deep,vec3(.145,.417,.438),smoothstep(.19,.83,swell));
  c+=vec3(.12,.13,.115)*smoothstep(.62,.67,swell);
  c=mix(c,mix(vec3(.33,.31,.41),mist,.55*farSea),farSea*.88);
  float streak=abs(normalize(ray.xz).x-sun.x+(b-.5)*(.08+.27*depth));
  float glint=exp(-streak*(14.-depth*8.));
  float broken=smoothstep(.53,.61,.68*a+.32*b+.17*farSea);
  c+=honey*glint*(.27+broken*(.83+.35*H))*(1.-.75*depth);
  c=mix(vec3(.82,.48,.41)+glint*honey*.61,c,smoothstep(.0,.115,depth));
  if(ink.x<12. && depth>.1){
    float d=ink.x+2.7*(a-.5)+1.4*(b-.5);
    float lap=sin(d*1.35+T*2.2+sin(p.y*.54)+world.y*1.8);
    float wash=(1.-smoothstep(.3,8.5,d))*smoothstep(.1,.18,depth);
    c=mix(c,vec3(.37,.68,.63),wash*.69);
    float foam=smoothstep(.62,.76,lap*.26+wash*.56+b*.42+.1*B);
    c=mix(c,vec3(1.,.91,.73),foam*wash);
  }
  return c;
}

vec3 land(vec3 normal, float dist) {
  float light=max(0.,dot(normal,normalize(vec3(-.84,.39,-.37))));
  vec3 c=ink*mix(vec3(.56,.51,.63),vec3(1.16,1.02,.86),light);
  if(kind==${ROCK}){
    // Cortes oblíquos curtas, alinhadas com a fractura da pedra.
    vec2 p=vec2(world.x*.67+world.z,world.y);
    p.x-=p.y*.28;
    float cut=noise(p*vec2(.72,.19));
    float layer=sin(p.x*.57+p.y*2.2+cut*6.);
    float edge=smoothstep(.52,.56,cut+.12*layer);
    float v=.08+light*.64+normal.y*.17+cut*.13+edge*.08;
    c=mix(vec3(.082,.083,.162),ink*1.33,clamp(v,0.,1.));
    c*=.64+.36*smoothstep(.0,9.,world.y);
    c+=.052*step(.89,layer);
    c*=.81+.19*smoothstep(.06,.13,fract(p.x*1.18+.36*cut));
  } else if(kind==${GRASS}){
    float fleck=noise(world.xz*vec2(.56,1.3));
    c=ink*(.55+.45*fleck+.17*step(.61,fleck));
  } else if(kind==${HOUSE}){
    c+=ink*vec3(.17,.155,.095);
    if(world.y>45.96 && world.y<47.94 && ink.g>.71) c=ink;
  } else {
    c*=.44+.56*smoothstep(-.4,.2,normal.y);
  }
  float haze=smoothstep(83.,393.,dist);
  return mix(c,mix(vec3(.59,.36,.43),mist,haze),haze*.94);
}

vec3 lantern(vec3 c, vec3 ray, float dist) {
  vec3 lamp=vec3(0.,46.95,0.)-eye;
  vec3 axis=normalize(vec3(-cos(T*.49),-.026,sin(T*.49)));
  float facing=dot(ray,axis);
  // Ponto de maior aproximação entre o raio de vista e o eixo do feixe.
  float along=(facing*dot(lamp,ray)-dot(lamp,axis))/max(.001,1.-facing*facing);
  vec3 beam=lamp+axis*clamp(along,0.,105.);
  float d=length(beam-ray*dot(ray,beam));
  float width=1.07+.088*clamp(along,0.,86.);
  float cone=(1.-smoothstep(.21*width,width,d))*(1.-smoothstep(0.,86.,along));
  cone*=step(0.,along)*step(dot(ray,beam)-1.,dist);
  float halo=length(lamp-ray*dot(lamp,ray));
  float flash=pow(max(0.,-facing),120.);
  float glow=exp(-halo*.45)*(.68+flash*1.9)*step(length(lamp)-2.5,dist);
  return c+vec3(1.,.78,.41)*(glow+cone*(.41+.2*flash))*(.83+.34*E);
}
void main(){
  vec2 screen=pixuv(kind==${SKY} ? uv : gl_FragCoord.xy/R);
  vec3 ray=normalize(transpose(mat3(view))*vec3((screen-.5)*lens,-1.));
  vec3 sun=normalize(vec3(-.113-.141*smoothstep(.48,1.55,R.x/R.y),.081,-1.));
  vec3 n=normalize(cross(dFdx(world),dFdy(world)));
  vec3 c;
  if(kind==${SKY}) c=sky(ray,sun);
  else if(kind==${SEA}) c=ocean(ray,sun);
  else c=land(n,length(world-eye));
  c=lantern(c,ray,kind==${SKY} ? 1e4 : length(world-eye));
  // Traços de buril e grão fixos no papel.
  vec2 paper=screen*R;
  float hatch=sin((paper.x+paper.y*.47)*1.59);
  c*=1.-.14*step(.67,hatch)*(1.-smoothstep(.09,.49,dot(c,vec3(.33))));
  c*=1.-.39*dot(screen-.5,screen-.5);
  c+=.041*(hash(paper)-.5);
  o=vec4(post(c,gl_FragCoord.xy),1.);
}`;

const names = ["R", "T", "E", "B", "H", "PIX", "DITHER", "C1", "C2", "C3", "COVER", "detail", "eye", "view", "vp", "lens"] as const;

export default defineScene({
  meta: {
    id: "cabo-da-roca", name: "Cabo da Roca", layer: "gl", families: ["calm"],
    tags: ["indie", "fado", "acoustic", "folk", "acústico", "saudade", "mar", "natureza", "3d"],
    intensity: 1, cost: 2,
    signals: ["energy", "bass", "high", "palette", "cover"], lyrics: "ink",
  },
  prewarm(gl) { prewarmProgram(gl, FRAG, VERT); },
  create() {
    let gl: WebGL2RenderingContext, env: SceneEnv, prog: WebGLProgram;
    let u: Record<(typeof names)[number], WebGLUniformLocation | null>;
    let vao: WebGLVertexArrayObject, buf: WebGLBuffer, sea: number, count: number;
    let energy = .38, bass = .3, high = .2;
    const eye = new Float32Array(3), at = new Float32Array(3), up = new Float32Array([0, 1, 0]);
    const view = mat4(), projection = mat4(), vp = mat4();
    return {
      init(host) {
        if (!host.gl) throw new Error("sem WebGL2");
        gl = host.gl;
        env = host.env;
        prog = cachedProgram(gl, FRAG, VERT);
        u = uniforms(gl, prog, names);
        const mesh = landscape();
        count = mesh.vertices.length / 7;
        sea = mesh.seaStart;
        vao = gl.createVertexArray()!;
        buf = gl.createBuffer()!;
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
        gl.bindVertexArray(null);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
      },
      frame(t, s, f) {
        const dt = env.reduceMotion ? 0 : f.dt;
        energy = damp(energy, s.energy, 1.3, dt);
        bass = damp(bass, s.bass, 2.1, dt);
        high = damp(high, s.high, 4, dt);
        const aspect = f.w / f.h, wide = Math.min(1, aspect);
        const span = Math.max(.79, .584 / wide);
        eye[0] = -13 - 3 * wide - (3 + 6 * wide) * cos(t * .084);
        eye[1] = 33 + 6 * sin(t * .097 - .7);
        eye[2] = 95 - 18 * sin(t * .084);
        at[0] = -6 - 10 * wide;
        at[1] = 25.7 + 1.6 * sin(t * .074);
        lookAt(view, eye, at, up);
        perspective(projection, 2 * Math.atan(span * .5), aspect, .8, 1000);
        multiply(vp, projection, view);
        gl.viewport(0, 0, f.w, f.h);
        gl.useProgram(prog);
        gl.bindVertexArray(vao);
        gl.uniformMatrix4fv(u.view, false, view);
        gl.uniformMatrix4fv(u.vp, false, vp);
        gl.uniform3fv(u.eye, eye);
        gl.uniform2f(u.lens, span * aspect, span);
        gl.uniform2f(u.R, f.w, f.h);
        gl.uniform1f(u.T, t);
        gl.uniform1f(u.E, energy);
        gl.uniform1f(u.B, bass);
        gl.uniform1f(u.H, high);
        gl.uniform1f(u.PIX, env.fx.pixel ? 6 : 0);
        gl.uniform1f(u.DITHER, env.fx.dither ? 1 : 0);
        gl.uniform1f(u.detail, env.lowPower ? 0 : 1);
        gl.uniform3fv(u.C1, env.colorVecs[0]);
        gl.uniform3fv(u.C2, env.colorVecs[1]);
        gl.uniform3fv(u.C3, env.colorVecs[2]);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, env.coverTex);
        gl.uniform1i(u.COVER, 0);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        gl.drawArrays(gl.TRIANGLES, 3, sea - 3);
        gl.drawArrays(gl.TRIANGLE_STRIP, sea, count - sea);
        gl.depthFunc(gl.LEQUAL);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.depthFunc(gl.LESS);
        gl.disable(gl.DEPTH_TEST);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.bindVertexArray(null);
        gl.useProgram(null);
      },
      dispose() {
        gl.deleteBuffer(buf);
        gl.deleteVertexArray(vao);
      },
    };
  },
});
