/** Salão de baile depois da meia-noite. O mesmo mosaico reflecte o salão e espalha os dois focos. */
import { geoScene, HEAD } from "../geometria/_lib";

export default geoScene({
  id: "globo-de-espelhos",
  name: "Globo de espelhos",
  names: { en: "Mirror ball" },
  families: ["electronic", "retro"],
  tags: ["disco", "funk", "pop", "house", "groove", "dance", "3d"],
  intensity: 3,
  cost: 2,
  signals: ["energy", "bass", "beat", "bar", "section", "drop", "cover", "palette"],
  lyrics: "ink",
  artwork: "own",
}, HEAD + `
const float radius = .91;
const vec3 amber = vec3(1.,.51,.19);
const vec3 brass = vec3(.83,.46,.18);
const vec3 key = normalize(vec3(-.821,.374,.431));
const vec3 rim = normalize(vec3(.755,.352,-.553));
vec3 honey, ice;
float spin;

float sq(float x){ return x*x; }
float line(float d,float w){ return 1.-smoothstep(w,w+.012,abs(d)); }

// Intersecção a partir de dentro, também para os raios que saem dos espelhos.
float room(vec3 eye,vec3 ray){
  vec3 wall = mix(vec3(-6.,-3.,-6.),vec3(6.,2.4,6.),step(vec3(0.),ray));
  vec3 d = abs(wall-eye)/max(abs(ray),vec3(.00001));
  return min(d.x,min(d.y,d.z));
}

float across(vec3 p){ return abs(p.x)>abs(p.z) ? p.z : p.x; }

// Apliques de latão e vidro canelado em painéis de nogueira entre reposteiros.
vec3 wallColour(vec3 p){
  float x = across(p), y = p.y;
  float u = mod(x,4.)-2., a = abs(u);
  float v = y+.53;
  float light = 1./(1.+6.*u*u+1.6*v*v);
  vec3 c;
  if(a<.68 || y< -2.83 || y>2.14){
    float grain = sin(113.*x+3.*sin(18.*x+.9*y)+sin(3.*y+x));
    c = vec3(.17,.067,.034)*(.9+.12*grain+.13*sin(39.*x));
    c *= .73+1.5*light;
    float arch = length(vec2(u,max(0.,v-1.11)));
    c += brass*(.26*line(a-.64,.014)+.39*line(arch-.51,.013)+.22*line(arch-.45,.005));
    if(a<.19 && abs(v)<.59){
      float shell = max(a/.15,(abs(v)-.29)/.14);
      c = brass*(.52+.5*cos(u*34.));
      if(shell<1.) c = vec3(2.6,1.52,.62)*(1.-.39*shell+.12*sin(148.*u));
      c *= 1.-.53*line(abs(v)-.31,.016);
    }
  } else {
    float fold = 22.*u + .8*sin(8.*u+.45*y)+.55*sin(2.*u-y);
    float velvet = .14+.86*sq(.5+.5*cos(fold));
    c = mix(vec3(.39,.052,.045),C1*.36,.22)*velvet;
    c *= .35+.65*smoothstep(-2.87,-1.,y);
    c += amber*.12*sq(velvet)*light;
  }
  c += brass*(.55*line(y-2.16,.025)+.29*line(y-2.27,.011)+.34*line(y+2.86,.02));
  c += amber*(.16*light+.48/(1.+31.*u*u+14.*v*v));
  return c;
}

// Parquê de cinco tacos alternados e reflexos compridos no verniz.
vec3 parquet(vec3 p,vec3 ray){
  vec2 q = rot(.7854)*p.xz*1.35;
  vec2 block = floor(q), f = fract(q);
  if(mod(block.x+block.y,2.)>0.) f=f.yx;
  float plank = hash(block+floor(f.y*5.)*17.53);
  float grain = sin(85.*f.y+sin(f.x*6.+plank*9.)+sin(f.y*36.));
  float edge = min(min(f.x,1.-f.x),.2*min(fract(f.y*5.),1.-fract(f.y*5.)));
  float finish = (.63+.49*plank+.052*grain)*(.73+.27*smoothstep(0.,.019,edge));
  vec3 refl = reflect(ray,vec3(0.,1.,0.));
  vec3 w = p+room(p,refl)*refl;
  float x = mod(across(w),4.)-2.;
  float strip = 1./(1.+sq(3.2*x)+sq(.86*(w.y+.53)));
  return (vec3(.17,.069,.032)+amber*strip*.65+ice*.09/(1.+sq(p.x)))*finish;
}

// A latitude determina quantos espelhos cabem em cada fiada. A normal é
// constante no interior de cada peça, com um pequeno desvio de assentamento.
vec3 facet(vec3 n,out vec2 local,out float silver){
  float row = asin(clamp(n.y,-1.,1.))*32./PI;
  float lat = (floor(row)+.5)*PI/32.;
  float count = max(3.,floor(64.*cos(lat)+.5));
  float lon0 = atan(n.z,abs(n.x)<.000001 ? .000001 : n.x);
  float col = (lon0+spin)*count/TAU+.5*mod(floor(row),2.);
  local = fract(vec2(col,row))-.5;
  silver = hash(vec2(mod(floor(col),count),floor(row)));
  float lon = (floor(col)+.5-.5*mod(floor(row),2.))*TAU/count-spin;
  lon += .018*(silver-.5);
  lat += .017*(fract(7.7*silver)-.5);
  return vec3(cos(lat)*cos(lon),sin(lat),cos(lat)*sin(lon));
}

// Seguir o caminho inverso da luz até à peça que a poderia reflectir para p.
// Uma correcção de paralaxe basta à distância das paredes.
float spill(vec3 p,vec3 lamp){
  vec3 h = lamp+normalize(p);
  float facing = length(h);
  if(facing<.24) return 0.;
  h = normalize(lamp+normalize(p-radius*h/facing));
  vec2 cell; float silver;
  vec3 n = facet(h,cell,silver);
  vec3 d = reflect(-lamp,n)-normalize(p-radius*n);
  float r = dot(d,d);
  return smoothstep(.24,.91,facing)*(.21+.79*silver)*(1.95*exp(-2440.*r)+.32*exp(-365.*r));
}

vec3 ballroom(vec3 p,vec3 ray){
  vec3 c;
  if(p.y< -2.999) c = parquet(p,ray);
  else if(p.y>2.399){
    float rib = min(abs(mod(p.x,2.)-1.),abs(mod(p.z,2.)-1.));
    c = vec3(.085,.04,.031)+.18*brass*line(rib-.11,.016);
  } else c = wallColour(p);
  vec3 spots = honey*spill(p,key);
  if(Q>1.) spots += ice*.72*spill(p,rim);
  return c+spots*(.59+.42*PK+.16*B)*(.53+c);
}

vec3 mirrors(vec3 p,vec3 ray){
  vec2 cell; float silver;
  vec3 n = facet(p/radius,cell,silver);
  vec3 r = reflect(ray,n);
  vec3 w = p+room(p,r)*r;
  vec3 c = wallColour(w);
  if(w.y< -2.999) c = parquet(w,r);
  if(w.y>2.399) c = mix(vec3(.07,.1,.15),ice,.25+.2*sin(w.x*4.));
  // A cor da capa, repartida pelos espelhos.
  c += .37*textureLod(COVER,.5+.49*r.xy,0.).rgb;
  c += mix(honey,ice,.5+.5*r.x)*(.09+.26*sq(r.y));
  c *= .29+1.38*silver;
  float a = max(0.,1.-dot(r,key)), b = max(0.,1.-dot(r,rim));
  c += honey*(4.*exp(-61.*a)+.62*exp(-6.*a));
  c += ice*(3.7*exp(-69.*b)+.69*exp(-4.*b));
  float edge = max(abs(cell.x),abs(cell.y));
  float seam = smoothstep(.41,.5,edge);
  c = mix(c,vec3(.046,.032,.029),.84*seam);
  c += (.13+.33*silver)*line(edge-.403,.019)*max(0.,cell.y-cell.x);
  return c;
}

// Espessura aparente do feixe no ar, pela distância mínima entre os dois raios.
float shaft(vec3 eye,vec3 ray,float depth,vec3 lamp){
  float k = dot(ray,lamp);
  float t = clamp((dot(eye,lamp)*k-dot(eye,ray))/max(.001,1.-k*k),0.,depth);
  vec3 p = eye+t*ray;
  float h = dot(p,lamp);
  vec3 d = p-lamp*h;
  float m = dot(d,d)/sq(max(.18,.95-.11*h));
  return smoothstep(.28,1.55,h)*(exp(-2.2*m)+.24*exp(-.51*m));
}

// Filtro de estrela de quatro pontas, centrado na imagem especular de cada foco.
float glint(vec3 eye,vec3 ray,vec3 lamp,vec3 right,vec3 up){
  vec3 n = normalize(lamp+normalize(eye));
  n = normalize(lamp+normalize(eye-radius*n));
  vec3 delta = radius*n-eye;
  delta -= ray*dot(ray,delta);
  vec2 q = abs(rot(.28)*vec2(dot(delta,right),dot(delta,up)));
  float r = length(q);
  return .52*exp(-6.*r)+1.4*exp(-8.*r-92.*min(q.x,q.y));
}

void main(){
  vec2 st = pixuv(uv)-.5;
  vec2 film = st*vec2(R.x/R.y,1.);
  honey = mix(vec3(1.,.76,.46),C3,.25);
  ice = mix(vec3(.49,.81,1.),C2,.32);
  spin = T*.083+TF*.056;
  float orbit = .56*sin(TF*.13)+.18*sin(T*.083);
  float range = 4.12+.55*cos(.22*TF)+.26*PK-.18*BUILD;
  vec3 eye = vec3(sin(orbit)*range,.32+1.02*sin(.171*TF),cos(orbit)*range);
  vec3 front = normalize(vec3(0.,-.43,0.)-eye);
  vec3 right = normalize(cross(front,vec3(0.,1.,0.)));
  vec3 up = cross(right,front);
  float lens = min(1.02,1.44*R.x/R.y);
  vec3 ray = normalize(lens*front+film.x*right+film.y*up);

  float depth = room(eye,ray);
  float t = -dot(eye,ray);
  vec3 closest = eye+t*ray;
  float d = dot(closest,closest);
  vec3 c;
  if(d<radius*radius){
    depth = t-sqrt(radius*radius-d);
    c = mirrors(eye+depth*ray,ray);
  } else {
    c = ballroom(eye+depth*ray,ray);
  }

  // Cabo e casquilho de latão no topo do globo.
  float along = -dot(eye.xz,ray.xz)/max(.001,dot(ray.xz,ray.xz));
  vec3 wire = eye+along*ray;
  if(along>0. && along<depth+.12 && wire.y>.89 && wire.y<2.4){
    float x = length(wire.xz);
    float width = wire.y<.945 ? .123 : wire.y<1.005 ? .078 : .014;
    float shine = .14+.89*exp(-sq((x/width-.63)*5.));
    c = mix(c,brass*shine,1.-smoothstep(width-.004,width+.004,x));
  }

  float swing = .5+.5*cos(TAU*BAR);
  c += honey*shaft(eye,ray,depth,key)*(.21+.08*B+.09*swing);
  c += ice*shaft(eye,ray,depth,rim)*(.13+.18*PK+.12*BUILD+.06*(1.-swing));
  if(d<1.9){
    c += honey*glint(eye,ray,key,right,up)*(.7+.4*swing+.3*KICK);
    c += ice*glint(eye,ray,rim,right,up)*(.9-.4*swing+.35*PK);
  }
  c += .025*mix(ice,honey,.5-.5*ray.x);
  c *= 1.14-1.11*dot(st,st);
  c = pow(1.-exp(-1.44*c),vec3(1.19));
  o = vec4(post(c,gl_FragCoord.xy),1.);
}
`);
