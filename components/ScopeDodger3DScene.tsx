"use client";

import React, { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { Canvas, useFrame } from "@react-three/fiber";
import { Html, OrbitControls, Stars } from "@react-three/drei";

export interface ChaosCard3D {
  id: number;
  x: number;
  y: number;
  label: string;
  color: string;
  heavy: boolean;
  deflected: boolean;
}

export interface Shield3D {
  angle: number;
  arc: number;
  color: string;
}

export interface PulseWave3D {
  id: number;
  color: string;
  createdAt: number;
  duration?: number;
}

export interface ParticleBurst3D {
  id: number;
  x: number;
  y: number;
  color: string;
  count?: number;
  createdAt: number;
}

interface ScopeDodger3DSceneProps {
  shields: Shield3D[];
  cards: ChaosCard3D[];
  pulses?: PulseWave3D[];
  bursts?: ParticleBurst3D[];
  hp: number;
  streak: number;
  onAimAngle: (angle: number) => void;
}

const WORLD_SCALE = 0.022;
const MAX_BURST_PARTICLES = 512;

function ShockwaveRings({ pulses = [] }: { pulses: PulseWave3D[] }) {
  const meshRefs = useRef<Record<number, THREE.Mesh | null>>({});

  useFrame(() => {
    const now = performance.now();
    for (const pulse of pulses) {
      const mesh = meshRefs.current[pulse.id];
      if (!mesh) continue;

      const durationMs = (pulse.duration ?? 0.55) * 1000;
      const progress = Math.min(1, Math.max(0, (now - pulse.createdAt) / durationMs));
      const easeOut = 1 - Math.pow(1 - progress, 3);

      const scale = 1 + easeOut * 2.2;
      mesh.scale.set(scale, scale, 1);

      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = (1 - progress) * 0.85;
      mesh.visible = progress < 1;
    }
  });

  return (
    <>
      {pulses.map((pulse) => (
        <mesh
          key={pulse.id}
          ref={(el) => {
            meshRefs.current[pulse.id] = el;
          }}
          position={[0, 0.28, 0]}
          rotation={[Math.PI / 2, 0, 0]}
        >
          <torusGeometry args={[2.4, 0.065, 14, 72]} />
          <meshBasicMaterial
            color={pulse.color}
            transparent
            opacity={0.85}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      ))}
    </>
  );
}

function InstancedParticleBursts({ bursts = [] }: { bursts: ParticleBurst3D[] }) {
  const instancedRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tempColor = useMemo(() => new THREE.Color(), []);

  const burstSeeds = useMemo(() => {
    const map = new Map<number, Array<{ dir: THREE.Vector3; speed: number; size: number }>>();
    for (const burst of bursts) {
      if (map.has(burst.id)) continue;
      const count = burst.count ?? 16;
      const items: Array<{ dir: THREE.Vector3; speed: number; size: number }> = [];
      for (let i = 0; i < count; i++) {
        const theta = (Math.PI * 2 * i) / count + ((burst.id * 17 + i * 31) % 100) * 0.004;
        const yLift = 0.25 + (((burst.id * 13 + i * 7) % 100) / 100) * 0.85;
        const dir = new THREE.Vector3(Math.cos(theta), yLift, Math.sin(theta)).normalize();
        const speed = 3.2 + ((burst.id + i * 19) % 45) * 0.09;
        const size = 0.08 + ((i * 11) % 7) * 0.018;
        items.push({ dir, speed, size });
      }
      map.set(burst.id, items);
    }
    return map;
  }, [bursts]);

  useEffect(() => {
    const mesh = instancedRef.current;
    if (!mesh) return;
    let index = 0;
    for (const burst of bursts) {
      const seeds = burstSeeds.get(burst.id) ?? [];
      tempColor.set(burst.color);
      for (let i = 0; i < seeds.length && index < MAX_BURST_PARTICLES; i++) {
        mesh.setColorAt(index, tempColor);
        index++;
      }
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [bursts, burstSeeds, tempColor]);

  useFrame(() => {
    const mesh = instancedRef.current;
    if (!mesh) return;

    const now = performance.now();
    let instanceIndex = 0;

    for (const burst of bursts) {
      const ageSec = (now - burst.createdAt) / 1000;
      const lifeSec = 0.65;
      const seeds = burstSeeds.get(burst.id) ?? [];
      const originX = burst.x * WORLD_SCALE;
      const originZ = burst.y * WORLD_SCALE;

      for (let i = 0; i < seeds.length && instanceIndex < MAX_BURST_PARTICLES; i++) {
        if (ageSec >= 0 && ageSec < lifeSec) {
          const t = ageSec / lifeSec;
          const seed = seeds[i];
          const travel = seed.speed * ageSec * (1 - t * 0.35);

          dummy.position.set(
            originX + seed.dir.x * travel,
            0.35 + seed.dir.y * travel - 2.4 * ageSec * ageSec,
            originZ + seed.dir.z * travel
          );
          const s = seed.size * (1 - t);
          dummy.scale.set(s, s, s);
          dummy.rotation.set(ageSec * 6, ageSec * 4, 0);
        } else {
          dummy.position.set(0, -100, 0);
          dummy.scale.set(0.0001, 0.0001, 0.0001);
        }
        dummy.updateMatrix();
        mesh.setMatrixAt(instanceIndex, dummy.matrix);
        instanceIndex++;
      }
    }

    for (let i = instanceIndex; i < MAX_BURST_PARTICLES; i++) {
      dummy.position.set(0, -100, 0);
      dummy.scale.set(0.0001, 0.0001, 0.0001);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }

    mesh.count = Math.max(instanceIndex, 1);
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={instancedRef} args={[undefined, undefined, MAX_BURST_PARTICLES]}>
      <octahedronGeometry args={[1, 0]} />
      <meshBasicMaterial color="#ffffff" toneMapped={false} />
    </instancedMesh>
  );
}

function ArenaContent({
  shields,
  cards,
  pulses = [],
  bursts = [],
  hp,
  streak,
  onAimAngle,
}: ScopeDodger3DSceneProps) {
  const coreRef = useRef<THREE.Mesh>(null);
  const outerRingRef = useRef<THREE.Mesh>(null);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    if (coreRef.current) {
      coreRef.current.rotation.y += dt * 0.9;
      coreRef.current.rotation.x += dt * 0.35;
    }
    if (outerRingRef.current) {
      outerRingRef.current.rotation.z -= dt * (0.25 + Math.min(streak, 15) * 0.03);
    }
  });

  const shieldGeometries = useMemo(() => {
    const radius = 2.4;
    return shields.map((sh) => new THREE.TorusGeometry(radius, 0.11, 16, 48, Math.max(0.35, sh.arc * 2)));
  }, [shields]);

  const coreColor = hp <= 30 ? "#fb7185" : "#22d3ee";

  return (
    <>
      <color attach="background" args={["#060b16"]} />
      <ambientLight intensity={0.45} />
      <pointLight position={[0, 6, 0]} intensity={2.4} color={coreColor} />
      <pointLight position={[6, 3, 6]} intensity={1.2} color="#a78bfa" />
      <Stars radius={35} depth={20} count={1400} factor={2.5} fade speed={0.8} />

      <gridHelper args={[22, 22, "#1e293b", "#0f172a"]} position={[0, -0.65, 0]} />

      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.6, 0]}
        onPointerMove={(e) => onAimAngle(Math.atan2(e.point.z, e.point.x))}
      >
        <planeGeometry args={[26, 26]} />
        <meshBasicMaterial transparent opacity={0} />
      </mesh>

      <mesh ref={coreRef} position={[0, 0.25, 0]}>
        <icosahedronGeometry args={[0.85, 1]} />
        <meshStandardMaterial
          color={coreColor}
          emissive={coreColor}
          emissiveIntensity={1.15}
          roughness={0.2}
          metalness={0.6}
        />
      </mesh>

      <mesh ref={outerRingRef} rotation={[Math.PI / 2, 0, 0]} position={[0, 0.25, 0]}>
        <torusGeometry args={[2.4, 0.025, 12, 96]} />
        <meshBasicMaterial color="#64748b" transparent opacity={0.45} />
      </mesh>

      {shields.map((sh, idx) => (
        <mesh
          key={idx}
          geometry={shieldGeometries[idx]}
          position={[0, 0.25, 0]}
          rotation={[Math.PI / 2, 0, sh.angle - sh.arc]}
        >
          <meshStandardMaterial
            color={sh.color}
            emissive={sh.color}
            emissiveIntensity={streak >= 8 ? 1.8 : 1.1}
            roughness={0.25}
          />
        </mesh>
      ))}

      <ShockwaveRings pulses={pulses} />
      <InstancedParticleBursts bursts={bursts} />

      {cards.map((card) => {
        const worldX = card.x * WORLD_SCALE;
        const worldZ = card.y * WORLD_SCALE;
        const yaw = Math.atan2(-worldZ, -worldX);

        return (
          <group key={card.id} position={[worldX, 0.35, worldZ]} rotation={[0, yaw, 0]}>
            <mesh>
              <boxGeometry args={[card.heavy ? 1.35 : 1.1, 0.68, 0.14]} />
              <meshStandardMaterial
                color={card.deflected ? "#334155" : "#0f172a"}
                emissive={card.deflected ? "#475569" : card.color}
                emissiveIntensity={card.deflected ? 0.2 : 0.65}
                roughness={0.35}
                metalness={0.4}
              />
            </mesh>
            <Html center distanceFactor={11} style={{ pointerEvents: "none" }}>
              <div
                style={{
                  padding: "2px 7px",
                  borderRadius: "6px",
                  border: `1px solid ${card.color}`,
                  background: "rgba(7, 13, 25, 0.88)",
                  color: "#f8fafc",
                  fontSize: "10px",
                  fontWeight: 800,
                  whiteSpace: "nowrap",
                }}
              >
                {card.heavy && !card.deflected ? `${card.label} [2x]` : card.label}
              </div>
            </Html>
          </group>
        );
      })}

      <OrbitControls enablePan={false} enableZoom={false} minPolarAngle={0.65} maxPolarAngle={1.05} />
    </>
  );
}

export default function ScopeDodger3DScene(props: ScopeDodger3DSceneProps) {
  return (
    <div className="h-full w-full">
      <Canvas camera={{ position: [0, 8.2, 8.8], fov: 45 }} dpr={[1, 2]}>
        <ArenaContent {...props} />
      </Canvas>
    </div>
  );
}
