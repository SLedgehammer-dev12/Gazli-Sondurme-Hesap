import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { V3 } from '../../lib/scene/geometry';
import type { Kit } from './Instances';

/** Kamera, yüzeyin dış tarafındaysa parçayı gizler (maket görünümü: odanın içi hep açık). */
export function CutAway({
  point,
  normal,
  closed,
  children,
}: {
  point: V3;
  normal: V3;
  closed: boolean;
  children: ReactNode;
}) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ camera }) => {
    if (!ref.current) return;
    const p = camera.position;
    const side = (p.x - point[0]) * normal[0] + (p.y - point[1]) * normal[1] + (p.z - point[2]) * normal[2];
    ref.current.visible = closed || side < 0;
  }, -1);
  return <group ref={ref}>{children}</group>;
}

/** Malzemeleri saydamlaştırır (0 opak, 1 görünmez). Saydam yüzey arkasındaki boruyu gizlemez. */
export function useTransparency(materials: THREE.Material[], transparency: number): void {
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    const clear = transparency > 0;
    for (const m of materials) {
      if (m.transparent !== clear) m.needsUpdate = true;
      m.transparent = clear;
      m.opacity = 1 - transparency;
      m.depthWrite = !clear;
    }
    invalidate();
  });
}

export function Box({ p, s, mat, kit, cast = false }: { p: V3; s: V3; mat: THREE.Material; kit: Kit; cast?: boolean }) {
  return <mesh position={p} scale={s} geometry={kit.box} material={mat} castShadow={cast} receiveShadow />;
}
