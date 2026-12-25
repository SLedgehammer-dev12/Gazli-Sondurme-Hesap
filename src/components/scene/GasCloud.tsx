import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { cornerEdges, inCorner, type Corner, type V3 } from '../../lib/scene/geometry';
import { useDisposable } from './Instances';
import { seeded } from './textures';

/** Şematik deşarj süresi (s): gerçek süre CO₂'de dakikalar sürdüğü için sabit tutulur. */
export const DISCHARGE_ANIM_S = 9;

const VERT = /* glsl */ `
#include <clipping_planes_pars_vertex>
attribute vec3 aFrom;
attribute vec3 aTo;
attribute vec4 aSeed; // gecikme, boyut, faz, yoğunluk
uniform float uT;
uniform float uTime;
uniform float uSize;
varying vec2 vUv;
varying float vA;
void main() {
  float k = clamp((uT - aSeed.x * 0.72) / 0.28, 0.0, 1.0);
  float e = 1.0 - pow(1.0 - k, 3.0);
  vec3 p = mix(aFrom, aTo, vec3(e, k * k, e));
  p += 0.12 * k * vec3(sin(uTime * 0.5 + aSeed.z), 0.5 * sin(uTime * 0.37 + aSeed.z * 2.0), cos(uTime * 0.43 + aSeed.z));
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  float s = uSize * mix(0.18, 1.0, e) * aSeed.y;
  float r = aSeed.z + uTime * 0.05;
  mvPosition.xy += mat2(cos(r), -sin(r), sin(r), cos(r)) * position.xy * s;
  vUv = uv;
  vA = step(0.001, k) * mix(1.6, 1.0, k) * aSeed.w * smoothstep(0.2, 2.0, -mvPosition.z);
  #include <clipping_planes_vertex>
  gl_Position = projectionMatrix * mvPosition;
}`;

const FRAG = /* glsl */ `
#include <clipping_planes_pars_fragment>
uniform float uOpacity;
varying vec2 vUv;
varying float vA;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  #include <clipping_planes_fragment>
  float d = length(vUv - 0.5) * 2.0;
  float n = 0.65 * noise(vUv * 4.0) + 0.35 * noise(vUv * 9.0);
  float a = smoothstep(1.0, 0.1, d + (n - 0.5) * 0.6) * vA * uOpacity;
  if (a < 0.002) discard;
  gl_FragColor = vec4(mix(vec3(0.72, 0.78, 0.84), vec3(0.97, 0.985, 1.0), n), a);
}`;

/** Deşarj bulutu: nozullardan çıkar, hacme yayılır ve tutma süresince asılı kalır. */
export default function GasCloud({
  nozzles,
  corner,
  l,
  w,
  h,
  yBottom,
  opacity,
}: {
  nozzles: V3[];
  corner?: Corner;
  l: number;
  w: number;
  h: number;
  yBottom: number;
  opacity: number;
}) {
  const start = useRef<number | null>(null);
  const size = Math.min(2.4, Math.max(0.5, Math.cbrt(l * w * h) * 0.36));
  const count = Math.round(Math.min(900, Math.max(120, ((l * w * h) / size ** 3) * 9)));
  const geometry = useDisposable(() => {
    const quad = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    g.setAttribute('uv', quad.getAttribute('uv'));
    const rnd = seeded(11);
    const from = new Float32Array(count * 3);
    const to = new Float32Array(count * 3);
    const seed = new Float32Array(count * 4);
    // bulut duvar dışına taşmasın
    const inset = Math.min(size * 0.3, Math.min(l, w, h) * 0.25);
    for (let i = 0; i < count; i++) {
      const n = nozzles[i % nozzles.length];
      from.set(n, i * 3);
      // hedef noktayı en yakın nozul beslesin: nozul çevresinde seç, odaya sıkıştır
      const lim = (v: number, half: number) => Math.max(-half + inset, Math.min(half - inset, v));
      const reach = Math.max(l, w) / Math.sqrt(nozzles.length);
      let x = lim(n[0] + (rnd() - 0.5) * reach * 1.5, l / 2);
      let z = lim(n[2] + (rnd() - 0.5) * reach * 1.5, w / 2);
      if (corner && inCorner(x, z, l, w, corner, inset)) {
        // eksik köşeye girmesin: nozulun bulunduğu kolda kal
        const edge = cornerEdges(l, w, corner);
        if (n[2] > edge.z) z = edge.z + inset;
        else x = edge.x - inset;
      }
      to.set([x, yBottom + inset + rnd() * (h - 2 * inset), z], i * 3);
      seed.set([rnd(), 0.7 + rnd() * 0.6, rnd() * 6.28, 0.6 + rnd() * 0.8], i * 4);
    }
    g.setAttribute('aFrom', new THREE.InstancedBufferAttribute(from, 3));
    g.setAttribute('aTo', new THREE.InstancedBufferAttribute(to, 3));
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
    g.instanceCount = count;
    return g;
  }, [nozzles, corner, l, w, h, yBottom, size, count]);
  const uniforms = useMemo(
    () => ({ uT: { value: 0 }, uTime: { value: 0 }, uSize: { value: size }, uOpacity: { value: opacity } }),
    [size, opacity],
  );
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    start.current ??= t;
    uniforms.uTime.value = t;
    uniforms.uT.value = Math.min(1, (t - start.current) / DISCHARGE_ANIM_S);
  });
  return (
    <mesh geometry={geometry} frustumCulled={false} renderOrder={5}>
      <shaderMaterial
        key={`${size}-${opacity}`}
        vertexShader={VERT}
        fragmentShader={FRAG}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        clipping
      />
    </mesh>
  );
}
