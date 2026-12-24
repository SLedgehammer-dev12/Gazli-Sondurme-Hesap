import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { PipeSeg, V3 } from '../../lib/scene/geometry';

export interface Placement {
  p: V3;
  /** Ölçek (varsayılan 1) */
  s?: V3;
  q?: THREE.Quaternion;
}

/** Aynı parçadan çok sayıda çizim: tek çizim çağrısı. */
export function Instances({
  geometry,
  material,
  items,
  shadow = true,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  items: Placement[];
  shadow?: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q0 = new THREE.Quaternion();
    items.forEach(({ p, s, q }, i) => {
      m.compose(new THREE.Vector3(...p), q ?? q0, new THREE.Vector3(...(s ?? [1, 1, 1])));
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items]);
  if (items.length === 0) return null;
  return (
    <instancedMesh
      key={items.length}
      ref={ref}
      args={[geometry, material, items.length]}
      castShadow={shadow}
      receiveShadow
      dispose={null}
    />
  );
}

const UP = new THREE.Vector3(0, 1, 0);

/** Birim silindiri a→b arasına yerleştirir. */
export function between(a: V3, b: V3, r: number): Placement {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = d.length();
  return {
    p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
    s: [r, Math.max(len, 1e-4), r],
    q: new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()),
  };
}

export const PIPE_R: Record<PipeSeg['kind'], number> = { main: 0.045, branch: 0.03, drop: 0.021 };

/** Boru hattı: segmentler + uçlarda bağlantı parçası. */
export function Pipes({ segs, kit }: { segs: PipeSeg[]; kit: Kit }) {
  const pipes = useMemo(() => segs.map((s) => between(s.a, s.b, PIPE_R[s.kind])), [segs]);
  const joints = useMemo(
    () =>
      segs.flatMap((s) =>
        [s.a, s.b].map((p): Placement => {
          const r = PIPE_R[s.kind] * 1.35;
          return { p, s: [r, r, r] };
        }),
      ),
    [segs],
  );
  return (
    <>
      <Instances geometry={kit.cyl} material={kit.pipe} items={pipes} />
      <Instances geometry={kit.ball} material={kit.pipe} items={joints} />
    </>
  );
}

/** Sahnenin paylaştığı birim geometriler ve malzemeler. */
export interface Kit {
  box: THREE.BufferGeometry;
  cyl: THREE.BufferGeometry;
  ball: THREE.BufferGeometry;
  pipe: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  white: THREE.MeshStandardMaterial;
  red: THREE.MeshStandardMaterial;
}

export function createKit(): Kit {
  const std = (color: string, roughness: number, metalness = 0) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness });
  return {
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 16),
    ball: new THREE.SphereGeometry(1, 14, 10),
    pipe: std('#b3161b', 0.42, 0.15),
    steel: std('#b9c0c6', 0.35, 0.85),
    dark: std('#24292e', 0.7, 0.2),
    white: std('#eceeee', 0.6),
    red: std('#c4161c', 0.4, 0.1),
  };
}

/** Bileşen kaldırıldığında kaynakları bırakan useMemo. */
export function useDisposable<T extends object>(create: () => T, deps: unknown[]): T {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo(create, deps);
  useLayoutEffect(
    () => () => {
      for (const v of [value, ...(Object.values(value) as unknown[])]) {
        if (v instanceof THREE.MeshStandardMaterial) {
          v.map?.dispose();
          v.emissiveMap?.dispose();
        }
        if (v instanceof THREE.BufferGeometry || v instanceof THREE.Material || v instanceof THREE.Texture) v.dispose();
      }
    },
    [value],
  );
  return value;
}
