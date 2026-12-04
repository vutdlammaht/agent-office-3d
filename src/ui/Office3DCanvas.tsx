import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { AgentMember, SnackType, StationType } from '../server/types.js';

export type CameraFocus = 'overview' | 'floor1' | 'floor2';

interface Office3DCanvasProps {
  members: AgentMember[];
  autoRotate: boolean;
  cameraFocus?: CameraFocus;
  onSelectMember?: (memberId: string) => void;
}

interface ProjectedLabel {
  id: string;
  name: string;
  title: string;
  color: string;
  state: string;
  currentAction: string;
  speech: string | null;
  x: number;
  y: number;
  visible: boolean;
}

const FLOOR2_Y = 5.2;

// Floor 2: Workstations & Meeting Room (y = FLOOR2_Y)
const STATION_COORDS: Record<StationType, { x: number; y: number; z: number; color: number }> = {
  code: { x: -11, y: FLOOR2_Y, z: -8, color: 0x1d9e75 },
  design: { x: 11, y: FLOOR2_Y, z: -8, color: 0xd85a30 },
  test: { x: 11, y: FLOOR2_Y, z: -1, color: 0xba7517 },
  review: { x: -11, y: FLOOR2_Y, z: -1, color: 0x378add },
  deploy: { x: 0, y: FLOOR2_Y, z: -10, color: 0x8b5cf6 },
  desk: { x: -5.5, y: FLOOR2_Y, z: -9, color: 0xec4899 },
  meeting: { x: 0, y: FLOOR2_Y, z: -2.5, color: 0x38bdf8 },
};

// Floor 1: 3 Counters (Bubble Tea, Coffee, Bakery) + Lounge Tables (y = 0)
const COUNTERS: Record<SnackType, { x: number; z: number }> = {
  milktea: { x: -9.5, z: 12.2 },
  coffee: { x: 0, z: 12.2 },
  cake: { x: 9.5, z: 12.2 },
  combo: { x: 0, z: 12.2 },
};

const LOUNGE_TABLES = [
  { x: -7.5, z: 5.5 },
  { x: 0, z: 5.5 },
  { x: 7.5, z: 5.5 },
];

const RUN_TRACK: StationType[] = ['code', 'design', 'test', 'review', 'deploy'];

interface CharacterRig {
  group: THREE.Group;
  head: THREE.Mesh;
  torso: THREE.Mesh;
  legL: THREE.Group;
  legR: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  coffeeCup: THREE.Mesh;
  bubbleTeaCup: THREE.Group;
  cakeSlice: THREE.Mesh;
  phase: number;
  runTargetIdx: number;
  memberId: string;
}

function makeCharacterRig(member: AgentMember): CharacterRig {
  const g = new THREE.Group();
  const colorInt = parseInt(member.color.replace('#', ''), 16) || 0x38bdf8;
  const mat = new THREE.MeshStandardMaterial({ color: colorInt, roughness: 0.45, metalness: 0.1 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.6 });

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 14), skinMat);
  head.position.y = 2.0;
  head.castShadow = true;
  g.add(head);

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.45, 0.15, 14), mat);
  cap.position.y = 2.26;
  g.add(cap);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.45, 1.0, 12), mat);
  torso.position.y = 1.18;
  torso.castShadow = true;
  g.add(torso);

  function limb(xOffset: number, isArm: boolean): THREE.Group {
    const len = isArm ? 0.82 : 0.92;
    const pivotY = isArm ? 1.6 : 0.7;
    const pivot = new THREE.Group();
    pivot.position.set(xOffset, pivotY, 0);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.11, len, 8), mat);
    mesh.position.y = -len / 2;
    mesh.castShadow = true;
    pivot.add(mesh);
    g.add(pivot);
    return pivot;
  }

  const legL = limb(0.19, false);
  const legR = limb(-0.19, false);
  const armL = limb(0.49, true);
  const armR = limb(-0.49, true);

  const coffeeCup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.11, 0.24, 10),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 }),
  );
  coffeeCup.position.set(0, -0.84, 0.12);
  coffeeCup.visible = false;
  armR.add(coffeeCup);

  const bubbleTeaCup = new THREE.Group();
  const bobaBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.15, 0.11, 0.32, 12),
    new THREE.MeshStandardMaterial({ color: 0xe6be8a, roughness: 0.25 }),
  );
  const bobaPearls = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.105, 0.08, 12),
    new THREE.MeshStandardMaterial({ color: 0x1e1b18 }),
  );
  bobaPearls.position.y = -0.11;
  const bobaStraw = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.02, 0.24, 6),
    new THREE.MeshStandardMaterial({ color: 0xf43f5e }),
  );
  bobaStraw.position.set(0.03, 0.22, 0);
  bubbleTeaCup.add(bobaBody, bobaPearls, bobaStraw);
  bubbleTeaCup.position.set(0, -0.84, 0.14);
  bubbleTeaCup.visible = false;
  armR.add(bubbleTeaCup);

  const cakeSlice = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.16, 0.24),
    new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.5 }),
  );
  cakeSlice.position.set(0, -0.84, 0.12);
  cakeSlice.visible = false;
  armL.add(cakeSlice);

  return {
    group: g,
    head,
    torso,
    legL,
    legR,
    armL,
    armR,
    coffeeCup,
    bubbleTeaCup,
    cakeSlice,
    phase: Math.random() * 10,
    runTargetIdx: Math.floor(Math.random() * RUN_TRACK.length),
    memberId: member.id,
  };
}

function makeBarista(color: number, x: number, z: number): THREE.Group {
  const b = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color });
  const skin = new THREE.MeshStandardMaterial({ color: 0xf1c27d });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 12), skin);
  head.position.y = 1.9;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.42, 0.14, 12), mat);
  cap.position.y = 2.15;
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.98, 10), mat);
  torso.position.y = 1.12;
  b.add(head, cap, torso);
  b.position.set(x, 0.08, z);
  b.rotation.y = Math.PI;
  return b;
}

function makePlant(x: number, y: number, z: number): THREE.Group {
  const p = new THREE.Group();
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.38, 0.28, 0.55, 12),
    new THREE.MeshStandardMaterial({ color: 0x9a3412 }),
  );
  pot.position.y = 0.28;
  const leaves = new THREE.Mesh(
    new THREE.SphereGeometry(0.62, 12, 12),
    new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.8 }),
  );
  leaves.position.y = 0.95;
  p.add(pot, leaves);
  p.position.set(x, y, z);
  return p;
}

export const Office3DCanvas: React.FC<Office3DCanvasProps> = ({
  members,
  autoRotate,
  cameraFocus = 'overview',
  onSelectMember,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const membersRef = useRef<AgentMember[]>(members);
  const autoRotateRef = useRef<boolean>(autoRotate);
  const focusRef = useRef<CameraFocus>(cameraFocus);
  const [labels, setLabels] = useState<ProjectedLabel[]>([]);

  membersRef.current = members;
  autoRotateRef.current = autoRotate;
  focusRef.current = cameraFocus;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const isDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const bgColor = isDark ? 0x0b1120 : 0xdbe6f2;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(bgColor);
    scene.fog = new THREE.Fog(bgColor, 42, 96);

    const camera = new THREE.PerspectiveCamera(
      45,
      container.clientWidth / Math.max(container.clientHeight, 1),
      0.1,
      220,
    );

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    container.appendChild(renderer.domElement);

    // Lighting
    scene.add(new THREE.AmbientLight(0xffffff, 0.72));
    const dirLight = new THREE.DirectionalLight(0xffffff, 0.95);
    dirLight.position.set(18, 32, 22);
    dirLight.castShadow = true;
    scene.add(dirLight);

    const warmLight = new THREE.PointLight(0xfbbf24, 0.9, 28);
    warmLight.position.set(0, 3.8, 10);
    scene.add(warmLight);

    // Outer Ground
    const outerGround = new THREE.Mesh(
      new THREE.PlaneGeometry(90, 90),
      new THREE.MeshStandardMaterial({ color: isDark ? 0x0f172a : 0xc5d3c2, roughness: 0.95 }),
    );
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.receiveShadow = true;
    scene.add(outerGround);

    // === BUILDING STRUCTURE (2 FLOORS) ===
    // Floor 1 Slab (34 x 30)
    const floor1 = new THREE.Mesh(
      new THREE.BoxGeometry(34, 0.24, 30),
      new THREE.MeshStandardMaterial({ color: isDark ? 0x1e293b : 0xe2e8f0, roughness: 0.75 }),
    );
    floor1.position.set(0, 0.12, 1.5);
    floor1.receiveShadow = true;
    scene.add(floor1);

    // Structural Pillars (4 corners + 2 mid)
    const pillarMat = new THREE.MeshStandardMaterial({ color: isDark ? 0x334155 : 0x64748b });
    [
      [-16.4, -13],
      [16.4, -13],
      [-16.4, 3.2],
      [16.4, 3.2],
      [-16.4, 15.8],
      [16.4, 15.8],
    ].forEach(([px, pz]) => {
      const h = pz <= 3.5 ? FLOOR2_Y + 3.6 : 4.2;
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.55, h, 0.55), pillarMat);
      pillar.position.set(px, h / 2, pz);
      pillar.castShadow = true;
      scene.add(pillar);
    });

    // Back Glass Wall (Floor 1 & Floor 2)
    const backWall = new THREE.Mesh(
      new THREE.BoxGeometry(34, FLOOR2_Y + 3.6, 0.2),
      new THREE.MeshStandardMaterial({
        color: isDark ? 0x1e3a5f : 0xbae6fd,
        transparent: true,
        opacity: 0.24,
      }),
    );
    backWall.position.set(0, (FLOOR2_Y + 3.6) / 2, -13.2);
    scene.add(backWall);

    // Floor 2 Mezzanine Slab (34 x 16.8, positioned at back z: -13.2 .. +3.6 so Floor 1 front is completely open!)
    const floor2 = new THREE.Mesh(
      new THREE.BoxGeometry(34, 0.28, 16.8),
      new THREE.MeshStandardMaterial({ color: isDark ? 0x263449 : 0xf1f5f9, roughness: 0.65 }),
    );
    floor2.position.set(0, FLOOR2_Y - 0.14, -4.8);
    floor2.castShadow = true;
    floor2.receiveShadow = true;
    scene.add(floor2);

    // Glass Railing along front edge of Floor 2
    const railing = new THREE.Mesh(
      new THREE.BoxGeometry(27.5, 0.95, 0.1),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.3,
      }),
    );
    railing.position.set(3.0, FLOOR2_Y + 0.48, 3.55);
    scene.add(railing);

    // Staircase connecting Floor 1 to Floor 2 on the left (x = -14.8)
    for (let s = 0; s < 12; s++) {
      const step = new THREE.Mesh(
        new THREE.BoxGeometry(2.4, 0.22, 0.72),
        new THREE.MeshStandardMaterial({ color: isDark ? 0x475569 : 0xcbd5e1 }),
      );
      step.position.set(-14.8, 0.35 + (s / 11) * (FLOOR2_Y - 0.35), 9.0 - s * 0.52);
      step.castShadow = true;
      scene.add(step);
    }

    // === FLOOR 2: MEETING ROOM & WORKSTATIONS ===
    const tableGroup = new THREE.Group();
    tableGroup.position.set(0, FLOOR2_Y, -2.5);
    const tableTop = new THREE.Mesh(
      new THREE.CylinderGeometry(3.0, 3.0, 0.2, 32),
      new THREE.MeshStandardMaterial({ color: isDark ? 0x1e293b : 0xf8fafc, roughness: 0.35 }),
    );
    tableTop.position.y = 1.0;
    tableGroup.add(tableTop);

    const tableRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.05, 0.06, 10, 48),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 0.6 }),
    );
    tableRing.rotation.x = Math.PI / 2;
    tableRing.position.y = 1.02;
    tableGroup.add(tableRing);
    scene.add(tableGroup);

    Object.entries(STATION_COORDS).forEach(([key, st]) => {
      if (key === 'meeting') return;
      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(2.1, 2.1, 0.14, 24),
        new THREE.MeshStandardMaterial({
          color: st.color,
          emissive: st.color,
          emissiveIntensity: 0.24,
        }),
      );
      pad.position.set(st.x, st.y + 0.07, st.z);
      scene.add(pad);

      const desk = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 0.12, 1.05),
        new THREE.MeshStandardMaterial({ color: isDark ? 0x334155 : 0xe2e8f0 }),
      );
      desk.position.set(st.x, st.y + 0.95, st.z - 0.6);
      scene.add(desk);

      const monitor = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.62, 0.08),
        new THREE.MeshStandardMaterial({
          color: 0x0f172a,
          emissive: st.color,
          emissiveIntensity: 0.5,
        }),
      );
      monitor.position.set(st.x, st.y + 1.38, st.z - 0.8);
      scene.add(monitor);

      const chair = new THREE.Mesh(
        new THREE.BoxGeometry(0.72, 0.12, 0.72),
        new THREE.MeshStandardMaterial({ color: 0x475569 }),
      );
      chair.position.set(st.x, st.y + 0.52, st.z + 0.52);
      scene.add(chair);
    });

    // === FLOOR 1: 3 RICH COUNTERS (BUBBLE TEA, COFFEE, BAKERY) & LOUNGE ===
    function buildCounter(
      cx: number,
      cz: number,
      accentHex: number,
      baristaColor: number,
      kind: 'milktea' | 'coffee' | 'cake',
    ) {
      const cg = new THREE.Group();
      cg.position.set(cx, 0.24, cz);

      const base = new THREE.Mesh(
        new THREE.BoxGeometry(6.8, 1.05, 1.4),
        new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.6 }),
      );
      base.position.y = 0.52;
      base.castShadow = true;
      cg.add(base);

      const top = new THREE.Mesh(
        new THREE.BoxGeometry(7.0, 0.12, 1.55),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 }),
      );
      top.position.y = 1.1;
      cg.add(top);

      // Glowing Neon Sign above each counter
      const sign = new THREE.Mesh(
        new THREE.BoxGeometry(4.4, 0.85, 0.14),
        new THREE.MeshStandardMaterial({
          color: 0x0f172a,
          emissive: accentHex,
          emissiveIntensity: 0.55,
        }),
      );
      sign.position.set(0, 3.0, 0.9);
      cg.add(sign);

      if (kind === 'milktea') {
        // Bubble tea dispensers + pearl jars + boba cups
        [0xf472b6, 0x34d399, 0xfbbf24, 0xa78bfa].forEach((col, i) => {
          const jar = new THREE.Mesh(
            new THREE.CylinderGeometry(0.28, 0.28, 0.65, 14),
            new THREE.MeshStandardMaterial({ color: col, roughness: 0.25 }),
          );
          jar.position.set(-2.1 + i * 0.85, 1.48, -0.15);
          cg.add(jar);
        });
        const sealer = new THREE.Mesh(
          new THREE.BoxGeometry(0.9, 0.75, 0.65),
          new THREE.MeshStandardMaterial({ color: 0xec4899, metalness: 0.3 }),
        );
        sealer.position.set(2.0, 1.52, 0);
        cg.add(sealer);
      } else if (kind === 'coffee') {
        // Espresso machine + grinder + stacked cups
        const espresso = new THREE.Mesh(
          new THREE.BoxGeometry(1.6, 0.85, 0.75),
          new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.25 }),
        );
        espresso.position.set(-1.4, 1.58, 0);
        cg.add(espresso);

        const grinder = new THREE.Mesh(
          new THREE.CylinderGeometry(0.26, 0.3, 0.7, 12),
          new THREE.MeshStandardMaterial({ color: 0x451a03 }),
        );
        grinder.position.set(0.2, 1.5, 0);
        cg.add(grinder);

        for (let c = 0; c < 4; c++) {
          const cup = new THREE.Mesh(
            new THREE.CylinderGeometry(0.14, 0.11, 0.22, 10),
            new THREE.MeshStandardMaterial({ color: 0xf8fafc }),
          );
          cup.position.set(1.4 + c * 0.36, 1.26, 0.15);
          cg.add(cup);
        }
      } else {
        // Bakery: 2 large glass display cases filled with cakes, donuts, macarons!
        [-1.6, 1.4].forEach((gx) => {
          const glass = new THREE.Mesh(
            new THREE.BoxGeometry(2.4, 0.95, 0.95),
            new THREE.MeshStandardMaterial({
              color: 0xbae6fd,
              transparent: true,
              opacity: 0.32,
              roughness: 0.1,
            }),
          );
          glass.position.set(gx, 1.62, 0);
          cg.add(glass);

          [0xf472b6, 0xfbbf24, 0xfb7185, 0x34d399].forEach((col, j) => {
            const cake = new THREE.Mesh(
              new THREE.CylinderGeometry(0.24, 0.26, 0.22, 14),
              new THREE.MeshStandardMaterial({ color: col }),
            );
            cake.position.set(gx - 0.75 + j * 0.5, 1.32, 0.12);
            cg.add(cake);

            const donut = new THREE.Mesh(
              new THREE.TorusGeometry(0.16, 0.06, 8, 16),
              new THREE.MeshStandardMaterial({ color: col }),
            );
            donut.rotation.x = Math.PI / 2;
            donut.position.set(gx - 0.75 + j * 0.5, 1.66, -0.1);
            cg.add(donut);
          });
        });
      }

      cg.add(makeBarista(baristaColor, 0, 1.2));
      scene.add(cg);
    }

    buildCounter(COUNTERS.milktea.x, COUNTERS.milktea.z, 0xec4899, 0xec4899, 'milktea');
    buildCounter(COUNTERS.coffee.x, COUNTERS.coffee.z, 0xf59e0b, 0x92400e, 'coffee');
    buildCounter(COUNTERS.cake.x, COUNTERS.cake.z, 0x34d399, 0x10b981, 'cake');

    // Lounge Cafe Tables & Sofas on Floor 1
    LOUNGE_TABLES.forEach((lt) => {
      const lg = new THREE.Group();
      lg.position.set(lt.x, 0.24, lt.z);
      const rug = new THREE.Mesh(
        new THREE.CylinderGeometry(2.6, 2.6, 0.05, 24),
        new THREE.MeshStandardMaterial({ color: isDark ? 0x2b2118 : 0xf5e6d3 }),
      );
      rug.position.y = 0.02;
      const tbl = new THREE.Mesh(
        new THREE.CylinderGeometry(1.25, 1.25, 0.12, 24),
        new THREE.MeshStandardMaterial({ color: 0x92400e }),
      );
      tbl.position.y = 0.8;
      const leg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.26, 0.78, 12),
        new THREE.MeshStandardMaterial({ color: 0x334155 }),
      );
      leg.position.y = 0.39;
      const centerpieceCake = new THREE.Mesh(
        new THREE.CylinderGeometry(0.34, 0.36, 0.2, 14),
        new THREE.MeshStandardMaterial({ color: 0xf472b6 }),
      );
      centerpieceCake.position.set(0, 0.96, 0);
      lg.add(rug, tbl, leg, centerpieceCake);
      scene.add(lg);
    });

    // Decorative Office Plants (both floors)
    scene.add(makePlant(-15, 0.24, 14));
    scene.add(makePlant(15, 0.24, 14));
    scene.add(makePlant(-15, FLOOR2_Y, -11.5));
    scene.add(makePlant(15, FLOOR2_Y, -11.5));

    // Character Rigs Map
    const rigs = new Map<string, CharacterRig>();

    let camAngle = 0.25;
    let camPitch = 0.45;
    let camDist = 38;
    let lookTarget = new THREE.Vector3(0, 2.6, 1.0);
    let isDragging = false;
    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      camAngle -= dx * 0.008;
      camPitch = Math.max(0.18, Math.min(1.25, camPitch + dy * 0.006));
    };
    const onPointerUp = () => {
      isDragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      camDist = Math.max(14, Math.min(64, camDist + e.deltaY * 0.025));
    };

    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: false });

    const clock = new THREE.Clock();
    let frameId = 0;
    let frameCount = 0;

    const syncRigs = (list: AgentMember[]) => {
      const ids = new Set(list.map((m) => m.id));
      for (const [id, rig] of rigs.entries()) {
        if (!ids.has(id)) {
          scene.remove(rig.group);
          rigs.delete(id);
        }
      }
      list.forEach((m) => {
        if (!rigs.has(m.id)) {
          const rig = makeCharacterRig(m);
          const st = STATION_COORDS[m.station] || STATION_COORDS.code;
          rig.group.position.set(st.x, st.y, st.z + 1.2);
          scene.add(rig.group);
          rigs.set(m.id, rig);
        }
      });
    };

    const animate = () => {
      frameId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.getElapsedTime();
      const list = membersRef.current;
      syncRigs(list);

      if (autoRotateRef.current && !isDragging) {
        camAngle += dt * 0.12;
      }

      const desiredTarget =
        focusRef.current === 'floor1'
          ? new THREE.Vector3(0, 1.4, 8.5)
          : focusRef.current === 'floor2'
            ? new THREE.Vector3(0, FLOOR2_Y + 1.2, -5.0)
            : new THREE.Vector3(0, 2.6, 1.0);
      lookTarget.lerp(desiredTarget, dt * 4);

      camera.position.x = lookTarget.x + Math.sin(camAngle) * Math.cos(camPitch) * camDist;
      camera.position.y = lookTarget.y + Math.sin(camPitch) * camDist;
      camera.position.z = lookTarget.z + Math.cos(camAngle) * Math.cos(camPitch) * camDist;
      camera.lookAt(lookTarget);

      const nextLabels: ProjectedLabel[] = [];
      const w = container.clientWidth;
      const h = container.clientHeight;

      list.forEach((m, idx) => {
        const rig = rigs.get(m.id);
        if (!rig) return;

        const ph = t * 9 + rig.phase;
        const st = STATION_COORDS[m.station] || STATION_COORDS.code;
        const isRelaxing = m.state === 'done';
        const order = m.snackOrder || 'combo';
        rig.coffeeCup.visible = isRelaxing && order === 'coffee';
        rig.bubbleTeaCup.visible = isRelaxing && (order === 'milktea' || order === 'combo');
        rig.cakeSlice.visible = isRelaxing && (order === 'cake' || order === 'combo');
        rig.torso.rotation.x = 0;

        let targetX = st.x;
        let targetY = st.y;
        let targetZ = st.z + 1.2;

        const moveXZ = (tx: number, ty: number, tz: number, speed: number) => {
          const dx = tx - rig.group.position.x;
          const dz = tz - rig.group.position.z;
          const dist = Math.hypot(dx, dz);
          rig.group.position.y += (ty - rig.group.position.y) * Math.min(1, dt * 4.5);
          if (dist > 0.25) {
            rig.group.position.x += (dx / dist) * dt * speed;
            rig.group.position.z += (dz / dist) * dt * speed;
            rig.group.rotation.y = Math.atan2(dx, dz);
            rig.legL.rotation.x = Math.sin(ph) * 0.65;
            rig.legR.rotation.x = -Math.sin(ph) * 0.65;
            return false;
          }
          return true;
        };

        if (m.state === 'running') {
          const dest = STATION_COORDS[RUN_TRACK[rig.runTargetIdx % RUN_TRACK.length]];
          const arrived = moveXZ(dest.x, dest.y, dest.z, 5.8);
          if (arrived) rig.runTargetIdx = (rig.runTargetIdx + 1) % RUN_TRACK.length;
          rig.armL.rotation.x = -Math.sin(ph) * 0.75;
          rig.armR.rotation.x = Math.sin(ph) * 0.75;
        } else if (m.state === 'discussing') {
          const angle = (idx / Math.max(list.length, 1)) * Math.PI * 2;
          targetX = Math.cos(angle) * 4.1;
          targetZ = -2.5 + Math.sin(angle) * 4.1;
          const arrived = moveXZ(targetX, FLOOR2_Y, targetZ, 4.8);
          if (arrived) {
            rig.group.rotation.y = Math.atan2(-targetX, -2.5 - targetZ);
            rig.legL.rotation.x = 0;
            rig.legR.rotation.x = 0;
            rig.armL.rotation.x = -0.6 + Math.sin(t * 6 + idx) * 0.25;
            rig.armR.rotation.x = -0.5 + Math.cos(t * 5 + idx) * 0.25;
          }
        } else if (m.state === 'sitting') {
          const arrived = moveXZ(st.x, st.y, st.z + 0.52, 4.8);
          if (arrived) {
            rig.group.rotation.y = Math.PI;
            rig.group.position.y = st.y - 0.14;
            rig.legL.rotation.x = -Math.PI / 2.2;
            rig.legR.rotation.x = -Math.PI / 2.2;
            rig.armL.rotation.x = -0.9 + Math.sin(t * 14 + idx) * 0.14;
            rig.armR.rotation.x = -0.9 + Math.cos(t * 14 + idx) * 0.14;
          }
        } else if (m.state === 'preparing') {
          const angle = (idx / Math.max(list.length, 1)) * Math.PI * 2;
          targetX = Math.cos(angle) * 5.8;
          targetZ = -2.5 + Math.sin(angle) * 5.8;
          const arrived = moveXZ(targetX, FLOOR2_Y, targetZ, 5.0);
          if (arrived) {
            rig.group.rotation.y = Math.atan2(-targetX, -2.5 - targetZ);
            rig.legL.rotation.x = 0;
            rig.legR.rotation.x = 0;
          }
          rig.armL.rotation.x = -2.3 + Math.sin(t * 7 + idx) * 0.2;
          rig.armR.rotation.x = -2.3 - Math.sin(t * 7 + idx) * 0.2;
        } else if (m.state === 'ordering') {
          const ctr = COUNTERS[order] || COUNTERS.coffee;
          const spread = ((idx % 3) - 1) * 1.3;
          const arrived = moveXZ(ctr.x + spread, 0.24, ctr.z - 1.55, 5.2);
          if (arrived) {
            rig.group.rotation.y = 0;
            rig.legL.rotation.x = 0;
            rig.legR.rotation.x = 0;
            rig.armR.rotation.x = -1.35 + Math.sin(t * 5 + idx) * 0.25;
            rig.armL.rotation.x = -0.35;
          }
        } else if (m.state === 'done') {
          const tbl = LOUNGE_TABLES[idx % LOUNGE_TABLES.length];
          const seatAngle = ((idx / Math.max(list.length, 1)) * Math.PI * 2) + 0.5;
          const tx = tbl.x + Math.cos(seatAngle) * 1.9;
          const tz = tbl.z + Math.sin(seatAngle) * 1.9;
          const arrived = moveXZ(tx, 0.24, tz, 4.6);
          if (arrived) {
            rig.group.rotation.y = Math.atan2(tbl.x - tx, tbl.z - tz);
            rig.group.position.y = 0.08;
            rig.torso.rotation.x = -0.18;
            rig.legL.rotation.x = -Math.PI / 3.2;
            rig.legR.rotation.x = -Math.PI / 3.2;
            const sip = Math.max(0, Math.sin(t * 2.2 + idx));
            const bite = Math.max(0, Math.cos(t * 2.2 + idx));
            rig.armR.rotation.x = -0.7 - sip * 0.95;
            rig.armL.rotation.x = -0.7 - bite * 0.95;
          }
        } else {
          const arrived = moveXZ(st.x, st.y, st.z + 1.3, 4.0);
          if (arrived) {
            rig.legL.rotation.x = 0;
            rig.legR.rotation.x = 0;
            rig.armL.rotation.x = Math.sin(t * 1.5 + idx) * 0.08;
            rig.armR.rotation.x = -Math.sin(t * 1.5 + idx) * 0.08;
          }
        }

        if (frameCount % 2 === 0) {
          const headWorld = new THREE.Vector3();
          rig.head.getWorldPosition(headWorld);
          headWorld.y += 0.65;
          headWorld.project(camera);
          const visible = headWorld.z < 1 && headWorld.z > -1;
          nextLabels.push({
            id: m.id,
            name: m.name,
            title: m.title,
            color: m.color,
            state: m.state,
            currentAction: m.currentAction,
            speech: m.speech,
            x: (headWorld.x * 0.5 + 0.5) * w,
            y: (-headWorld.y * 0.5 + 0.5) * h,
            visible,
          });
        }
      });

      if (frameCount % 2 === 0) {
        setLabels(nextLabels);
      }
      frameCount += 1;

      renderer.render(scene, camera);
    };

    animate();

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const cw = container.clientWidth;
      const ch = Math.max(container.clientHeight, 1);
      camera.aspect = cw / ch;
      camera.updateProjectionMatrix();
      renderer.setSize(cw, ch);
    });
    ro.observe(container);

    return () => {
      cancelAnimationFrame(frameId);
      ro.disconnect();
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('wheel', onWheel);
      renderer.dispose();
      if (dom.parentNode === container) {
        container.removeChild(dom);
      }
    };
  }, []);

  return (
    <div className="viewport-3d" ref={containerRef}>
      <div className="overlay-labels">
        {labels.map(
          (l) =>
            l.visible && (
              <div
                key={l.id}
                className="agent-tag"
                style={{ left: `${l.x}px`, top: `${l.y}px` }}
                onClick={() => onSelectMember?.(l.id)}
              >
                {l.speech && <div className="speech-bubble">{l.speech}</div>}
                <div className="name-badge">
                  <span className="dot" style={{ background: l.color }} />
                  <span>{l.name}</span>
                  <span style={{ opacity: 0.7 }}>· {l.state}</span>
                </div>
              </div>
            ),
        )}
      </div>
    </div>
  );
};
