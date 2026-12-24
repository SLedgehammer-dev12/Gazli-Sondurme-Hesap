import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { alongPath, type Person } from '../../lib/scene/layout';
import { useDisposable, type Kit } from './Instances';

/** Ön alarm süresi (s, şematik): gaz, personel çıktıktan sonra boşalır. */
export const EVACUATION_S = 6;

const SKIN = ['#c98f6b', '#8d5a3c', '#e0ac88'];
const HELMET = ['#f2f2f0', '#f0b400', '#2f6fb3'];

/** Baretli ve ikaz yelekli bakım personeli. `evacuating` olunca kapıdan çıkıp dışarıda bekler. */
export default function People({ people, evacuating, kit }: { people: Person[]; evacuating: boolean; kit: Kit }) {
  const res = useDisposable(
    () => ({
      limb: new THREE.CapsuleGeometry(1, 4.5, 6, 12),
      torso: new THREE.CapsuleGeometry(0.17, 0.3, 8, 18),
      dome: new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      trousers: new THREE.MeshStandardMaterial({ color: '#27364f', roughness: 0.9 }),
      sleeve: new THREE.MeshStandardMaterial({ color: '#30466b', roughness: 0.9 }),
      vest: new THREE.MeshStandardMaterial({ color: '#ff6a13', roughness: 0.75 }),
      strip: new THREE.MeshStandardMaterial({ color: '#e9efe6', roughness: 0.3, metalness: 0.3 }),
      screen: new THREE.MeshStandardMaterial({ color: '#9fd8ff', emissive: '#2f7fc0', emissiveIntensity: 0.7 }),
    }),
    [],
  );
  return people.map((p, i) => (
    <Figure key={i} person={p} index={i} go={evacuating && p.path.length > 1} res={res} kit={kit} />
  ));
}

type Res = Record<'limb' | 'torso' | 'dome', THREE.BufferGeometry> &
  Record<'trousers' | 'sleeve' | 'vest' | 'strip' | 'screen', THREE.MeshStandardMaterial>;

function Figure({ person, index, go, res, kit }: { person: Person; index: number; go: boolean; res: Res; kit: Kit }) {
  const root = useRef<THREE.Group>(null);
  const legs = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)];
  const arms = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)];
  const start = useRef<number | null>(null);
  const skin = useDisposable(
    () => ({
      face: new THREE.MeshStandardMaterial({ color: SKIN[index % SKIN.length], roughness: 0.75 }),
      helmet: new THREE.MeshStandardMaterial({ color: HELMET[index % HELMET.length], roughness: 0.35 }),
    }),
    [index],
  );

  useFrame(({ clock }) => {
    if (!root.current) return;
    if (!go) start.current = null;
    else start.current ??= clock.elapsedTime;
    const t = start.current === null ? 0 : Math.min(1, (clock.elapsedTime - start.current) / (EVACUATION_S - 0.5));
    const at = alongPath(person.path, t);
    root.current.position.set(...at.position);
    const moving = t > 0 && t < 1;
    // dururken verilen yöne, yürürken gidiş yönüne, dışarıda binaya dönük
    root.current.rotation.y = moving ? at.yaw : t >= 1 ? Math.PI : person.yaw;
    const swing = moving ? Math.sin(clock.elapsedTime * 9) * 0.55 : 0;
    legs.forEach((r, i) => {
      if (r.current) r.current.rotation.x = i ? swing : -swing;
    });
    arms.forEach((r, i) => {
      if (r.current) r.current.rotation.x = moving ? (i ? -swing : swing) : person.tablet && !go ? -0.35 : 0;
    });
  });

  const tablet = person.tablet && !go;
  return (
    <group ref={root} position={person.path[0]} rotation-y={person.yaw}>
      {[-1, 1].map((s, i) => (
        <group key={s} ref={legs[i]} position={[s * 0.095, 0.9, 0]}>
          <mesh
            geometry={res.limb}
            material={res.trousers}
            position-y={-0.41}
            scale={[0.082, 0.125, 0.09]}
            castShadow
          />
          <mesh
            geometry={kit.box}
            material={kit.dark}
            position={[0, -0.85, 0.04]}
            scale={[0.11, 0.1, 0.27]}
            castShadow
          />
        </group>
      ))}
      <mesh geometry={res.torso} material={res.vest} position-y={1.17} scale={[1.12, 1.05, 0.72]} castShadow />
      {[1.05, 1.21].map((y) => (
        <mesh key={y} geometry={kit.cyl} material={res.strip} position-y={y} scale={[0.195, 0.045, 0.127]} />
      ))}
      {[-1, 1].map((s, i) => (
        <group key={s} ref={arms[i]} position={[s * 0.235, 1.37, 0]}>
          <mesh geometry={res.limb} material={res.sleeve} position-y={-0.13} scale={[0.052, 0.052, 0.052]} castShadow />
          <group position-y={-0.28} rotation-x={tablet ? -1.25 : -0.2} rotation-y={tablet ? -s * 0.35 : 0}>
            <mesh
              geometry={res.limb}
              material={res.sleeve}
              position-y={-0.11}
              scale={[0.044, 0.045, 0.044]}
              castShadow
            />
            <mesh geometry={kit.ball} material={skin.face} position-y={-0.28} scale={0.05} />
          </group>
        </group>
      ))}
      {tablet && (
        <group position={[0, 1.16, 0.38]} rotation-x={-0.7}>
          <mesh geometry={kit.box} material={kit.dark} scale={[0.27, 0.19, 0.015]} />
          <mesh geometry={kit.box} material={res.screen} position-z={-0.009} scale={[0.24, 0.16, 0.004]} />
        </group>
      )}
      <mesh geometry={kit.cyl} material={skin.face} position-y={1.48} scale={[0.052, 0.12, 0.052]} />
      <mesh geometry={kit.ball} material={skin.face} position-y={1.61} scale={[0.09, 0.122, 0.102]} castShadow />
      <mesh geometry={res.dome} material={skin.helmet} position-y={1.645} scale={[0.122, 0.125, 0.14]} castShadow />
      <mesh geometry={kit.cyl} material={skin.helmet} position={[0, 1.648, 0.03]} scale={[0.128, 0.014, 0.165]} />
    </group>
  );
}
