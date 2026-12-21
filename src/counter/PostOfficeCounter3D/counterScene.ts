/**
 * counterScene.ts — procedural 3D post-office counter (Three.js, no external assets).
 * Curved blue/yellow service counter, parcel shelf, parcel kiosk, info screens, plants.
 * Motion: parcels jiggle now and then, a customer walks in, stops at the counter and leaves.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  DEFAULT_COLORS,
  drawBird,
  drawEmblem,
  makeGroundAlpha,
  makeLabelTexture,
  makeShadowTexture,
  makeWorker,
  mergeStatic,
  type PostalBrandColors,
} from '../PostalTruckHero3D/postalScene';

export interface CounterSceneOptions {
  colors?: Partial<PostalBrandColors>;
  fontFamily?: string;
  quality?: 'high' | 'low';
}

export interface CounterScene {
  root: THREE.Group;
  update(time: number): void;
  dispose(): void;
}

const LOOP = 16;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v: number) => v * v * (3 - 2 * v);
const phase = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));

export function createCounterScene(options: CounterSceneOptions = {}): CounterScene {
  const C = { ...DEFAULT_COLORS, ...options.colors };
  const font = options.fontFamily ?? "Vazirmatn, Tahoma, 'Segoe UI', sans-serif";
  const low = options.quality === 'low';
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(o: T) => (disposables.push(o), o);
  const std = (color: string, rough = 0.6, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
    track(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, ...extra }));

  const M = {
    blue: std(C.blue, 0.42),
    blueDeep: std(C.blueDeep, 0.5),
    navy: std('#1A2A4F', 0.55),
    accent: std(C.accent, 0.42),
    cream: std('#F3E7CF', 0.45),
    wall: std('#F6F7FA', 0.85),
    wallTrim: std('#DFE4EC', 0.7),
    dark: std('#2A3039', 0.6),
    steel: std('#C3CAD4', 0.35, { metalness: 0.5 }),
    silver: std('#DDE2E8', 0.3, { metalness: 0.4 }),
    card: std('#FFFFFF', 0.8),
    cardboard: std(C.cardboard, 0.8),
    orange: std('#F29A2E', 0.6),
    pot: std('#F0922B', 0.5),
    soil: std('#5A4030', 0.95),
    leaf: std('#4FAE5A', 0.6, { side: THREE.DoubleSide }),
    leafDark: std('#3A8F4A', 0.6, { side: THREE.DoubleSide }),
    skin: std('#D7A27C', 0.7),
    reflect: std('#C9CED6', 0.3, { metalness: 0.6 }),
    glass: std('#1C2A3F', 0.1, { metalness: 0.3 }),
    light: std('#FFF6DD', 0.3, { emissive: new THREE.Color('#FFE7A8'), emissiveIntensity: 0.8 }),
  };

  /* ---------- textures ---------- */
  const shadowTex = track(makeShadowTexture());
  const groundAlpha = track(makeGroundAlpha());
  const emblem = track(makeBirdTexture(C.accent));
  const labelTex = track(makeLabelTexture(C.blue));
  const floorTex = track(makeFloorTexture());
  floorTex.repeat.set(6, 6);
  const screens = makeScreens(C, font);
  screens.forEach((t) => track(t.texture));
  if (typeof document !== 'undefined' && (document as any).fonts?.load)
    Promise.race([(document as any).fonts.load(`700 40px ${font}`, 'پست'), new Promise((r) => setTimeout(r, 2500))]).then(() =>
      screens.forEach((s) => s.redraw()),
    );

  const decalMat = (map: THREE.Texture, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
    track(new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...extra }));
  const screenMat = (map: THREE.Texture, glow = 0.55) =>
    track(new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: new THREE.Color('#FFFFFF'), emissiveIntensity: glow, roughness: 0.25, polygonOffset: true, polygonOffsetFactor: -2 }));

  const G = {
    box: track(new THREE.BoxGeometry(1, 1, 1)),
    parcel: track(new RoundedBoxGeometry(1, 1, 1, low ? 1 : 2, 0.08)),
    plane: track(new THREE.PlaneGeometry(1, 1)),
    pole: track(new THREE.CylinderGeometry(1, 1, 1, 18)),
  };

  const bevelCache = new Map<string, THREE.BufferGeometry>();
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    return m;
  };
  /** Rounded box from extents (bevel scales with the smallest side). */
  const slab = (mat: THREE.Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
    const w = x1 - x0, h = y1 - y0, d = z1 - z0;
    const m = Math.min(w, h, d);
    if (low || m < 0.05) return mesh(G.box, mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, w, h, d);
    const k = `${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}`;
    let g = bevelCache.get(k);
    if (!g) bevelCache.set(k, (g = track(new RoundedBoxGeometry(w, h, d, 2, Math.min(0.06, m * 0.35)))));
    return mesh(g, mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  };
  const shadowMats = new Map<number, THREE.Material>();
  const shadow = (w: number, d: number, opacity: number, x: number, z: number, y = 0.012) => {
    const k = Math.round(opacity * 100);
    let mat = shadowMats.get(k);
    if (!mat)
      shadowMats.set(
        k,
        (mat = track(new THREE.MeshBasicMaterial({ map: shadowTex, color: '#0D1B33', transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }))),
      );
    const s = new THREE.Mesh(G.plane, mat);
    s.rotation.x = -Math.PI / 2;
    s.scale.set(w, d, 1);
    s.position.set(x, y, z);
    s.renderOrder = 1;
    return s;
  };
  const flat = (mat: THREE.Material, w: number, h: number, x: number, y: number, z: number, ry = 0) => {
    const m = new THREE.Mesh(G.plane, mat);
    m.scale.set(w, h, 1);
    m.rotation.y = ry;
    m.position.set(x, y, z);
    return m;
  };

  const root = new THREE.Group();
  root.name = 'PostOfficeCounter3D';

  /* ---------- light ---------- */
  const hemi = new THREE.HemisphereLight('#FFFFFF', '#C3CEDC', 1.1);
  const key = new THREE.DirectionalLight('#FFF1DC', 2.0);
  key.position.set(6, 10, 7);
  const fill = new THREE.DirectionalLight('#D4E3FF', 0.7);
  fill.position.set(-7, 5, 2);
  root.add(hemi, key, fill);

  /* ---------- room: fading ground, tiled floor, two walls ---------- */
  const room = new THREE.Group();
  const ground = new THREE.Mesh(
    track(new THREE.PlaneGeometry(22, 22)),
    track(new THREE.MeshStandardMaterial({ color: '#E6ECF4', roughness: 0.95, alphaMap: groundAlpha, transparent: true, depthWrite: false })),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.004, 0.6);
  ground.renderOrder = -2;
  root.add(ground);
  const floor = new THREE.Mesh(
    track(new THREE.PlaneGeometry(6.4, 6.4)),
    track(new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -1 })),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.renderOrder = -1;
  root.add(floor);
  root.add(shadow(7.4, 7.4, 0.16, 0, 0, 0.004));
  const W0 = -3.2;
  room.add(slab(M.wall, W0 - 0.16, W0, 0, 3.4, W0 - 0.16, 1.7)); // left wall
  room.add(slab(M.wall, W0 - 0.16, 2.7, 0, 3.4, W0 - 0.16, W0)); // back wall
  room.add(slab(M.wallTrim, W0, W0 + 0.03, 0, 0.14, W0, 1.7));
  room.add(slab(M.wallTrim, W0, 2.7, 0, 0.14, W0, W0 + 0.03));

  // notice board on the left wall
  room.add(slab(M.silver, W0, W0 + 0.08, 0.9, 2.95, -0.5, 1.45));
  room.add(flat(screenMat(screens[0].texture, 0.08), 1.86, 1.95, W0 + 0.085, 1.925, 0.475, Math.PI / 2));
  room.add(slab(M.steel, W0 + 0.02, W0 + 0.12, 0.86, 0.9, -0.45, 1.4)); // marker ledge
  // info screen above the shelf (left wall)
  room.add(slab(M.navy, W0, W0 + 0.07, 2.0, 3.05, -2.75, -1.05));
  room.add(flat(screenMat(screens[1].texture), 1.6, 0.98, W0 + 0.075, 2.525, -1.9, Math.PI / 2));
  // wall TV on the back wall, on an arm
  room.add(slab(M.steel, 1.85, 1.95, 2.2, 2.3, W0, W0 + 0.22));
  room.add(slab(M.navy, 1.4, 2.45, 1.75, 2.7, W0 + 0.2, W0 + 0.27));
  room.add(flat(screenMat(screens[2].texture), 0.98, 0.88, 1.925, 2.225, W0 + 0.275));

  // shelving with parcels against the left wall
  const sx0 = W0 + 0.02, sx1 = W0 + 0.55, sz0 = -2.75, sz1 = -1.05;
  room.add(slab(M.cream, sx0, sx1, 0, 1.85, sz0, sz0 + 0.06));
  room.add(slab(M.cream, sx0, sx1, 0, 1.85, sz1 - 0.06, sz1));
  for (const y of [0.05, 0.62, 1.2, 1.78]) room.add(slab(M.cream, sx0, sx1, y, y + 0.06, sz0, sz1));
  room.add(slab(M.accent, sx1 - 0.02, sx1 + 0.01, 1.66, 1.78, sz0, sz1)); // label strip
  root.add(shadow(1.1, 2.2, 0.25, (sx0 + sx1) / 2 + 0.2, (sz0 + sz1) / 2));

  // parcel kiosk against the back wall
  const kx0 = 0.35, kx1 = 1.45, kz0 = W0, kz1 = W0 + 0.85;
  room.add(slab(M.accent, kx0, kx1, 0, 2.35, kz0, kz1));
  room.add(slab(M.navy, kx0 + 0.14, kx1 - 0.14, 0.55, 2.0, kz1 - 0.02, kz1 + 0.02));
  room.add(flat(screenMat(screens[3].texture, 0.7), 0.7, 0.5, (kx0 + kx1) / 2, 1.62, kz1 + 0.025));
  room.add(slab(M.dark, kx0 + 0.25, kx1 - 0.25, 0.75, 0.9, kz1 + 0.02, kz1 + 0.05)); // parcel slot
  room.add(slab(M.light, kx1 - 0.3, kx1 - 0.2, 1.2, 1.3, kz1 + 0.02, kz1 + 0.04));
  room.add(slab(M.blue, kx1 - 0.02, kx1 + 0.015, 0.1, 2.25, kz0 + 0.1, kz1 - 0.1));
  root.add(shadow(1.6, 1.4, 0.3, (kx0 + kx1) / 2, kz1 - 0.2));

  /* ---------- curved service counter (extruded along an L path) ---------- */
  const counterPath = buildCounterPath();
  const ext = (hw: number, y0: number, y1: number, mat: THREE.Material, bevel = 0) => {
    const shape = offsetShape(counterPath, hw);
    const g = track(
      new THREE.ExtrudeGeometry(shape, {
        depth: y1 - y0 - bevel * 2,
        bevelEnabled: bevel > 0,
        bevelThickness: bevel,
        bevelSize: bevel,
        bevelSegments: 3,
        curveSegments: 4,
      }).rotateX(-Math.PI / 2),
    );
    g.translate(0, y0 + bevel, 0);
    const m = new THREE.Mesh(g, mat);
    m.matrixAutoUpdate = false;
    return m;
  };
  const counter = new THREE.Group();
  counter.add(ext(0.36, 0, 0.12, M.navy));
  counter.add(ext(0.4, 0.12, 1.0, M.blue));
  counter.add(ext(0.414, 0.4, 0.5, M.accent));
  counter.add(ext(0.47, 0.98, 1.08, M.cream, 0.03));
  root.add(counter);
  root.add(shadow(4.6, 4.6, 0.38, -0.3, 0.9));
  // emblem on the front face
  root.add(flat(decalMat(emblem), 0.62, 0.62, 1.15, 0.73, 1.8 + 0.402));

  // on the counter: monitor (seen from behind), keyboard, card terminal, parcels
  const TOP = 1.08;
  root.add(slab(M.silver, -0.05, 0.25, TOP, TOP + 0.03, 1.62, 1.86));
  root.add(slab(M.silver, 0.06, 0.14, TOP, TOP + 0.4, 1.74, 1.8));
  root.add(slab(M.silver, -0.32, 0.52, TOP + 0.32, TOP + 0.85, 1.66, 1.74));
  root.add(slab(M.glass, -0.29, 0.49, TOP + 0.35, TOP + 0.82, 1.65, 1.66));
  root.add(slab(M.dark, -0.25, 0.45, TOP, TOP + 0.03, 1.4, 1.55));
  root.add(slab(M.accent, 0.95, 1.25, TOP, TOP + 0.1, 1.68, 1.92));
  root.add(slab(M.dark, 1.0, 1.2, TOP + 0.1, TOP + 0.11, 1.72, 1.82));

  const jiggly: { g: THREE.Group; base: THREE.Vector3; seed: number; h: number }[] = [];
  const parcel = (x: number, y: number, z: number, w: number, h: number, d: number, ry: number, mat: THREE.Material = M.cardboard, wiggle = true) => {
    const g = new THREE.Group();
    g.add(mesh(G.parcel, mat, 0, h / 2, 0, w, h, d));
    g.add(mesh(G.box, M.accent, 0, h / 2, 0, w + 0.012, h + 0.012, Math.min(0.1, d * 0.22)));
    g.add(mesh(G.plane, decalMat(labelTex), w * 0.12, h * 0.55, d / 2 + 0.004, Math.min(0.22, w * 0.45), Math.min(0.15, h * 0.4), 1));
    g.position.set(x, y, z);
    g.rotation.y = ry;
    root.add(g);
    if (wiggle) jiggly.push({ g, base: g.position.clone(), seed: jiggly.length * 1.7 + 0.4, h });
    return g;
  };
  parcel(-1.55, TOP, 1.05, 0.62, 0.24, 0.5, 0.1);
  parcel(-1.5, TOP + 0.24, 1.0, 0.54, 0.22, 0.44, -0.08);
  parcel(-1.45, TOP, -0.2, 0.46, 0.62, 0.48, 0.15);
  parcel(1.75, TOP, 1.78, 0.7, 0.42, 0.56, -0.12);
  // parcels on the shelves (orange postal boxes)
  for (const [y, n] of [
    [0.11, 4],
    [0.68, 5],
    [1.26, 4],
  ] as const)
    for (let i = 0; i < n; i++) {
      const h = 0.36 + ((i * 37) % 3) * 0.05;
      parcel(W0 + 0.3, y, sz0 + 0.22 + i * ((sz1 - sz0 - 0.4) / (n - 1)), 0.38, h, 0.28, 0, M.orange, (i + n) % 2 === 0);
    }

  /* ---------- plants ---------- */
  const plants: THREE.Group[] = [];
  const plant = (x: number, z: number, s: number) => {
    const g = new THREE.Group();
    const potGeo = track(
      new THREE.LatheGeometry(
        [new THREE.Vector2(0, 0), new THREE.Vector2(0.2, 0), new THREE.Vector2(0.25, 0.5), new THREE.Vector2(0.28, 0.56), new THREE.Vector2(0.24, 0.56), new THREE.Vector2(0, 0.5)],
        24,
      ),
    );
    g.add(new THREE.Mesh(potGeo, M.pot));
    const soil = new THREE.Mesh(G.pole, M.soil);
    soil.scale.set(0.23, 0.02, 0.23);
    soil.position.y = 0.52;
    g.add(soil);
    const leafGeo = track(new THREE.SphereGeometry(1, 14, 10));
    const stems = new THREE.Group();
    stems.position.y = 0.5;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + i * 0.37;
      const tilt = 0.28 + (i % 3) * 0.2;
      const len = 0.45 + (i % 4) * 0.14;
      const stem = new THREE.Group();
      stem.rotation.set(Math.sin(a) * tilt, 0, -Math.cos(a) * tilt);
      const st = new THREE.Mesh(G.pole, M.leafDark);
      st.scale.set(0.014, len, 0.014);
      st.position.y = len / 2;
      stem.add(st);
      // broad, pointed leaf leaning outward
      const leaf = new THREE.Mesh(leafGeo, i % 2 ? M.leaf : M.leafDark);
      leaf.scale.set(0.15, 0.34, 0.022);
      leaf.position.y = len + 0.26;
      leaf.rotation.set(0, a + Math.PI / 2, 0);
      const tip = new THREE.Group();
      tip.rotation.x = 0.35;
      tip.add(leaf);
      stem.add(tip);
      stem.userData.base = stem.rotation.clone();
      stem.userData.seed = i;
      stems.add(stem);
    }
    g.add(stems);
    g.scale.setScalar(s);
    g.position.set(x, 0, z);
    root.add(g);
    root.add(shadow(0.9 * s, 0.9 * s, 0.35, x, z));
    plants.push(stems);
  };
  plant(-2.55, 2.35, 1.05);
  plant(2.85, 0.75, 1.0);

  /* ---------- customer ---------- */
  const person = makeWorker(M as unknown as Record<string, THREE.Material>, track, {});
  // civilian colours: swap uniform for a teal jacket and keep the parcel
  person.group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if (m.material === M.blue) m.material = std('#2E8C8A', 0.6);
    else if (m.material === M.accent) m.material = std('#E9EEF4', 0.6);
    else if (m.material === M.reflect) m.material = std('#E9EEF4', 0.6);
  });
  const held = new THREE.Group();
  held.add(mesh(G.parcel, M.cardboard, 0, 0, 0, 0.42, 0.3, 0.36), mesh(G.box, M.accent, 0, 0, 0, 0.432, 0.312, 0.08));
  held.position.set(0, 1.05, 0.32);
  person.group.add(held);
  root.add(person.group);
  const personShadow = shadow(0.9, 0.9, 0.35, 0, 0);
  root.add(personShadow);
  const PATH_Z = 3.05;
  const STOP_X = 0.9;

  // bake static pieces
  track({ dispose: mergeStatic(room) });
  root.add(room);

  /* ---------- animation ---------- */
  const update = (time: number) => {
    const tc = ((time % LOOP) + LOOP) % LOOP;

    // parcels: short jiggle bursts at different moments
    for (const j of jiggly) {
      const burst = Math.pow(Math.max(0, Math.sin(time * 0.55 + j.seed)), 14);
      const w = Math.sin(time * 16 + j.seed * 3) * burst;
      j.g.rotation.z = 0.05 * w;
      j.g.rotation.x = 0.03 * Math.sin(time * 13 + j.seed) * burst;
      j.g.position.y = j.base.y + 0.025 * Math.abs(w);
      j.g.scale.y = 1 - 0.04 * Math.abs(w);
    }

    // plants sway
    if (!low)
      for (const stems of plants)
        stems.children.forEach((s) => {
          const b = s.userData.base as THREE.Euler;
          s.rotation.x = b.x + 0.04 * Math.sin(time * 1.1 + s.userData.seed);
          s.rotation.z = b.z + 0.04 * Math.cos(time * 0.9 + s.userData.seed * 1.3);
        });

    // customer: in from the right, stops at the counter, leaves to the left
    let x = 99;
    let face = -Math.PI / 2; // walking toward -X
    let walking = false;
    let pause = 0;
    if (tc < 4.5) {
      x = 8 + (STOP_X - 8) * easeOut(tc / 4.5);
      walking = true;
    } else if (tc < 7.5) {
      x = STOP_X;
      pause = smooth(phase(tc, 4.5, 5.0)) * (1 - smooth(phase(tc, 7.0, 7.5)));
      face = -Math.PI / 2 + pause * (-Math.PI / 2); // turn to the counter (-Z)
    } else if (tc < 13) {
      x = STOP_X + (-8 - STOP_X) * easeIn((tc - 7.5) / 5.5);
      walking = true;
    }
    person.group.visible = x < 50;
    personShadow.visible = person.group.visible;
    const bob = walking ? Math.abs(Math.sin(tc * 7.2)) * 0.03 : 0;
    person.group.position.set(x, bob, PATH_Z);
    person.group.rotation.y = face;
    personShadow.position.set(x, 0.012, PATH_Z);
    const stride = walking ? Math.sin(tc * 7.2) * 0.55 : 0;
    person.legL.rotation.x = stride;
    person.legR.rotation.x = -stride;
    person.armL.rotation.x = -1.1;
    person.armR.rotation.x = -1.1 + (pause > 0.5 ? 0.15 * Math.sin(tc * 3) : 0);
    person.head.rotation.y = walking ? 0.15 * Math.sin(tc * 0.8) : -0.2 * pause;
    person.torso.scale.y = 1 + 0.012 * Math.sin(time * 2);
  };
  update(5.5);

  return {
    root,
    update,
    dispose() {
      disposables.forEach((d) => d.dispose());
      root.clear();
    },
  };
}

const easeOut = (v: number) => 1 - Math.pow(1 - clamp01(v), 2.2);
const easeIn = (v: number) => Math.pow(clamp01(v), 2.2);

/* ---------- counter geometry ---------- */

/** Centre line of the L-shaped counter: back along -Z, rounded corner, front along +X. */
function buildCounterPath() {
  const x0 = -1.5;
  const zFront = 1.8;
  const R = 1.25;
  const cx = x0 + R;
  const cz = zFront - R;
  const out: THREE.Vector2[] = [new THREE.Vector2(x0, -2.25), new THREE.Vector2(x0, cz)];
  for (let i = 1; i < 28; i++) {
    const t = (i / 28) * (Math.PI / 2);
    out.push(new THREE.Vector2(cx - Math.cos(t) * R, cz + Math.sin(t) * R));
  }
  out.push(new THREE.Vector2(cx, zFront), new THREE.Vector2(2.15, zFront));
  return out;
}

/** Closed outline at half-width hw around the (x, z) centre line, as a Shape in (x, -z). */
function offsetShape(path: THREE.Vector2[], hw: number) {
  const left: THREE.Vector2[] = [];
  const right: THREE.Vector2[] = [];
  for (let i = 0; i < path.length; i++) {
    const p = path[i];
    const a = path[Math.max(0, i - 1)];
    const b = path[Math.min(path.length - 1, i + 1)];
    const t = new THREE.Vector2().subVectors(b, a).normalize();
    const n = new THREE.Vector2(-t.y, t.x);
    left.push(new THREE.Vector2(p.x + n.x * hw, p.y + n.y * hw));
    right.push(new THREE.Vector2(p.x - n.x * hw, p.y - n.y * hw));
  }
  const ring = [...left, ...right.reverse()];
  const shape = new THREE.Shape();
  ring.forEach((v, i) => (i === 0 ? shape.moveTo(v.x, -v.y) : shape.lineTo(v.x, -v.y)));
  shape.closePath();
  return shape;
}

/* ---------- textures ---------- */

function makeBirdTexture(color: string) {
  const c = cv(256, 256);
  drawBird(c.getContext('2d')!, 128, 128, 240, color);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function cv(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function makeFloorTexture() {
  const c = cv(256, 256);
  const g = c.getContext('2d')!;
  g.fillStyle = '#D3DAE4';
  g.fillRect(0, 0, 256, 256);
  const shades = ['#ECF0F5', '#E6EBF1', '#EFF2F6', '#E8EDF3'];
  for (let y = 0; y < 2; y++)
    for (let x = 0; x < 2; x++) {
      g.fillStyle = shades[y * 2 + x];
      g.fillRect(x * 128 + 2, y * 128 + 2, 124, 124);
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Notice board, info screen, wall TV, kiosk screen — drawn text, redrawn once the font loads. */
function makeScreens(C: PostalBrandColors, font: string) {
  const make = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
    const c = cv(w, h);
    const g = c.getContext('2d')!;
    const texture = new THREE.CanvasTexture(c);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    const redraw = () => {
      g.clearRect(0, 0, w, h);
      g.save();
      draw(g);
      g.restore();
      texture.needsUpdate = true;
    };
    redraw();
    return { texture, redraw };
  };
  const lines = (g: CanvasRenderingContext2D, x: number, y: number, w: number, n: number, gap: number, color: string) => {
    g.fillStyle = color;
    for (let i = 0; i < n; i++) g.fillRect(x + (i % 3 === 2 ? w * 0.3 : 0), y + i * gap, w * (i % 3 === 2 ? 0.7 : 1), gap * 0.32);
  };
  const rtl = (g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, weight: number, color: string) => {
    g.direction = 'rtl';
    g.textAlign = 'right';
    g.fillStyle = color;
    g.font = `${weight} ${size}px ${font}`;
    g.fillText(text, x, y);
  };
  // 0: notice board (white, two columns of a form)
  const notice = make(512, 536, (g) => {
    g.fillStyle = '#FFFFFF';
    g.fillRect(0, 0, 512, 536);
    g.fillStyle = '#E6EAF0';
    g.fillRect(256, 0, 3, 536);
    drawEmblem(g, 470, 50, 26, C);
    rtl(g, 'راهنمای ارسال', 430, 62, 30, 800, C.blueDeep);
    lines(g, 280, 110, 200, 10, 34, '#B9C2CF');
    rtl(g, 'تعرفه‌ها', 236, 62, 26, 800, C.blueDeep);
    lines(g, 24, 110, 200, 6, 34, '#B9C2CF');
    g.fillStyle = C.accent;
    g.fillRect(24, 330, 200, 8);
    lines(g, 24, 360, 200, 5, 30, '#C8CFD9');
  });
  // 1: info screen (navy, yellow corner)
  const info = make(512, 312, (g) => {
    g.fillStyle = C.blueDeep;
    g.fillRect(0, 0, 512, 312);
    g.fillStyle = C.accent;
    g.beginPath();
    g.moveTo(512, 0);
    g.lineTo(330, 0);
    g.lineTo(512, 120);
    g.closePath();
    g.fill();
    drawEmblem(g, 450, 60, 30, C);
    rtl(g, 'خدمات پستی', 380, 70, 36, 800, '#FFFFFF');
    lines(g, 160, 110, 300, 5, 34, 'rgba(255,255,255,0.55)');
    g.fillStyle = C.accent;
    g.fillRect(30, 250, 140, 30);
  });
  // 2: wall TV
  const tv = make(320, 288, (g) => {
    g.fillStyle = C.blueDeep;
    g.fillRect(0, 0, 320, 288);
    drawEmblem(g, 270, 50, 26, C);
    rtl(g, 'رهگیری مرسوله', 230, 60, 26, 800, '#FFFFFF');
    lines(g, 30, 100, 260, 5, 32, 'rgba(255,255,255,0.5)');
    g.fillStyle = C.accent;
    g.fillRect(30, 250, 110, 18);
  });
  // 3: kiosk screen
  const kiosk = make(280, 200, (g) => {
    const grd = g.createLinearGradient(0, 0, 0, 200);
    grd.addColorStop(0, '#3C7BD9');
    grd.addColorStop(1, C.blue);
    g.fillStyle = grd;
    g.fillRect(0, 0, 280, 200);
    rtl(g, 'تحویل مرسوله', 250, 56, 28, 800, '#FFFFFF');
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.fillRect(30, 100, 220, 34);
    g.fillStyle = C.accent;
    g.fillRect(150, 150, 100, 30);
  });
  return [notice, info, tv, kiosk];
}
