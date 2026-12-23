// The ball, in five materials. Panels, stitches and swirls are computed on the sphere itself, so they turn exactly with the physics.
import * as THREE from 'three';
import { BALLS } from '../config.js';
import { patch } from './materials.js';

const PHI = (1 + Math.sqrt(5)) / 2, V = []; for (const a of [-1, 1]) for (const b of [-1, 1]) V.push([0, a, b * PHI], [a, b * PHI, 0], [b * PHI, 0, a]);
const F = []; for (const a of [-1, 1]) for (const b of [-1, 1]) { for (const c of [-1, 1]) F.push([a, b, c]); F.push([0, a / PHI, b * PHI], [a / PHI, b * PHI, 0], [b * PHI, 0, a / PHI]); }
const gl = (L, n) => `vec3[${n}](${L.map((v) => { const l = Math.hypot(...v); return `vec3(${v.map((c) => (c / l).toFixed(5)).join(',')})`; }).join(',')})`;
const LOOK = {
  leather: `const vec3 PV[12]=${gl(V, 12)}; const vec3 PF[20]=${gl(F, 20)}; float a=-1., b=-1., id=0.; bool pent=false; for(int i=0;i<12;i++){ float d=dot(n,PV[i])+.0245; if(d>a){ b=a; a=d; id=float(i); pent=true; } else b=max(b,d); } for(int i=0;i<20;i++){ float d=dot(n,PF[i]); if(d>a){ b=a; a=d; id=float(i)+20.; pent=false; } else b=max(b,d); }
    float e=a-b, seam=1.-smoothstep(.006,.022,e), g=texture2D(tNoise, n.xy*1.7+n.z*1.3).b, w=texture2D(tNoise, n.yz*.5+n.x*.4).r; vec3 c=pent?vec3(.5,.1,.04):vec3(1.,.9,.68); c*=.84+.3*g; c*=.86+.26*fract(sin(id*12.7)*43.); c=mix(c, c*vec3(.72,.6,.48), smoothstep(.55,.9,w)*.3); c*=1.-.72*seam; float st=smoothstep(.024,.03,e)*(1.-smoothstep(.04,.046,e))*step(.42,fract(dot(n,vec3(31.,47.,37.)))); c=mix(c,vec3(.98,.93,.8),st*.75); diffuseColor.rgb=c; bR=.5+.2*g; bH=-seam*.0035;`,
  pingpong: `float s=1.-smoothstep(.004,.012,abs(n.y)); float g=texture2D(tNoise,n.xy*2.).b; vec3 c=vec3(.96,.93,.86)*(.95+.07*g); c=mix(c,vec3(.8,.76,.68),s*.5); vec2 q=n.xz/max(.3,n.y); float r=length(q), an=atan(q.y,q.x); float star=step(r,.2+.1*cos(an*5.)); if(n.y>.4) c=mix(c,vec3(.78,.13,.09),star); if(n.y>.4&&abs(r-.42)<.022) c=vec3(.78,.13,.09); diffuseColor.rgb=c; bR=.42; bH=0.;`,
  marble: `float t=atan(n.z,n.x)+n.y*2.6; float sw=sin(t*2.)*.5+.5, g=texture2D(tNoise, vec2(t*.12,n.y*.5)).b; vec3 c=mix(vec3(.02,.08,.2),vec3(.05,.35,.5),g); c=mix(c,vec3(.95,.45,.08),smoothstep(.8,.93,sw)); c=mix(c,vec3(.95,.92,.8),smoothstep(.55,.62,sw)*(1.-smoothstep(.66,.72,sw))); diffuseColor.rgb=c; bR=.06; bH=0.;`,
  beach: `float a=(atan(n.z,n.x)/6.28318+.5)*6., f=fract(a); int k=int(floor(a)); vec3 c=k==0?vec3(.85,.14,.1):k==1?vec3(.96,.93,.85):k==2?vec3(.95,.62,.08):k==3?vec3(.96,.93,.85):k==4?vec3(.07,.32,.68):vec3(.96,.93,.85); float s=1.-smoothstep(.0,.03,min(f,1.-f)*sqrt(1.-n.y*n.y)); c*=1.-.35*s; if(abs(n.y)>.965) c=vec3(.96,.93,.85); diffuseColor.rgb=c; bR=.26; bH=-s*.004;`,
  rubber: `float a=texture2D(tNoise,n.xy*.9+n.z*.6).a, b=texture2D(tNoise,n.yz*1.1+n.x*.7).a; vec3 c=vec3(.72,.07,.16); c=mix(c,vec3(.98,.75,.1),step(.72,a)); c=mix(c,vec3(.05,.42,.62),step(.76,b)); c=mix(c,vec3(.97,.92,.82),step(.86,a*b+.12)); diffuseColor.rgb=c; bR=.2; bH=0.;`,
};
export class BallMesh {
  constructor(kind = 'leather') { const g = new THREE.IcosahedronGeometry(1, 12); this.mesh = new THREE.Mesh(g, null); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.matrixAutoUpdate = false; this.mesh.frustumCulled = false; this.mats = {}; this.q = new THREE.Quaternion(); this.p = new THREE.Vector3(); this.a = new THREE.Matrix4(); this.b = new THREE.Matrix4(); this.d = new THREE.Vector3(); this.up = new THREE.Vector3(0, 1, 0); this.kind(kind); }
  kind(k) {
    this.name = k; const S = BALLS[k]; this.r = S.r; if (!this.mats[k]) { const phys = k !== 'leather', m = phys ? new THREE.MeshPhysicalMaterial({ roughness: 0.4, clearcoat: k === 'pingpong' ? 0.2 : 1, clearcoatRoughness: k === 'marble' ? 0.03 : 0.18 }) : new THREE.MeshStandardMaterial({ roughness: 0.6 });
      this.mats[k] = patch(m, { fragPars: 'uniform sampler2D tNoise; float bR, bH;', color: `{ vec3 n=normalize(vOP); ${LOOK[k]} }`, rough: 'roughnessFactor=bR;', bump: '{ vec3 dx=dFdx(-vViewPosition), dy=dFdy(-vViewPosition), r1=cross(dy,normal), r2=cross(normal,dx); float det=dot(dx,r1); vec3 g=sign(det)*(dFdx(bH)*r1+dFdy(bH)*r2); normal=normalize(abs(det)*normal-g); }' }, 'ball-' + k); }
    this.mesh.material = this.mats[k];
  }
  /** Position and spin from physics, plus the squash of the last hit and a slight stretch at speed. */
  set(x, y, z, q, squash = 0, sx = 0, sy = 1, sz = 0, vx = 0, vy = 0, vz = 0) {
    const m = this.mesh.matrix, r = this.r; this.q.set(q.x, q.y, q.z, q.w); m.makeRotationFromQuaternion(this.q); m.scale(this.d.set(r, r, r)); const v = Math.hypot(vx, vy, vz), st = Math.min(0.28, Math.max(0, v - 13) * 0.02); if (squash > 0.01) this.deform(sx, sy, sz, 1 - squash * 0.9, m); if (st > 0.01 && squash < 0.05) this.deform(vx / v, vy / v, vz / v, 1 + st, m); m.setPosition(x, y, z); this.mesh.matrixWorldNeedsUpdate = true;
  }
  deform(x, y, z, k, m) { const s = 1 / Math.sqrt(k), t = k - s; this.a.set(s + t * x * x, t * x * y, t * x * z, 0, t * y * x, s + t * y * y, t * y * z, 0, t * z * x, t * z * y, s + t * z * z, 0, 0, 0, 0, 1); m.premultiply(this.a); }
}
