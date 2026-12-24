// GLSL for the paint. Envelope constants KU, KV are the ones the strokes were fitted with (fit/strokes.py).

export const QU = 1.34, QV = 1.40;      // how far the quad reaches past the box, along / across

const BLOCK = `
struct Layer { vec4 m, t, pm, pt, wave, misc; };   // m a b c d | tx ty gain alpha | parent a b c d | ptx pty depth ordered | angle amp k speed | land . . .
layout(std140) uniform Stage {
  Layer LA[32]; Layer LB[32];
  vec4 uView;      // picture -> clip: scale x, scale y, camera x, camera y
  vec4 uView2;     // cos, sin of the camera, one target pixel in picture units, coarse pass (1/0)
  vec4 uClock;     // time, key-ring row position, ripple rows per unit of distance, wobble amount
  vec4 uSrc;       // sound source x y, energy gain, how late a walk is heard (1 = as late as the music)
  vec4 uDrift;     // accumulated wind x y, box x y
  vec4 uSnow;      // flake size, name on, letters used, -
  vec4 uSnowC;     // flake colour, -
  vec4 uNameC;     // colour of the written name, -
  vec4 uTrail[12]; // pointer: x y, dx dy (already faded by age)
  vec4 uTrailN;    // count, radius, -, -
  vec4 uLet[6];    // letter progress, 24 letters
  vec4 uLetC[24];  // their colours
  vec4 uShock[6];  // shocks: x y age power
  vec4 uGlyph;     // the great letter 0..1, camera zoom, ground 1 dark / 0 light, number of shocks
  vec4 uGlyphC;    // its colour, -
};`;

export const strokeVS = (mode) => `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
#define ${mode}
#define QU ${QU.toFixed(3)}
#define QV ${QV.toFixed(3)}
#ifdef WALK
layout(location=0) in float aI;                                                // drawing order, sorted anew while strokes travel
uniform highp usampler2D tA, tZ, tI, tY;                                       // the stroke here, the same stroke there, its number and current, its place in the great letter
vec2 aP, bP, aWay; vec4 aG, aC, aM, bG, bC, bM; float aId; ivec2 at;
vec4 bytes(uint w){ return vec4(uvec4(w, w>>8, w>>16, w>>24) & 255u); }
void stroke(uvec4 r, out vec2 P, out vec4 G, out vec4 C, out vec4 M){ P = vec2(r.x & 65535u, r.x >> 16)/65535.; G = bytes(r.y)/255.; C = bytes(r.z)/255.; M = bytes(r.w); }
void fetch(){ int i = int(aI+.5); ivec2 q = at = ivec2(i & 255, i >> 8); stroke(texelFetch(tA,q,0), aP,aG,aC,aM); stroke(texelFetch(tZ,q,0), bP,bG,bC,bM);
  uvec2 n = texelFetch(tI,q,0).rg; aId = float(n.x); aWay = (bytes(n.y).xy-128.)/127.; }
#else
layout(location=0) in vec2 aP; layout(location=1) in vec4 aG; layout(location=2) in vec4 aC; layout(location=3) in vec4 aM; layout(location=8) in float aId;
#endif
#ifdef SNOW
layout(location=9) in vec4 nP; layout(location=10) in vec4 nQ;                 // x y angle log2hl | log2hw letter order on
#endif
${BLOCK}
uniform sampler2D tK;
out vec4 vUV; out vec4 vTC; out vec4 vCol; out vec4 vBr; out vec4 vDir;

struct St { vec2 p, d, ls; vec4 c; float glow, gain; };

uvec3 pcg(uvec3 v){ v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return v; }
vec3 h3(float i, uint s){ return vec3(pcg(uvec3(uint(i), s, 77u)))*(1./4294967296.); }

vec2 wrap(vec2 p, vec2 b){ return mod(p + .5*b, b) - .5*b; }

// 88 keys x 128 moments: r = energy, g = progress. Sound reaches a stroke late, by its distance from where it is played.
vec2 heard(float key, float dist){ return texture(tK, vec2((key+.5)/90., (uClock.y - clamp(dist*uClock.z, 1., 125.))/128.)).rg; }   // column 88: the bass as one slow swell

St still(vec2 P, vec4 G, vec4 C, vec4 M, Layer L, vec3 h){
  St s; vec2 p = P*2.-1.; float a = G.x*(255./256.)*6.28318531; vec2 d = vec2(cos(a), sin(a));
  float w = L.pt.w > .5 ? 1. : M.z/255.;
  if (int(M.x+.5) == 30) {                                                     // the air: flakes, dust, sparks on the wind
    p = wrap(p + uDrift.xy*(.55+.9*h.x) + vec2(sin(uClock.x*(.35+.4*h.y)+h.z*6.283), cos(uClock.x*(.3+.4*h.z)+h.x*6.283))*.014, uDrift.zw);
    w = 1.;
  }
  vec4 m = mix(L.pm, L.m, w); vec2 x = m.xy*p.x + m.zw*p.y + mix(L.pt.xy, L.t.xy, w);
  vec2 dd = m.xy*d.x + m.zw*d.y, nn = m.zw*d.x - m.xy*d.y;                      // where the matrix sends the stroke's two axes
  if (L.wave.y != 0.) {
    vec2 q = vec2(cos(L.wave.x), sin(L.wave.x)), n = vec2(-q.y, q.x); float ph = L.wave.z*dot(p,q) - L.wave.w*uClock.x;
    x += n*(L.wave.y*w*sin(ph)); dd += n*(L.wave.y*w*L.wave.z*cos(ph)*dot(dd,q));
  }
  float l = max(length(dd), 1e-5);
  s.p = x + uView.zw*L.pt.z; s.d = dd/l;
  s.ls = G.zw*9.-10. + log2(vec2(l, max(abs(dd.x*nn.y-dd.y*nn.x)/l, 1e-4)));
  s.c = vec4(C.rgb, C.a*L.t.w); s.glow = M.w/255.; s.gain = L.t.z;
  return s;
}

#ifdef WALK
vec3 lin(vec3 c){ return pow(max(c,0.), vec3(2.2)); }
vec3 lab(vec3 c){ c = lin(c); vec3 q = pow(max(mat3(.4122,.2119,.0883,.5363,.6807,.2817,.0515,.1074,.6300)*c, 1e-6), vec3(1./3.));
  return mat3(.2105,1.9780,.0259,.7936,-2.4286,.7828,-.0041,.4506,-.8087)*q; }
vec3 rgb(vec3 L){ vec3 q = mat3(1.,1.,1.,.3963,-.1056,-.0895,.2158,-.0639,-1.2915)*L; q = q*q*q;
  return pow(clamp(mat3(4.0767,-1.2684,-.0042,-3.3077,2.6098,-.7034,.2310,-.3413,1.7076)*q, 0., 1.), vec3(1./2.2)); }
#endif

void main(){
#ifdef WALK
  fetch();
#endif
  vec2 cr = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1))*2.-1.;
  vec3 h = h3(aId, 1u), g = h3(aId, 2u); float T = uClock.x;
  int la = int(aM.x+.5);
  St s = still(aP, aG, aC, aM, LA[la], h);
  float key = aM.y, fly = 0., dab = la == 30 ? 1. : 0.;                        // dab: a round touch instead of a drawn stroke

#ifdef WALK
  { St e = still(bP, bG, bC, bM, LB[int(bM.x+.5)], h);
    float q = clamp(heard(key, distance(s.p, uSrc.xy)*uSrc.w).g, 0., 1.);
    fly = 4.*q*(1.-q); dab = mix(dab, int(bM.x+.5) == 30 ? 1. : 0., q);
    float a = atan(s.d.y, s.d.x), b = atan(e.d.y, e.d.x), t = a + (mod(b-a+3.14159265, 6.28318531)-3.14159265)*q;
    vec2 d = vec2(cos(t), sin(t)), way = aWay; float far = distance(s.p, e.p), one = length(way);
    float turn = min(1., fly*1.5)*smoothstep(.01, .10, far)*mix(.72, 1., one);                  // on the road a stroke leans with the current around it
    way = way/max(one, 1e-4) + d*.16; if (dot(way, d) < 0.) way = -way; d = normalize(mix(d, normalize(way), turn));
    s.p = mix(s.p, e.p, q); s.d = d; s.ls = mix(s.ls, e.ls, q) + fly*vec2(.55*smoothstep(.0,.2,far)+.10, .20);
    float qc = smoothstep(-.17, .17, q-(.26+.48*g.x));                          // and is dipped into its new colour at a moment of its own
    s.c = vec4(qc <= 0. ? s.c.rgb : qc >= 1. ? e.c.rgb : rgb(mix(lab(s.c.rgb), lab(e.c.rgb), qc)), mix(s.c.a, e.c.a, q));
    s.glow = mix(s.glow, e.glow, q); s.gain = mix(s.gain, e.gain, q);
    if (uGlyph.x > 0. && la != 31) {                                            // half-way, the paint slams into one letter as large as the frame
      vec2 yP; vec4 yG, yC, yM; stroke(texelFetch(tY, at, 0), yP, yG, yC, yM); float k = clamp(uGlyph.x*1.3-h.y*.3, 0., 1.); k = k*k*(3.-2.*k); vec2 k2 = vec2(4.*k*(1.-k));
      if (yM.x > .5) { float ya = yG.x*(255./256.)*6.28318531, big = yM.x > 1.5 ? 1. : 0.; vec2 yd = vec2(cos(ya), sin(ya)); if (dot(yd, s.d) < 0.) yd = -yd;
        s.p = mix(s.p, uView.zw+(yP*2.-1.)/uGlyph.y, k); s.d = normalize(mix(s.d, yd, k)+1e-4); s.ls = mix(s.ls, yG.zw*9.-10.-log2(uGlyph.y), k) + k2*vec2(.6,.1);
        vec3 y = uGlyphC.rgb*(1.+(g.x-.5)*mix(.22,.30,big)) + (g.z-.5)*vec3(.05,-.02,-.05); s.c = mix(s.c, vec4(clamp(y,0.,1.), .96), k); s.glow = mix(s.glow, .20*uGlyph.z, k); dab *= 1.-k; }
      else { vec2 r = s.p-uView.zw; float rl = max(length(r), 1e-3); r /= rl; vec2 rd = dot(r, s.d) < 0. ? -r : r;                         // the rest is blown outward and gives way
        s.p += r*k*(.05+.13*h.x)/uGlyph.y; s.d = normalize(mix(s.d, rd, .9*k)+1e-4); s.ls += k*vec2(.55,.0);
        vec3 lo = s.c.rgb*.17+vec3(.035,.03,.075), hi = mix(s.c.rgb, vec3(.965,.955,.93), .87); s.c.rgb = mix(s.c.rgb, mix(hi, lo, uGlyph.z), k); s.glow *= 1.-k; } }
  }
#endif

#ifdef SNOW
  { // a flake: the same stroke, small and pale, on the wind
    float z = .5+.75*h.z; vec2 bx = uDrift.zw;
    vec2 p = wrap((vec2(h.x, h.y)-.5)*bx + uDrift.xy*z + vec2(sin(T*(.4+.5*g.x)+g.y*6.283), cos(T*(.35+.5*g.y)+g.x*6.283))*.016, bx);
    vec2 rim = smoothstep(vec2(0.), vec2(.035), .5*bx-abs(p));
    float a = g.z*6.283 + T*(g.x-.5)*.9, big = pow(g.x, 3.);
    vec3 tint = mix(s.c.rgb, uSnowC.rgb, uSnowC.a)*(1. + (g.z-.5)*.10) + (g.y > .80 ? vec3(-.07,-.03,.03) : g.y < .12 ? vec3(-.01,-.05,.02) : vec3(0.));   // the picture's own strokes, scattered and a little snowed over
    St f; f.p = p; f.d = vec2(cos(a), sin(a)); f.ls = log2(uSnow.x*z*vec2(1.+1.1*big, .74+.45*big)); f.c = vec4(tint, (.62+.33*g.x)*rim.x*rim.y); f.glow = 0.; f.gain = 1.;
    float called = 0.;
    if (nQ.w > .5 && uSnow.y > .5) {                                            // called to write a letter
      int li = int(nQ.y+.5); called = clamp((uLet[li>>2][li&3]*1.8 - nQ.z)/.8, 0., 1.); float q = 1.-pow(1.-called, 2.6), air = 4.*q*(1.-q);
      vec2 sway = vec2(sin(T*.8+h.x*6.283), cos(T*.7+h.y*6.283))*.0011;
      float t = nP.z; vec2 d = vec2(cos(t), sin(t)); if (dot(d, f.d) < 0.) d = -d;
      vec2 to = nP.xy+sway, road = to-p; float rl = max(length(road), 1e-4); road /= rl; if (dot(road, d) < 0.) road = -road;      // in the air it is a streak, so even a snap of three frames reads as a throw
      f.p = mix(p, to, q); f.d = normalize(mix(mix(f.d, d, q), road, air*smoothstep(.03,.15,rl)*.9)+1e-4); f.ls = mix(f.ls, vec2(nP.w, nQ.x), min(1.,q*1.6)) + air*vec2(.95,.10);
      f.c = mix(f.c, vec4(clamp(uLetC[li].rgb*(1.+(g.x-.5)*.35),0.,1.), .93), min(1.,q*1.5));
    }
    float own = LA[la].pt.w > .5 ? aM.z/255. : .62*(1.-key/87.)+.38*h3(aId, 5u).x,          // drawing first, washes slip in underneath
          q = clamp((LA[la].misc.x*1.22 - own)/.22, 0., 1.);
    q = q*q*(3.-2.*q); fly = 4.*q*(1.-q)*.6; dab = max(dab, (1.-q)*(1.-called)*.85);
    float a0 = atan(f.d.y, f.d.x), a1 = atan(s.d.y, s.d.x), t = a0 + (mod(a1-a0+3.14159265, 6.28318531)-3.14159265)*q;
    s.p = mix(f.p, s.p, q); s.d = vec2(cos(t), sin(t)); s.ls = mix(f.ls, s.ls, q); s.c = mix(f.c, s.c, q); s.glow *= q;
  }
#endif

  // the picture breathes: neighbours drift together, each stroke trembles a little by itself
  vec2 q = s.p; float A = uClock.w;
  s.p += A*(vec2(sin(q.y*5.1+T*.43+1.3)+sin(q.x*3.7-T*.31), sin(q.x*4.3+T*.37)+sin(q.y*6.1+T*.29+2.))*.0011
          + vec2(sin(T*(.7+h.x)+h.y*6.283), cos(T*(.6+h.z)+h.x*6.283))*.00055);
  float tr = A*.035*sin(T*(.5+.8*h.y)+h.z*6.283);

  // the pointer drags wet paint
  int n = int(uTrailN.x+.5); vec2 drag = vec2(0.);
  for (int i=0; i<n; i++) { vec4 u = uTrail[i]; vec2 r = q-u.xy; drag += u.zw*exp(-dot(r,r)*uTrailN.y); }
  float dl = length(drag);
  if (dl > 1e-5) { drag *= min(1., .075/dl)*(.55+.9*h.y)*(int(aM.x+.5)==31 ? 0. : 1.); s.p += drag; dl = min(dl,.075)/.075; vec2 k = drag/max(length(drag),1e-6);
    if (dot(k,s.d)<0.) k=-k; s.d = normalize(mix(s.d, k, .75*dl)); s.ls += vec2(.45,-.12)*dl; }

  // a shock: the ring reaches a stroke, throws it outward, it swings back past its place and settles
  int ns = int(uGlyph.w+.5); float hit = 0.;
  for (int i=0; i<ns; i++) { vec4 u = uShock[i]; vec2 r = q-u.xy; float dist = length(r), late = u.z-dist/2.2; if (late <= 0. || la == 31) continue; r /= max(dist, 1e-4);
    float f = u.w*(1.-smoothstep(.42, .72, u.z))/(1.+.9*dist), k = f*exp(-late*8.)*sin(late*21.)*smoothstep(0., .05, dist), b = f*exp(-late*11.)*min(late*60., 1.);
    s.p += r*k*(.075+.045*h.x); s.ls += vec2(.75,.12)*b; if (dot(r,s.d) < 0.) r = -r; s.d = normalize(mix(s.d, r, min(.8*b, .85))+1e-4); hit += f*exp(-late*19.)*min(late*60., 1.); }

  // the note arrives
  vec2 away = q-uSrc.xy; float far = length(away), e = min(heard(key, far).r*uSrc.z*s.gain, 1.3);
  float low = heard(88., far).r*uSrc.z*min(s.gain, 1.);                         // fine strokes ride on the wide ones: a low note pushes the whole skin outward
  s.p += away/max(far, .12)*low*.0085*smoothstep(0., .10, far);
  s.p += vec2(-s.d.y, s.d.x)*(h.x-.5)*e*.006 - vec2(0.,.0022)*e;
  s.ls += vec2(.42,.34)*e;
  float lum = dot(s.c.rgb, vec3(.35,.5,.15));
  s.c.rgb = clamp(mix(vec3(lum), s.c.rgb, 1.+.35*e)*(1.+.16*e+.05*low) + .055*e, 0., 1.);
  if (hit > 0.) s.c.rgb = 1.-(1.-s.c.rgb)*(1.-min(hit,1.3)*vec3(.62,.57,.45));
  s.glow = min(s.glow*(1.+.9*e)+.18*min(hit,1.), 1.);

  float c = cos(tr), sn = sin(tr); vec2 d = vec2(s.d.x*c-s.d.y*sn, s.d.x*sn+s.d.y*c), nn = vec2(-d.y, d.x);
  vec2 sz = exp2(s.ls); float thin = uView2.z*.62; s.c.a *= min(1., sz.y/thin); sz.y = max(sz.y, thin);
  vec2 off = cr*vec2(QU,QV); vec2 x = s.p + d*off.x*sz.x + nn*off.y*sz.y;

  vec2 v = x-uView.zw; v = vec2(uView2.x*v.x-uView2.y*v.y, uView2.y*v.x+uView2.x*v.y);
  gl_Position = vec4(v.x*uView.x, -v.y*uView.y, 0., 1.);
  if (s.c.a < .004) gl_Position = vec4(2.,2.,2.,1.);

  // eight brushes: streak depth, dryness, raggedness, hair pitch
  float br = floor(g.y*7.999); vec4 B = br<1.?vec4(.55,.5,.16,1.):br<2.?vec4(.9,.9,.30,.8):br<3.?vec4(.35,.3,.10,1.3):br<4.?vec4(1.1,1.,.38,.7):br<5.?vec4(.7,.7,.22,1.1):br<6.?vec4(.45,.8,.26,.9):br<7.?vec4(.8,.4,.14,1.2):vec4(1.,.7,.34,1.);
  vUV = vec4(off, 1.+1.2*e+.5*fly+.8*min(hit,1.), s.glow);
  vTC = vec4(off.x*sz.x*2.9+h.x, off.y*sz.y*9.6*B.w+h.y, x);
  vCol = s.c; vBr = vec4(B.xyz, smoothstep(.0014,.0045,sz.y)); vDir = vec4(d, dab, 0.);
}`;

export const strokeFS = (coarse) => `#version 300 es
precision highp float; precision mediump sampler2D;
#define QU ${QU.toFixed(3)}
#define QV ${QV.toFixed(3)}
in vec4 vUV; in vec4 vTC; in vec4 vCol; in vec4 vBr; in vec4 vDir;
uniform sampler2D tB, tW; uniform vec4 uPaint;            // grain, streak, relief, linen tiles per unit
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
float S(float t){ t = clamp(t, 0., 1.); return t*t*(3.-2.*t); }          // same slope at the edge as the fit's sigmoid, but it ends
void main(){
  float u = vUV.x, v = vUV.y; vec4 b = texture(tB, vTC.xy);
  float dab = vDir.z, hair = (b.r-.5)*vBr.w*(1.-.75*dab), rag = (b.a-.5)*vBr.z*(u>0. ? 1.9 : .5)*(.4+.6*vBr.w);
  float au = abs(u), av = abs(v), eu = S((1.+rag-au)*1.5+.5), ev = S((1.-av+(b.b-.5)*.22*vBr.w)*1.1667+.5);
  float env = eu*ev; if (dab > .01) env = mix(env, S((1.02-length(vec2(u*.96,v))+(b.b-.5)*.5)*1.4+.5), dab);
  float p = min(env*vCol.a*(1.-.13*vBr.y*u), 1.);
  float q = hair*vBr.x*(1.+.9*vBr.y*u)*uPaint.y;
${coarse ? '' : '  q += (.5-texture(tW, vTC.zw*uPaint.w).r)*uPaint.x;'}
  float a = clamp(p + 2.*min(p,1.-p)*q, 0., 1.);
  a *= clamp((QU-au)*12., 0., 1.)*clamp((QV-av)*12., 0., 1.);
  vec3 c = vCol.rgb*(1.+hair*.20*uPaint.y) + hair*.018*uPaint.y;
  float r = uPaint.z*vUV.z, edge = 1.-.6*dab, nv = (b.g-.5)*1.25*vBr.w*edge + sign(v)*ev*(1.-ev)*mix(.45,1.45,vBr.w)*edge, nu = sign(u)*eu*(1.-eu)*mix(.3,1.,vBr.w)*edge;
  vec2 n = clamp((vDir.xy*nu + vec2(-vDir.y,vDir.x)*nv)*r, -1., 1.);
  o0 = vec4(c*a, a); o1 = vec4((n*.5+.5)*a, vUV.w*a, a);
}`;

export const screenVS = `#version 300 es
precision highp float; out vec2 uv; void main(){ vec2 p = vec2(float((gl_VertexID<<1)&2), float(gl_VertexID&2)); uv = p; gl_Position = vec4(p*2.-1., 0., 1.); }`;

const PICTURE = `
uniform vec4 uInv, uInv2;                              // clip -> picture: half extent x y, camera x y | cos sin, tiles per unit, -
vec2 picture(vec2 uv){ vec2 v = (uv*2.-1.)*uInv.xy*vec2(1.,-1.); return vec2(uInv2.x*v.x+uInv2.y*v.y, -uInv2.y*v.x+uInv2.x*v.y)+uInv.zw; }`;

// wide strokes come from a small target; the linen's grain is put back at full resolution while they are laid under the fine ones
export const underFS = `#version 300 es
precision highp float; precision mediump sampler2D; in vec2 uv; uniform sampler2D t0, t1, tW; uniform vec4 uPaint; ${PICTURE}
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){ vec4 c = texture(t0, uv), m = texture(t1, uv); float g = texture(tW, picture(uv)*uPaint.w).r;
  float p = c.a, a = clamp(p + 2.*min(p,1.-p)*(.5-g)*uPaint.x*1.3, 0., 1.), k = a/max(p, 1e-3);
  o0 = c*k; o1 = m*k; }`;

export const glowFS = `#version 300 es
precision mediump float; in vec2 uv; uniform sampler2D t0, t1; uniform vec2 uPx; out vec4 o;
void main(){ vec4 s = vec4(0.); for (int i=0;i<4;i++){ vec2 q = uv+(vec2(float(i&1),float(i>>1))-.5)*uPx; vec4 c = texture(t0,q); float g = texture(t1,q).z; s += vec4(c.rgb*g, g); } o = s*.25; }`;

export const blurFS = `#version 300 es
precision mediump float; in vec2 uv; uniform sampler2D t0; uniform vec2 uPx; out vec4 o;
void main(){ vec4 s = texture(t0,uv)*.1964826; vec2 a = uPx*1.41176, b = uPx*3.29412, c = uPx*5.17647;
  s += (texture(t0,uv+a)+texture(t0,uv-a))*.2969069; s += (texture(t0,uv+b)+texture(t0,uv-b))*.0944704; s += (texture(t0,uv+c)+texture(t0,uv-c))*.0103814; o = s; }`;

export const canvasFS = `#version 300 es
precision highp float; precision mediump sampler2D; in vec2 uv; out vec4 o; ${PICTURE}
uniform sampler2D t0, t1, tG, tH, tW;
uniform vec4 uLight, uLightC, uLook, uLook2;           // x y z power | colour, - | dim, vignette, glow, - | relief, linen, sheen, time
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
void main(){
  vec2 X = picture(uv); vec4 c = texture(t0,uv), m = texture(t1,uv), w = texture(tW, X*uInv2.z), w2 = texture(tW, X*uInv2.z*.137+.31);
  vec3 ground = vec3(.80,.76,.70)*(1.+(w.a-.5)*.30*uLook2.y+(w2.a-.5)*.10);
  vec3 col = c.rgb + (1.-c.a)*ground;
  vec2 n = (m.xy-.5*m.a)*2.*uLook2.x + (w.gb-.5)*2.*uLook2.y*mix(.95,.42,c.a);
  vec3 N = normalize(vec3(n, 1.));
  // a quiet north window, always there, and the small lamp the moth carries
  vec3 L0 = normalize(vec3(-.55,-.72,.62)); float d0 = dot(N,L0)-L0.z;
  vec3 l = vec3(uLight.xy-X, uLight.z); float r2 = dot(l,l), r = sqrt(r2); l /= r; float d1 = dot(N,l)-l.z, fall = uLight.w/(1.+r2*13.);
  float v = dot(col, vec3(.35,.5,.15));
  float body = 1.-.45*smoothstep(.45,.85,v);              // chalky whites hold less shadow than deep oil colour
  col *= 1. + .50*d0*body + .95*d1*body*fall;
  float hi = min(fall,1.4); col *= mix(vec3(1.), uLightC.rgb, .42*hi*v); col += (1.-col)*col*uLightC.rgb*1.15*hi*(1.-.6*v) + uLightC.rgb*hi*.035*(1.-v);
  float s0 = pow(max(dot(N, normalize(L0+vec3(0.,0.,1.))),0.), 34.), s1 = pow(max(dot(N, normalize(l+vec3(0.,0.,1.))),0.), 26.);
  float f0 = pow(normalize(L0+vec3(0.,0.,1.)).z, 34.), f1 = pow(normalize(l+vec3(0.,0.,1.)).z, 26.);
  col += uLook2.z*c.a*((s0-f0)*.13 + (s1-f1)*.20*fall*uLightC.rgb)*(.55-.42*v);
  vec3 g = texture(tG,uv).rgb*.75 + texture(tH,uv).rgb*1.1; g *= uLook.z; col = 1.-(1.-min(col,1.))*(1.-min(g,1.));
  vec2 q = uv-.5; col *= 1.-uLook.y*smoothstep(.12,.62,dot(q,q)*1.25);
  col *= 1.-uLook.x;
  o = vec4(col + (hash(gl_FragCoord.xy+fract(uLook2.w)*61.)-.5)/255., 1.);
}`;

