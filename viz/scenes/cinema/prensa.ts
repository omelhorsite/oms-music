/** Prensa rotativa. A mesma chapa que passa no cilindro deixa a marca no papel. */
import { damp } from "../../lib/ease";
import { cachedProgram, prewarmProgram, uniforms } from "../../lib/gl";
import { lookAt, mat4, multiply, perspective } from "../../lib/math3d";
import { defineScene, type SceneEnv } from "../../lib/scene";
import { GLSL_HEAD } from "../../lib/shader";

const TAU = 2 * Math.PI;
const STEEL = 0, IRON = 1, RED = 2, BRASS = 3, PAPER = 4, PLATE = 5;
type Point = [number, number, number];
type Profile = [number, number][];

const vert = `#version 300 es
precision highp float;
layout(location=0) in vec3 point;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 axle;
layout(location=3) in vec3 surface;
uniform mat4 vp;
uniform float feed;
out vec3 pos, norm;
out vec2 uv;
flat out highp int kind;
void main(){
  float a=feed*axle.z;
  mat2 spin=mat2(cos(a),sin(a),-sin(a),cos(a));
  pos=vec3(point.x,axle.xy+spin*point.yz);
  norm=vec3(normal.x,spin*normal.yz);
  kind=int(surface.z);
  uv=surface.xy;
  if(kind==4) uv.y-=feed;
  gl_Position=vp*vec4(pos,1.);
}`;

const frag = GLSL_HEAD + `
in vec3 pos, norm;
flat in highp int kind;
uniform vec3 eye;
uniform float light;

float grain(vec2 p){
  vec3 v=fract(p.xyx*vec3(.1031,.1030,.0973));
  v+=dot(v,v.yzx+33.33);
  return fract((v.x+v.y)*v.z)-.5;
}
float edge(float d){
  float w=max(.001,fwidth(d)*.55);
  return 1.-smoothstep(-w,w,d);
}

// Duas tintas em sobreimpressão. Uma volta dá duas estampas.
vec3 printInk(vec2 st,vec3 red,vec3 base){
  float x=st.x+.54, y=fract(st.y/3.14159265)*3.14159265-1.57;
  vec3 black=vec3(.062,.052,.045)+C2*.035;
  float bar=y+.57*x;
  float disk=edge(length(vec2(x+.13,y+.19))-.81);
  float mask=edge(abs(x)-.94)*edge(abs(y)-1.44);
  float cut=edge(abs(bar-.14)-.21);
  float block=edge(max(abs(bar-.68)-.18,abs(x-.27)-.54));
  float hatch=edge(abs(fract(bar*7.)-.5)-.25)*edge(abs(bar+1.02)-.28);
  float dots=edge(length(fract(vec2(st.x,y)*22.)-.5)-.29);
  vec3 ink=mix(base,red,mask*disk);
  ink=mix(ink,black,mask*max(max(cut,block),hatch));
  ink=mix(ink,black,mask*dots*edge(abs(bar-1.12)-.39));
  // Filete e marcas de corte nas duas fitas estreitas.
  if(abs(x)>1.02){
    float side=abs(x)-1.34;
    float stripe=edge(abs(fract((y+side)*2.54648)-.5)-.26);
    ink=mix(base,x>0.?red:black,edge(abs(side)-.23));
    ink=mix(ink,x>0.?black:red,stripe*edge(abs(side)-.145));
    ink=mix(ink,base,edge(abs(side-.195)-.012));
  }
  return ink;
}
void main(){
  vec2 screen=gl_FragCoord.xy/R;
  vec2 offset=(pixuv(screen)-screen)*R;
  vec2 st=uv+dFdx(uv)*offset.x+dFdy(uv)*offset.y;
  vec3 n=normalize(norm), v=normalize(eye-pos), r=reflect(-v,n);
  vec3 red=vec3(.94,.105,.044)+.09*(C1-.5);
  vec3 key=vec3(1.,.92,.79)+.1*(C3-.5);
  float dust=grain(floor(st*vec2(220.,165.)));
  dust*=1.-smoothstep(.004,.012,max(fwidth(st.x),fwidth(st.y)));
  float diff=max(0.,dot(n,normalize(vec3(.48,.84,.38))));
  float shade=.21+.79*smoothstep(-2.,.65,pos.z);
  shade*=.35+.65*smoothstep(-2.68,-1.92,pos.x);
  shade*=.44+.56*smoothstep(-2.8,-1.62,pos.y);
  vec3 c;
  if(kind==4){
    vec3 stock=vec3(1.,.91,.73)+.08*(C3-.5);
    c=printInk(st,red,stock);
    if(pos.z<0.) c=stock;
    // Sombra do tambor e da flange na saída da folha.
    float occlusion=.22+.78*smoothstep(.15,1.52,pos.z-.18*pos.x);
    occlusion*=.7+.3*smoothstep(0.,.32,1.18-pos.x+.42*(pos.z-1.45));
    float pulp=grain(floor(st*vec2(186.,44.)));
    c=(c*(.5+.61*diff)+.07*dust+.044*pulp)*occlusion;
  }else{
    vec3 metal=vec3(.48,.46,.41);
    if(kind==1) metal=vec3(.105,.108,.107);
    if(kind==2) metal=red;
    if(kind==3) metal=vec3(.77,.48,.21);
    if(kind==5){
      vec3 plate=printInk(st,red,vec3(.42,.036,.018));
      metal=plate+vec3(.075,.012,.008);
    }
    // Reflexos compridos das clarabóias no aço torneado e no esmalte.
    float strip=abs(dot(r,normalize(vec3(.08,.72,-.69)))-.15);
    float sky=.53*smoothstep(.32,.85,r.y)+.78*(1.-smoothstep(.035,.16,strip));
    float rim=pow(1.-clamp(dot(n,v),0.,1.),4.);
    float silver=kind==0||kind==3?1.:.32;
    float polish=grain(vec2(floor(st.x*365.),1.));
    float scratch=grain(floor(st*vec2(219.,12.)));
    c=metal*(.26+.73*diff+.1*dust+.11*polish);
    c+=key*(.16+.84*silver)*sky*(.78+.22*scratch+.13*polish);
    c+=(vec3(.26,.31,.34)+.24*C2)*rim;
    c+=red*.21*max(0.,-n.y)*smoothstep(-.4,.5,pos.z);
    // A roda tapa parte do clarão sobre o mancal. Os dentes destacados
    // contra o fundo recebem a luz rasante do lado da janela.
    float flank=smoothstep(1.63,1.9,pos.x);
    float contact=1.-.49*(1.-smoothstep(.11,.16,abs(pos.x-1.48)))*(1.-smoothstep(.25,1.25,abs(pos.z)));
    c*=shade*contact;
    c+=key*flank*.17*pow(max(0.,dot(n,normalize(vec3(.32,.54,-.85)))),3.);
  }
  vec2 q=screen-.5;
  c*=light*(1.-.94*dot(q,q));
  c+=grain(floor(gl_FragCoord.xy))*.028;
  o=vec4(post(c,gl_FragCoord.xy),1.);
}`;

function buildPress(lowPower: boolean) {
  const vertices: number[] = [], indices: number[] = [];
  let cy = 0, cz = 0, rate = 0;
  const sides = lowPower ? 40 : 72;
  function vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, mat: number) {
    vertices.push(x, y, z, nx, ny, nz, cy, cz, rate, u, v, mat);
  }
  function quad(i: number) {
    indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
  }

  // Perfil de torno (x, raio). Duplicar as arestas para vincar os chanfros.
  function turn(mat: number, profile: Profile, count = sides, oy = 0, oz = 0) {
    for (let k = 1; k < profile.length; k++) {
      const [x0, r0] = profile[k - 1], [x1, r1] = profile[k];
      const nx = r0 - r1, nr = x1 - x0;
      for (let i = 0; i <= count; i++) {
        const a = i * TAU / count, c = Math.cos(a), s = Math.sin(a);
        if (i < count) quad(vertices.length / 12);
        vertex(x0, oy + r0 * c, oz + r0 * s, nx, nr * c, nr * s, mat === PLATE ? x0 : x0 + r0, Math.PI - a, mat);
        vertex(x1, oy + r1 * c, oz + r1 * s, nx, nr * c, nr * s, mat === PLATE ? x1 : x1 + r1, Math.PI - a, mat);
      }
    }
  }

  // Prismas trapezoidais em coordenadas locais de cada dente ou raio.
  function prism(a: number, inner: number, outer: number, base: number, tip: number, back: number, front: number, mat: number) {
    const c = Math.cos(a), s = Math.sin(a);
    const point = (x: number, r: number, w: number): Point => [x, c * r - s * w, s * r + c * w];
    function face(p: Point, q: Point, r: Point, t: Point, nx: number, ny: number, nz: number) {
      quad(vertices.length / 12);
      for (const [x, y, z] of [p, q, r, t]) vertex(x, y, z, nx, ny * c - nz * s, ny * s + nz * c, y, z, mat);
    }
    const l = point(back, inner, -base), h = point(back, inner, base);
    const u = point(back, outer, -tip), v = point(back, outer, tip);
    const L = point(front, inner, -base), H = point(front, inner, base);
    const U = point(front, outer, -tip), V = point(front, outer, tip);
    const slope = (base - tip) / (outer - inner);
    face(L, H, U, V, 1, 0, 0);
    face(l, L, u, U, 0, slope, -1);
    face(h, H, v, V, 0, slope, 1);
    face(u, U, v, V, 0, 1, 0);
  }

  function wheel(radius: number, teeth: number, phase: number) {
    const root = radius - .076, rim = root - .15;
    turn(STEEL, [[1.63, rim], [1.63, root], [1.88, root], [1.9, root - .02], [1.9, rim + .02], [1.88, rim], [1.63, rim]]);
    for (let i = 0; i < teeth; i++) prism(phase + TAU * i / teeth, root - .006, radius + .064, .084, .046, 1.65, 1.885, STEEL);
    for (let i = 0; i < 6; i++) {
      const a = phase + TAU * i / 6;
      prism(a, .19, rim + .012, .094, .066, 1.68, 1.85, IRON);
      if (!lowPower) prism(a, .23, rim + .005, .044, .029, 1.85, 1.862, STEEL);
    }
    turn(STEEL, [[1.57, .25], [1.91, .25], [1.94, .22], [1.94, 0]], 36);
    turn(BRASS, [[1.94, .185], [1.974, .175], [1.974, .1]], 32);
    turn(IRON, [[1.94, .12], [2.04, .12], [2.06, .1], [2.06, 0]], 6);
  }

  function drum(y: number, radius: number, direction: number, mat: number) {
    cy = y;
    rate = direction / radius;
    const r = radius - .006;
    turn(mat, [[-2.38, r], [1.27, r]]);
    turn(IRON, [[1.27, r], [1.36, r - .055], [1.36, 0]]);
    turn(STEEL, [[1.22, r + .003], [1.29, r + .003], [1.32, r - .027], [1.32, r - .072]]);
    turn(STEEL, [[1.35, r * .68], [1.39, r * .68], [1.42, r * .65], [1.42, .19]]);
    turn(BRASS, [[1.41, .2], [1.49, .2], [1.49, .16]]);
    turn(IRON, [[1.42, .16], [1.8, .16]], 24);
    for (let i = 0; i < 8; i++) {
      const a = i * TAU / 8;
      turn(STEEL, [[1.36, .053], [1.4, .053], [1.41, .047], [1.41, 0]], 6, r * .82 * Math.cos(a), r * .82 * Math.sin(a));
    }
    for (const x of [-2.26, -1.576, .495, 1.18]) {
      turn(STEEL, [[x - .026, r + .002], [x + .026, r + .002]]);
    }
    const teeth = Math.round(24 * radius);
    wheel(radius, teeth, direction > 0 ? Math.PI / teeth : 0);
  }
  drum(1, 1, -1, PLATE);
  drum(-1, 1, 1, IRON);
  drum(2.5, .5, 1, RED);

  // Montantes de ferro fundido, calhas laterais e travessas da mesa.
  rate = 0;
  for (const x of [-2.64, 1.48]) {
    cy = -6;
    cz = 0;
    prism(0, 0, 12, .62, .62, x, x + .12, IRON);
    cz = .52;
    prism(0, 0, 12, .042, .042, x + .12, x + .14, STEEL);
    for (const y of [-1, 1, 2.5]) {
      cy = y;
      cz = 0;
      turn(IRON, [[x - .07, .42], [x + .13, .42], [x + .14, .39], [x + .14, .17]], 32);
      if (x < 0) turn(STEEL, [[x + .14, .26], [-2.37, .26]], 24);
    }
  }
  // Braço esquerdo do guia, aparafusado ao montante.
  cy = -.44;
  cz = 0;
  prism(Math.PI / 2, .14, 1.52, .26, .19, -2.56, -2.43, RED);
  cz = 1.52;
  turn(STEEL, [[-2.55, .18], [-2.39, .18]], 24);
  cy = -2.7;
  cz = -.4;
  prism(0, 0, .62, 1.68, 1.68, -3.2, 1.67, IRON);
  cz = 1.28;
  prism(0, .13, .52, .03, .03, -3.2, 1.67, RED);
  cy = -6;
  for (const x of [-3.15, 1.13, 2.7, 4.7]) {
    cz = -2.2;
    prism(0, 0, 12, .31, .31, x, x + .35, IRON);
    cz = -1.88;
    prism(0, 0, 12, .04, .04, x + .04, x + .1, STEEL);
  }
  // Bobinas na sombra do chassis.
  cz = -2.8;
  for (const y of [-3.9, -1.35, 1.35, 3.9]) {
    cy = y;
    turn(IRON, [[-7, 1.14], [6, 1.14]], 28);
    turn(RED, [[-5, 1.15], [-3, 1.15]], 28);
  }

  // Rolo de saída. A coordenada longitudinal é o comprimento de arco,
  // para a estampa não se esticar na curva nem patinar no metal.
  const guide = .44, start = 1.52;
  cy = -guide; cz = start; rate = 1 / guide;
  turn(IRON, [[-2.4, guide - .008], [1.21, guide - .008], [1.21, 0]]);
  turn(STEEL, [[1.18, guide], [1.24, guide], [1.27, guide - .03], [1.27, .1]]);
  turn(BRASS, [[1.26, .17], [1.32, .17], [1.32, 0]], 24);
  turn(IRON, [[1.32, .1], [1.42, .1], [1.42, 0]], 6);
  cy = cz = rate = 0;
  for (const [left, right] of [[-2.17, -1.62], [-1.53, .45], [.54, 1.09]]) {
    const line = (y: number, z: number, a: number, length: number, last = false) => {
      if (!last) quad(vertices.length / 12);
      for (const x of [left, right]) vertex(x, y, z, 0, Math.cos(a), Math.sin(a), x, length, PAPER);
    };
    line(0, -6, 0, -6);
    const bend = 1.29, steps = lowPower ? 10 : 20;
    for (let i = 0; i <= steps; i++) {
      const a = bend * i / steps;
      line(guide * (Math.cos(a) - 1), start + guide * Math.sin(a), a, start + guide * a);
    }
    line(guide * (Math.cos(bend) - 1) - 7 * Math.sin(bend), start + guide * Math.sin(bend) + 7 * Math.cos(bend), bend, start + guide * bend + 7, true);
  }
  return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices) };
}

const names = ["vp", "eye", "feed", "light", "C1", "C2", "C3", "R", "PIX", "DITHER"] as const;

export default defineScene({
  meta: {
    id: "prensa", name: "Prensa rotativa", names: { en: "Rotary press" },
    families: ["electronic", "chaos"], tags: ["industrial", "rock", "metal", "techno", "3d"],
    layer: "gl", cost: 2, intensity: 4, lyrics: "ink",
    signals: ["beat", "bar", "bass", "energy", "drop", "palette"],
  },
  prewarm(gl) { prewarmProgram(gl, frag, vert); },
  create() {
    let gl: WebGL2RenderingContext, env: SceneEnv, program: WebGLProgram;
    let vao: WebGLVertexArrayObject, vbo: WebGLBuffer, ibo: WebGLBuffer;
    let loc: Record<(typeof names)[number], WebGLUniformLocation | null>;
    const eye = new Float32Array(3), at = new Float32Array(3), up = new Float32Array([-.15, 1, 0]);
    const background = new Float32Array([.048, .042, .039, 1]);
    const vp = mat4(), projection = mat4(), view = mat4();
    let count = 0, feed = .48, speed = 1, pressure = 0;
    return {
      init(host) {
        if (!host.gl) throw new Error("Prensa requer WebGL2");
        gl = host.gl;
        env = host.env;
        program = cachedProgram(gl, frag, vert);
        loc = uniforms(gl, program, names);
        const mesh = buildPress(env.lowPower || env.tier === 1);
        count = mesh.indices.length;
        vao = gl.createVertexArray()!;
        gl.bindVertexArray(vao);
        vbo = gl.createBuffer()!;
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
        for (let i = 0; i < 4; i++) {
          gl.enableVertexAttribArray(i);
          gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 48, 12 * i);
        }
        ibo = gl.createBuffer()!;
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
        gl.bindVertexArray(null);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
      },
      frame(t, s, f) {
        const dt = env.reduceMotion ? 0 : f.dt;
        // Uma estampa por compasso. A inércia do volante absorve ataques
        // e corrige a fase aos poucos quando a análise chega a meio.
        pressure = damp(pressure, .38 * s.bass + .42 * s.beat + .6 * s.drop, 7, dt);
        const sync = s.real ? Math.sin(TAU * s.bar - 2 * feed) : 0;
        const tempo = s.real ? (s.bpm || 120) * Math.PI / 240 : .68;
        speed = damp(speed, tempo * (.85 + .15 * s.energy + .2 * pressure + .32 * sync), 6, dt);
        // Ao fim de 11 voltas do tambor o guia completou exactamente 25.
        feed = (feed + speed * dt) % (TAU * 11);
        const aspect = f.w / f.h, portrait = Math.max(0, 1 - aspect);
        const angle = .62 + .12 * Math.sin(.19 * t);
        at[0] = .29 + .59 * portrait + .12 * Math.sin(.25 * t);
        at[1] = .19 + .15 * Math.sin(.21 * t);
        at[2] = .67;
        eye[0] = at[0] + 7 * Math.sin(angle);
        eye[1] = at[1] + 2.26 + .43 * Math.cos(.17 * t);
        eye[2] = at[2] + 7 * Math.cos(angle);
        perspective(projection, .49 + .77 * portrait, aspect, .2, 24);
        lookAt(view, eye, at, up);
        multiply(vp, projection, view);
        gl.useProgram(program);
        gl.bindVertexArray(vao);
        gl.viewport(0, 0, f.w, f.h);
        gl.enable(gl.DEPTH_TEST);
        gl.clearBufferfv(gl.COLOR, 0, background);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.uniformMatrix4fv(loc.vp, false, vp);
        gl.uniform3fv(loc.eye, eye);
        gl.uniform1f(loc.feed, feed);
        gl.uniform1f(loc.light, 1.02 + .21 * pressure);
        gl.uniform3fv(loc.C1, env.colorVecs[0]);
        gl.uniform3fv(loc.C2, env.colorVecs[1]);
        gl.uniform3fv(loc.C3, env.colorVecs[2]);
        gl.uniform2f(loc.R, f.w, f.h);
        gl.uniform1f(loc.PIX, env.fx.pixel ? 6 : 0);
        gl.uniform1f(loc.DITHER, env.fx.dither ? 1 : 0);
        gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
        gl.disable(gl.DEPTH_TEST);
        gl.bindVertexArray(null);
        gl.useProgram(null);
      },
      dispose() {
        gl.deleteBuffer(vbo);
        gl.deleteBuffer(ibo);
        gl.deleteVertexArray(vao);
      },
    };
  },
});
