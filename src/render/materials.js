// Physically based materials with solid (carved-through) wood grain, brushed paint, felt and thread.
import * as THREE from 'three';
import { faceTexture, feltTexture, noiseTexture } from './textures.js';

export const G = { uTime: { value: 0 }, tNoise: { value: null }, tFelt: { value: null }, tFace: { value: null } };
export function initTextures() { G.tNoise.value = noiseTexture(); G.tFelt.value = feltTexture(); G.tFace.value = faceTexture(); }

export const WOOD_GLSL = `
uniform sampler2D tNoise;
/* p in metres, grain along y. a = pale early wood, b = dark late wood */
vec3 woodGrain(vec3 p, vec3 a, vec3 b, float seed, float rings, out float gl){
  vec4 n0 = texture(tNoise, vec2(p.y*.21+seed*.37, (p.x+p.z)*.23+seed*.61));
  vec2 c = p.xz + vec2(.35+fract(seed*3.17)*.5, .22+fract(seed*7.3)*.4) + (n0.rg-.5)*.2;
  float r = length(c)*rings + (n0.b-.5)*.35, f = fract(r), late = smoothstep(.2,.9,f)*(1.-smoothstep(.92,1.,f));
  float fib = texture(tNoise, vec2((p.x*.83+p.z*.57)*6.+seed, p.y*.5)).b, pore = texture(tNoise, vec2((p.x*.6-p.z*.8)*15.+seed, p.y*1.3)).a;
  vec3 col = mix(a, b, clamp(late*.6 + (fib-.5)*.6 + (n0.r-.5)*.45 + .1, 0., 1.)); col *= 1.-.16*smoothstep(.82,1.,pore); gl = late*.5+fib*.5; return col; }`;

const V0 = { vertPars: '', normal: '', position: '', fragPars: '', color: '', rough: '', metal: '', bump: '', emissive: '', ao: '', uniforms: {} };
/** Splice code into three's standard material (and its shadow pass). */
export function patch(mat, opts, key) {
  const o = { ...V0, ...opts };
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime: G.uTime, tNoise: G.tNoise, tFelt: G.tFelt, tFace: G.tFace }, o.uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP; varying vec3 vOP; uniform float uTime;\n${o.vertPars}`).replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${o.normal}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvOP = position;\n${o.position}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n{ vec4 w4 = vec4(transformed,1.);\n#ifdef USE_INSTANCING\n w4 = instanceMatrix*w4;\n#endif\n vWP = (modelMatrix*w4).xyz; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP; varying vec3 vOP; uniform float uTime; ${o.fragPars}`).replace('#include <color_fragment>', `#include <color_fragment>\n${o.color}`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${o.rough}`).replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${o.metal}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${o.bump}`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${o.emissive}`).replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${o.ao}`);
    mat.userData.shader = s;
  };
  mat.customProgramCacheKey = () => key; return mat;
}
export function patchDepth(opts, key) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), o = { ...V0, ...opts };
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uTime: G.uTime }, o.uniforms); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uTime;\n${o.vertPars}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.position}`); };
  m.customProgramCacheKey = () => key; return m;
}
/** Small bump from a height function already evaluated per pixel (screen-space derivatives). */
export const BUMP = 'vec3 bumpN(vec3 n, vec3 p, float h){ vec3 dx=dFdx(p), dy=dFdy(p); vec3 r1=cross(dy,n), r2=cross(n,dx); float det=dot(dx,r1); vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2); return normalize(abs(det)*n-g); }';

/** Solid wood for props. tint pair in sRGB hex; axis = grain direction in object space ('x','y','z'). */
export function wood({ a = '#d9ae78', b = '#9c6636', rings = 16, seed = 0, axis = 'y', gloss = 0.5, coat = 0, scale = 1, space = 'object', extra = '' } = {}) {
  const m = coat ? new THREE.MeshPhysicalMaterial({ roughness: gloss, clearcoat: coat, clearcoatRoughness: 0.28 }) : new THREE.MeshStandardMaterial({ roughness: gloss }), sw = { y: 'p', x: 'p.yxz', z: 'p.xzy' }[axis];
  return patch(m, { uniforms: { uWA: { value: new THREE.Color(a) }, uWB: { value: new THREE.Color(b) }, uWS: { value: new THREE.Vector3(rings, seed, scale) } }, fragPars: `uniform vec3 uWA, uWB, uWS; ${WOOD_GLSL} ${BUMP} float gWood;`,
    color: `{ vec3 p = ${space === 'world' ? 'vWP' : 'vOP'}*uWS.z; diffuseColor.rgb *= woodGrain(${sw}, uWA, uWB, uWS.y, uWS.x, gWood); ${extra} }`, rough: 'roughnessFactor = clamp(roughnessFactor + (gWood-.5)*.22, .05, 1.);', bump: 'normal = bumpN(normal, -vViewPosition, gWood*.0016);' }, `wood-${axis}-${space}-${coat ? 1 : 0}-${extra.length}`);
}
/** Flat colour with a brushed, slightly worn coat of paint. */
export function paint({ color = '#c8322b', under = '#d9ae78', gloss = 0.42, wear = 0.15, seed = 0, coat = 0 } = {}) {
  const m = coat ? new THREE.MeshPhysicalMaterial({ roughness: gloss, clearcoat: coat, clearcoatRoughness: 0.3 }) : new THREE.MeshStandardMaterial({ roughness: gloss });
  return patch(m, { uniforms: { uPC: { value: new THREE.Color(color) }, uPU: { value: new THREE.Color(under) }, uPS: { value: new THREE.Vector2(wear, seed) } }, fragPars: 'uniform vec3 uPC, uPU; uniform vec2 uPS; uniform sampler2D tNoise; float gW;',
    color: '{ vec3 p=vOP; float s=texture(tNoise, vec2((p.x+p.z)*3.1+uPS.y, p.y*.4)).b, n=texture(tNoise, p.xy*.9+p.z*.7+uPS.y).b*.6+texture(tNoise, p.zy*2.3+uPS.y).r*.4; gW=smoothstep(1.-uPS.x-.06, 1.-uPS.x+.02, n+.18); diffuseColor.rgb*=mix(uPC*(.86+.28*s), uPU*(.7+.5*s), gW); }', rough: 'roughnessFactor=mix(roughnessFactor,.72,gW);' }, `paint-${coat ? 1 : 0}`);
}
export const plain = (color, rough = 0.7, metal = 0, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...o });
/** Twisted thread or string: diagonal strands along the object's length (uv.y). */
export function thread({ color = '#f3e6c8', twist = 60, rough = 0.9 } = {}) {
  return patch(new THREE.MeshStandardMaterial({ color, roughness: rough }), { vertPars: 'varying vec2 vTh;', position: 'vTh = uv;', fragPars: 'varying vec2 vTh; uniform float uTw;', uniforms: { uTw: { value: twist } }, color: 'float th = sin((vTh.x*2. + vTh.y*uTw)*6.2832)*.5+.5; diffuseColor.rgb *= .62+.46*th;' }, 'thread');
}

/** One material for every prop: paint, bare wood, string and metal are chosen per vertex, so a whole arena is a single draw call. */
export function toybox(o = {}) {
  return patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, ...o.mat }), { vertPars: `attribute float aKind; attribute float aSway; attribute vec3 aLoc; varying float vK; varying vec3 vL; varying vec2 vUvT; ${o.vertPars || ''}`, normal: o.normal || '', position: `vK=aKind; vL=aLoc; vUvT=uv; transformed.z+=aSway*sin(uTime*1.7+position.x*1.3)*.16; transformed.x+=aSway*sin(uTime*1.1+position.x*.9)*.07; ${o.position || ''}`, uniforms: o.uniforms || {},
    fragPars: `varying float vK; varying vec3 vL; varying vec2 vUvT; ${WOOD_GLSL} float tR, tM; ${o.fragPars || ''}`,
    color: `{ float k=floor(vK+.5), gl; vec3 vc=diffuseColor.rgb; tM=0.; float sd=fract(dot(floor(vc*37.),vec3(.13,.37,.71)));
      if(k>3.5){ diffuseColor.rgb=woodGrain(vL*.42, vc, vc*vec3(.62,.5,.38), sd, 15., gl); tR=.5+.25*gl; }
      else if(k<1.5){ float s=texture2D(tNoise, vec2((vL.x+vL.z)*.9+sd, vL.y*.12)).b, n=texture2D(tNoise, vL.xy*.21+vL.z*.17+sd).b*.62+texture2D(tNoise, vL.zy*.63+sd).b*.38, chip=smoothstep(.69,.71,n)*step(k,.5); diffuseColor.rgb=mix(vc*(.84+.32*s), vec3(.72,.5,.29)*(.7+.5*s), chip); tR=mix(.42,.7,chip); }
      else if(k<2.5){ float s=sin((vUvT.x*3.+vUvT.y*90.)*6.2832)*.5+.5; diffuseColor.rgb=vc*(.62+.5*s); tR=.95; }
      else { diffuseColor.rgb=vc*(.85+.3*texture2D(tNoise, vL.xy*.7+vL.z*.4).b); tM=1.; tR=.3+.25*texture2D(tNoise, vL.xy*1.3).b; } ${o.color || ''} }`, rough: 'roughnessFactor=tR;', metal: 'metalnessFactor=tM;', ao: o.ao || '' }, 'toybox' + (o.key || ''));
}
/** Pressed-wool pitch: sewn strips of two greens, loose fibres, soft contact shadows under everything that touches it. */
export const SURFACE = { felt: 0, pine: 1, cork: 2 };
export function pitch({ kind = 'felt', a = '#4f8f3c', b = '#437f36', strip = 3.4 } = {}) {
  return patch(new THREE.MeshStandardMaterial({ roughness: 0.95 }), { uniforms: { uCA: { value: new THREE.Color(a) }, uCB: { value: new THREE.Color(b) }, uStrip: { value: strip } }, vertPars: 'varying vec3 vNw;', position: 'vNw=vec3(0.,1.,0.);',
    fragPars: `uniform vec3 uCA, uCB; uniform float uStrip; uniform sampler2D tFelt; ${WOOD_GLSL} vec4 gF; float gGl; float gSeam;`,
    color: `{ vec2 p=vWP.xz; float st=p.x/uStrip, id=floor(st), f=fract(st), e=min(f,1.-f)*uStrip; gF=texture2D(tFelt,p*.155); vec4 f2=texture2D(tFelt,p.yx*.43+.3); float cl=texture2D(tNoise,p*.031).r; ${[
      'vec3 c=mix(uCA,uCB,mod(id,2.)); c*=.52+.72*gF.b+.55*(f2.b-.42); c*=.84+.34*cl; float hair=smoothstep(.6,.9,gF.b); c=mix(c,c*1.25+vec3(.035,.04,.02),hair*.6); gSeam=1.-smoothstep(.0,.045,e); c*=1.-.42*gSeam; float lint=smoothstep(.93,.97,texture2D(tNoise,p*.9).a*texture2D(tNoise,p*.33+.4).b*1.5); c=mix(c,vec3(.75,.78,.6),lint*.2); diffuseColor.rgb=c; gGl=.95;',
      'float py=p.y/2.5, pid=floor(py), pe=min(fract(py),1.-fract(py))*2.5; float off=fract(sin(pid*12.7)*43.)*20.; float gl; vec3 c=woodGrain(vec3(vWP.z*.5,(vWP.x+off)*.32,pid*.7), uCA, uCB, pid*.31, 7., gl); gSeam=1.-smoothstep(.012,.04,pe); float je=abs(mod(p.x+off,13.)-6.5); gSeam=max(gSeam,1.-smoothstep(.01,.035,je)); c*=.93+.14*fract(sin(pid*7.3)*91.); c*=1.-.6*gSeam; diffuseColor.rgb=c*.92; gGl=.5+.2*gl;',
      'vec2 q=p*3.3; vec2 ip=floor(q), fp=fract(q); float md=9.; float idc=0.; for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 g=vec2(i,j); vec4 r=texture2D(tNoise,(ip+g+.5)/256.); vec2 d=g+vec2(r.a,fract(r.a*7.3+r.b))-fp; float dd=dot(d,d); if(dd<md){ md=dd; idc=fract(r.a*13.7);} } vec3 c=mix(uCA,uCB,idc); c*=.8+.35*texture2D(tNoise,p*.8).b; c*=.8+.4*gF.b; c*=1.-.35*smoothstep(.35,.8,md); float hole=smoothstep(.93,.95,texture2D(tNoise,p*.21).a); c*=1.-.5*hole; gSeam=0.; diffuseColor.rgb=c; gGl=.9;'][SURFACE[kind]]} }`,
    rough: 'roughnessFactor=gGl;', bump: kind === 'pine' ? '' : 'vec3 wn=normalize(vec3((gF.r-.5)*-1.5,1.,(gF.g-.5)*1.5)); normal=normalize((viewMatrix*vec4(wn,0.)).xyz);',
    ao: kind === 'felt' ? '{ float rim=pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),2.5); reflectedLight.indirectDiffuse+=diffuseColor.rgb*rim*.3; }' : '' }, `pitch-${kind}`);
}
/** Soft contact shadows, drawn as multiplied discs just above the pitch: cheap, and they follow anything that comes near it. */
export class Contacts {
  constructor(max = 64) {
    const g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), a = this.a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4), e = this.e = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); e.setUsage(THREE.DynamicDrawUsage); const ig = this.g = new THREE.InstancedBufferGeometry(); ig.index = g.index; ig.setAttribute('position', g.attributes.position); ig.setAttribute('aPos', a); ig.setAttribute('aExt', e); ig.instanceCount = 0; this.max = max; this.n = 0;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, vertexShader: 'attribute vec4 aPos; attribute vec4 aExt; varying vec2 vQ; varying float vS; void main(){ vQ=position.xz; vS=aPos.w; float c=cos(aExt.z), s=sin(aExt.z); vec2 q=vec2(position.x*aExt.x, position.z*aExt.y); gl_Position=projectionMatrix*viewMatrix*vec4(aPos.x+q.x*c+q.y*s, .008, aPos.z-q.x*s+q.y*c, 1.); }', fragmentShader: 'varying vec2 vQ; varying float vS; void main(){ float d=dot(vQ,vQ); if(d>1.) discard; float k=1.-d; k=k*k*(.55+.45*k); gl_FragColor=vec4(vec3(1.-vS*k),1.); }' });
    this.mesh = new THREE.Mesh(ig, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2;
  }
  begin() { this.n = 0; }
  /** x,z on the ground, h = height of the thing above it, rx/rz = size, s = strength */
  add(x, z, h, rx, rz = rx, s = 0.6, yaw = 0) { if (this.n >= this.max || h > 2.4) return; const i = this.n++ * 4, f = 1 + h * 1.1; this.a.array.set([x, 0, z, s / (1 + h * h * 9 + h * 2)], i); this.e.array.set([rx * f, rz * f, yaw, 0], i); }
  end() { this.g.instanceCount = this.n; this.a.needsUpdate = this.e.needsUpdate = true; }
}
/** The bench: wide planks along x with gaps, dents, old paint and glue. */
export function benchTop({ a = '#c89158', b = '#8a5a30', width = 4.6, seed = 0 } = {}) {
  return patch(new THREE.MeshStandardMaterial({ roughness: 0.6 }), { uniforms: { uCA: { value: new THREE.Color(a) }, uCB: { value: new THREE.Color(b) }, uW: { value: new THREE.Vector2(width, seed) } }, fragPars: `uniform vec3 uCA, uCB; uniform vec2 uW; ${WOOD_GLSL} float bR; float bH;`,
    color: `{ vec2 p=vWP.xz; float py=p.y/uW.x+uW.y, id=floor(py), e=min(fract(py),1.-fract(py))*uW.x, gl; vec3 c=woodGrain(vec3(vWP.z*.23,(vWP.x+id*17.)*.16,id*.61), uCA, uCB, id*.37+uW.y, 5.5, gl); c*=.86+.28*fract(sin(id*5.13+uW.y)*77.); float gap=1.-smoothstep(.02,.07,e); vec4 n=texture2D(tNoise,p*.045), m=texture2D(tNoise,p*.19+.3); float dirt=smoothstep(.45,.8,n.r); c*=1.-.28*dirt; float sp=smoothstep(.73,.735,m.b*.7+n.g*.3); vec3 pc=mix(vec3(.12,.27,.55),mix(vec3(.75,.18,.12),vec3(.9,.82,.66),step(.5,fract(n.b*5.))),step(.45,fract(n.r*9.))); c=mix(c,pc*(.8+.4*m.r),sp*.75); float cut=smoothstep(.985,.995,sin(p.x*2.1+p.y*3.7+n.b*14.)*.5+.5)*smoothstep(.55,.7,n.g); c*=1.-.35*cut; c*=1.-.75*gap; diffuseColor.rgb=c; bR=mix(.5+.25*gl+.12*dirt,.32,sp); bH=gl*.01-gap*.06-cut*.01; }`, rough: 'roughnessFactor=bR;' }, 'bench');
}
