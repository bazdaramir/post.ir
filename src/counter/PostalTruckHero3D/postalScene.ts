/**
 * postalScene.ts
 * Framework-agnostic, procedural Three.js builder for the Iran Post hero scene.
 * Used by the React Three Fiber component (PostalTruckHero3D) and by plain-JS previews.
 *
 * Everything is procedural: zero external models, zero image files.
 * Textures (branding, labels, road markings, soft shadows) are drawn to small canvases at runtime.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { AudioState } from './sound';

/* ------------------------------------------------------------------ */
/* Public types                                                        */
/* ------------------------------------------------------------------ */

export interface PostalBrandColors {
  /** Primary Iran Post blue (livery band, emblem, uniforms). */
  blue: string;
  /** Darker blue for trims. */
  blueDeep: string;
  /** Postal yellow (roof, conveyors, stripes, vests). */
  accent: string;
  /** Vehicle body white. */
  body: string;
  /** Ground colour (fades out to transparent). */
  ground: string;
  /** Asphalt colour. */
  road: string;
  /** Base cardboard colour. */
  cardboard: string;
}

export const DEFAULT_COLORS: PostalBrandColors = {
  blue: '#0B3A99',
  blueDeep: '#00226C',
  accent: '#FCD603',
  body: '#F7F9FC',
  ground: '#E2EAF5',
  road: '#4A5160',
  cardboard: '#D29B5B',
};

export interface PostalSceneOptions {
  colors?: Partial<PostalBrandColors>;
  /** Large wordmark on the truck and the shed sign. */
  title?: string;
  /** Small line under the wordmark. */
  subtitle?: string;
  /** Font stack used for the lettering (Persian-capable). */
  fontFamily?: string;
  /** 'low' trims secondary motion and geometry for phones. */
  quality?: 'high' | 'low';
}

export interface PostalScene {
  root: THREE.Group;
  /** Advance the deterministic, seamless animation to absolute time (seconds). */
  update(time: number): void;
  /** Parcel id under the ray, or null. */
  pick(raycaster: THREE.Raycaster): string | null;
  /** Highlight a parcel (pin marker above it); null clears. */
  select(id: string | null): void;
  /** World position just above the selected parcel; false if none or it is out of sight. */
  selectedPosition(target: THREE.Vector3): boolean;
  /**
   * Fade the truck (only the truck) across a vertical band of the canvas, in device pixels
   * from the left: fully visible at `from`, gone at `to`. Pass null to switch it off.
   */
  setTruckFade(from: number | null, to?: number): void;
  /** Values for the optional soundscape, for the last update(). */
  audio: AudioState;
  dispose(): void;
}

export interface ParcelInfo {
  id: string;
  /** 24-digit sample tracking code. */
  tracking: string;
  service: string;
  status: string;
  from: string;
  to: string;
  weight: string;
  /** Index into `steps` of the current stage. */
  step: number;
  steps: string[];
}

const CITIES = ['تهران', 'اصفهان', 'شیراز', 'مشهد', 'تبریز', 'کرج', 'اهواز', 'قم', 'کرمان', 'رشت', 'یزد', 'همدان', 'ارومیه', 'زاهدان'];
const SERVICES = ['پست پیشتاز', 'پست سفارشی', 'پست ویژه', 'پست امانت'];
const STEPS = ['پذیرش', 'پردازش', 'بارگیری', 'توزیع'];

/** Deterministic SAMPLE data for a parcel id — for the demo only, not real shipments. */
export function parcelInfo(id: string): ParcelInfo {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  const rnd = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
  let tracking = '';
  for (let i = 0; i < 24; i++) tracking += Math.floor(rnd() * 10);
  const from = CITIES[Math.floor(rnd() * CITIES.length)];
  let to = CITIES[Math.floor(rnd() * CITIES.length)];
  if (to === from) to = CITIES[(CITIES.indexOf(from) + 3) % CITIES.length];
  const kind = id[0];
  const byKind: Record<string, [string, number]> = {
    a: ['در حال بارگیری در خودروی پست', 2],
    b: ['ورود به مرکز پردازش', 1],
    p: ['آماده‌ی بارگیری', 1],
    r: ['در انبار مرکز پردازش', 1],
    t: ['در حال جابه‌جایی', 1],
    c: ['در حال جابه‌جایی', 1],
  };
  const [status, step] = byKind[kind] ?? byKind.p;
  const kg = (0.4 + rnd() * 11.6).toFixed(1);
  return {
    id,
    tracking,
    service: SERVICES[Math.floor(rnd() * SERVICES.length)],
    status,
    from,
    to,
    weight: `${kg.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d]).replace('.', '٫')} کیلوگرم`,
    step,
    steps: STEPS,
  };
}

/** Soft studio reflections from a procedural room (no files). Call once per renderer. */
export function createEnvironment(renderer: THREE.WebGLRenderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const tex = pmrem.fromScene(room, 0.04).texture;
  room.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  });
  pmrem.dispose();
  return tex;
}

/* ------------------------------------------------------------------ */
/* Timeline — one seamless 22 s loop                                   */
/* ------------------------------------------------------------------ */

const LOOP = 22;
const WHEEL_R = 0.44;
// Truck: parked → drives off to the right, out of frame → a few seconds away →
// arrives from the left → parked. No reversing.
const T_DEPART = [7.6, 11.6] as const;
const T_ARRIVE = [15.4, 20.0] as const;
const DEPART_DIST = 30.5;
const LOOP_DIST = 23 * 2 * Math.PI * WHEEL_R; // whole wheel turns per loop: no snap at the seam
const ARRIVE_DIST = LOOP_DIST - DEPART_DIST;
const TRUCK_Z = -0.05;

// Conveyors (always running)
const BELT_SPEED = 0.65;
const MACHINE_X = -8.3; // face of the sorting unit inside the shed
const A_Z = 4.0; // outbound row, turns toward the truck's side door
const A_CORNER_X = 0.05;
const A_HIDE_Z = 0.35;
const A_START_X = -8.9;
const A_LEN = A_CORNER_X - A_START_X + (A_Z - A_HIDE_Z);
const A_TRAVEL = A_LEN / BELT_SPEED;
/** When each outbound parcel slips inside the truck — all while it is parked. */
const A_ARRIVALS = [0.6, 2.0, 3.4, 4.8, 6.2];
/** Side door: slides shut before departure, opens after arrival. */
const T_DOOR_CLOSE = [6.7, 7.5] as const;
const T_DOOR_OPEN = [20.05, 20.8] as const;
const B_Z = 4.95; // inbound row, from the pallet into the shed
const B_START_X = 1.9;
const B_END_X = -8.5;
const B_TRAVEL = (B_START_X - B_END_X) / BELT_SPEED;
const B_EVERY = 4.4;
const B_COUNT = Math.round(LOOP / B_EVERY);
const BELT_TOP = 0.99;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v: number) => v * v * (3 - 2 * v);
const phase = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
const easeInCubic = (v: number) => v * v * v;
const easeOutCubic = (v: number) => 1 - Math.pow(1 - v, 3);
/** Walk profile: short ease-in/out, constant pace in between. */
const easeWalk = (v: number) => {
  const k = 0.15;
  const total = 1 - k;
  if (v < k) return (v * v) / (2 * k) / total;
  if (v > 1 - k) return 1 - ((1 - v) * (1 - v)) / (2 * k) / total;
  return (v - k / 2) / total;
};
const wrap = (t: number) => ((t % LOOP) + LOOP) % LOOP;

/* ------------------------------------------------------------------ */
/* Builder                                                             */
/* ------------------------------------------------------------------ */

export function createPostalScene(options: PostalSceneOptions = {}): PostalScene {
  const C = { ...DEFAULT_COLORS, ...options.colors };
  const title = options.title ?? 'پست';
  const subtitle = options.subtitle ?? 'شرکت ملی پست';
  const font = options.fontFamily ?? "Vazirmatn, 'IRANSans', Tahoma, 'Segoe UI', sans-serif";
  const low = options.quality === 'low';

  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(o: T) => (disposables.push(o), o);

  /* ---------- materials (shared) ---------- */
  const std = (color: string, rough = 0.65, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
    track(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, ...extra }));

  const M = {
    body: std(C.body, 0.38),
    blue: std(C.blue, 0.42),
    blueDeep: std(C.blueDeep, 0.5),
    accent: std(C.accent, 0.45),
    dark: std('#2A3039', 0.7),
    rubber: std('#23272E', 0.85),
    hub: std('#C9CFD8', 0.3, { metalness: 0.6 }),
    glass: std('#1C2A3F', 0.08, { metalness: 0.4 }),
    light: std('#FFF6DD', 0.3, { emissive: new THREE.Color('#FFE7A8'), emissiveIntensity: 1.0 }),
    tail: std('#C8322F', 0.4, { emissive: new THREE.Color('#9E1B17'), emissiveIntensity: 0.5 }),
    apron: std('#FFFFFF', 0.8),
    steel: std('#AEB7C3', 0.4, { metalness: 0.5 }),
    roller: std('#D5DBE3', 0.3, { metalness: 0.6, flatShading: true }),
    wood: std('#C99A63', 0.85),
    card: std('#FFFFFF', 0.82), // instanced colour multiplies this
    cardboard: std(C.cardboard, 0.82),
    tape: std('#E4C894', 0.55),
    skin: std('#D7A27C', 0.7),
    navy: std('#1D2A44', 0.8),
    wall: std('#EEF1F5', 0.8),
    leaf: std('#5DB85C', 0.8, { flatShading: true }),
    leafDark: std('#3E9A55', 0.8, { flatShading: true }),
    trunk: std('#8A6A4E', 0.9),
    plate: std('#FAFAF7', 0.5),
    chrome: std('#E3E7EC', 0.15, { metalness: 0.9 }),
    reflect: std('#C9CED6', 0.3, { metalness: 0.6 }),
    glassLit: std('#2A4566', 0.1, { metalness: 0.3, emissive: new THREE.Color('#33557F'), emissiveIntensity: 0.2 }),
  };

  /* ---------- canvas textures ---------- */
  const shadowTex = track(makeShadowTexture());
  const shadowMats = new Map<number, THREE.MeshBasicMaterial>();
  const shadowMat = (opacity: number) => {
    const key = Math.round(opacity * 100);
    let m = shadowMats.get(key);
    if (!m) {
      m = track(
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          color: '#0D1B33',
          transparent: true,
          opacity,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -4,
          polygonOffsetUnits: -4,
        }),
      );
      shadowMats.set(key, m);
    }
    return m;
  };
  const labelTex = track(makeLabelTexture(C.blue));
  const brand = makeBrandTexture(C, title, subtitle, font);
  track(brand.texture);
  const emblem = track(makeEmblemTexture(C));
  const roadTex = track(makeRoadTexture(C));
  const groundAlpha = track(makeGroundAlpha());
  const tileTex = track(makeTileTexture());
  tileTex.repeat.set(14.8 / 1.2, 5.25 / 1.2);
  (M.apron as THREE.MeshStandardMaterial).map = tileTex;

  const decal = (map: THREE.Texture) =>
    track(new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  const labelMat = track(new THREE.MeshStandardMaterial({ map: labelTex, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }));
  const brandMat = decal(brand.texture);
  const emblemMat = decal(emblem);

  // Redraw the lettering once the web font is available (same texture object).
  if (typeof document !== 'undefined' && (document as any).fonts?.load) {
    Promise.race([(document as any).fonts.load(`800 120px ${font}`, title + subtitle), new Promise((r) => setTimeout(r, 2500))]).then(() =>
      brand.redraw(),
    );
  }

  /* ---------- shared geometries ---------- */
  const G = {
    box: track(new THREE.BoxGeometry(1, 1, 1)),
    parcel: track(new RoundedBoxGeometry(1, 1, 1, low ? 1 : 2, 0.09)),
    plane: track(new THREE.PlaneGeometry(1, 1)),
    tire: track(makeTireGeometry(WHEEL_R, 0.3, low ? 20 : 40)),
    hub: track(new THREE.CylinderGeometry(0.24, 0.24, 0.31, low ? 14 : 24).rotateX(Math.PI / 2)),
    cap: track(new THREE.CylinderGeometry(0.08, 0.08, 0.33, 10).rotateX(Math.PI / 2)),
    arch: track(new THREE.RingGeometry(0.46, 0.56, 20, 1, 0, Math.PI)),
    pole: track(new THREE.CylinderGeometry(1, 1, 1, low ? 10 : 16)),
    canopy: track(new THREE.IcosahedronGeometry(1, low ? 1 : 2)),
  };

  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, sx = 1, sy = 1, sz = 1, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.scale.set(sx, sy, sz);
    m.position.set(x, y, z);
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    return m;
  };
  /**
   * Box from min/max extents. Pieces thicker than ~12 cm get real rounded edges
   * (geometry cached per size and merged later, so the extra cost is triangles only).
   */
  const bevelCache = new Map<string, THREE.BufferGeometry>();
  const slab = (mat: THREE.Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
    const w = x1 - x0, h = y1 - y0, d = z1 - z0;
    const m = Math.min(w, h, d);
    if (low || m < 0.11) return mesh(G.box, mat, w, h, d, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    const k = `${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}`;
    let g = bevelCache.get(k);
    if (!g) {
      g = track(new RoundedBoxGeometry(w, h, d, 2, Math.min(0.085, m * 0.34)));
      bevelCache.set(k, g);
    }
    return mesh(g, mat, 1, 1, 1, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  };
  const shadow = (w: number, d: number, opacity: number, x = 0, y = 0.012, z = 0) => {
    const m = new THREE.Mesh(G.plane, shadowMat(opacity));
    m.rotation.x = -Math.PI / 2;
    m.scale.set(w, d, 1);
    m.position.set(x, y, z);
    m.renderOrder = 1;
    return m;
  };
  const flatDecal = (mat: THREE.Material, w: number, h: number, x: number, y: number, z: number, ry = 0, rx = 0) => {
    const m = new THREE.Mesh(G.plane, mat);
    m.scale.set(w, h, 1);
    m.rotation.set(rx, ry, 0);
    m.position.set(x, y, z);
    return m;
  };

  const root = new THREE.Group();
  root.name = 'PostalTruckHero3D';

  /* ---------- lighting (no shadow maps) ---------- */
  const hemi = new THREE.HemisphereLight('#FFFFFF', '#B9C6D8', 1.0);
  const key = new THREE.DirectionalLight('#FFF1DC', 2.1);
  key.position.set(7, 12, 6);
  const fill = new THREE.DirectionalLight('#D4E3FF', 0.7);
  fill.position.set(-8, 5, -3);
  const rim = new THREE.DirectionalLight('#FFFFFF', 0.5);
  rim.position.set(-2, 6, -9);
  root.add(hemi, key, fill, rim);

  /* ---------- ground: fades to transparent so the road can leave the frame ---------- */
  const world = new THREE.Group();
  const ground = new THREE.Mesh(
    track(new THREE.PlaneGeometry(38, 22)),
    track(new THREE.MeshStandardMaterial({ color: C.ground, roughness: 0.95, alphaMap: groundAlpha, transparent: true, depthWrite: false })),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(-2.5, -0.002, 1.2);
  ground.renderOrder = -2;
  root.add(ground);
  const road = new THREE.Mesh(
    track(new THREE.PlaneGeometry(64, 9.05)),
    track(
      new THREE.MeshStandardMaterial({
        map: roadTex,
        roughness: 0.92,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    ),
  );
  road.rotation.x = -Math.PI / 2;
  road.position.set(-2.5, 0.0, -0.925); // spans z ∈ [-5.45, 3.6]: far sidewalk, road, near sidewalk
  road.renderOrder = -1;
  root.add(road);

  // apron (loading yard) with a yellow/dark kerb toward the road
  world.add(mesh(track(new RoundedBoxGeometry(14.8, 0.12, 5.25, 2, 0.05)), M.apron, 1, 1, 1, -3.0, 0.06, 4.575));
  world.add(slab(M.accent, -10.4, 4.4, 0.0, 0.125, 1.95, 2.07));
  for (let i = 0; i < 22; i++) world.add(slab(M.dark, -10.3 + i * 0.68, -10.3 + i * 0.68 + 0.22, 0.0, 0.126, 1.94, 2.08));
  root.add(shadow(17, 7.4, 0.16, -3.0, 0.004, 4.6));

  /* ---------- open loading shed (roof on posts, two back walls) ---------- */
  const shed = new THREE.Group();
  {
    const x0 = -10.0, x1 = -5.4, z0 = 2.3, z1 = 6.8, h = 3.35;
    shed.add(slab(M.wall, x0, x0 + 0.12, 0.12, h, z0, z1)); // back wall (-X)
    shed.add(slab(M.wall, x0, x1 - 1.4, 0.12, h, z0, z0 + 0.12)); // road-side wall (-Z)
    shed.add(slab(M.blue, x0 - 0.01, x0 + 0.13, 0.12, 0.6, z0 - 0.01, z1 + 0.01));
    shed.add(slab(M.blue, x0 - 0.01, x1 - 1.39, 0.12, 0.6, z0 - 0.01, z0 + 0.13));
    for (const [px, pz] of [
      [x1, z0],
      [x1, (z0 + z1) / 2 + 0.6],
      [x1, z1],
      [x0 + 2.3, z1],
      [x0, z1],
    ] as const) {
      shed.add(slab(M.blueDeep, px - 0.12, px + 0.12, 0.12, h, pz - 0.12, pz + 0.12));
      shed.add(slab(M.accent, px - 0.13, px + 0.13, 0.12, 0.42, pz - 0.13, pz + 0.13));
    }
    // roof: yellow deck, blue fascia, slight overhang
    shed.add(slab(M.blue, x0 - 0.35, x1 + 0.45, h, h + 0.32, z0 - 0.35, z1 + 0.45));
    shed.add(slab(M.accent, x0 - 0.3, x1 + 0.4, h + 0.32, h + 0.4, z0 - 0.3, z1 + 0.4));
    shed.add(slab(M.accent, x0 - 0.36, x1 + 0.46, h - 0.08, h, z0 - 0.36, z1 + 0.46));
    for (let i = 0; i < 6; i++) {
      const z = z0 - 0.1 + i * 0.95;
      shed.add(slab(M.reflect, x0 - 0.2, x1 + 0.3, h + 0.4, h + 0.44, z, z + 0.08)); // roof ribs
    }
    // sign board on the roof edge
    shed.add(slab(M.blueDeep, -8.95, -8.85, h + 0.4, h + 0.75, z1 + 0.2, z1 + 0.3));
    shed.add(slab(M.blueDeep, -6.75, -6.65, h + 0.4, h + 0.75, z1 + 0.2, z1 + 0.3));
    shed.add(slab(M.body, -9.25, -6.25, h + 0.68, h + 2.12, z1 + 0.28, z1 + 0.36));
    shed.add(slab(M.accent, -9.25, -6.25, h + 0.6, h + 0.68, z1 + 0.28, z1 + 0.36));
    root.add(flatDecal(brandMat, 2.8, 1.4, -7.75, h + 1.4, z1 + 0.365));
    // emblem on the back wall inside
    root.add(flatDecal(emblemMat, 1.1, 1.1, x0 + 0.125, 2.2, 5.6, Math.PI / 2));
    // sorting unit both belts connect to
    shed.add(mesh(track(new RoundedBoxGeometry(1.3, 1.45, 2.6, 2, 0.08)), M.blue, 1, 1, 1, MACHINE_X - 0.65, 0.12 + 0.72, 4.48));
    shed.add(slab(M.accent, MACHINE_X - 1.32, MACHINE_X + 0.02, 1.5, 1.6, 3.17, 5.79));
    shed.add(slab(M.dark, MACHINE_X, MACHINE_X + 0.012, 0.96, 1.62, A_Z - 0.4, A_Z + 0.4));
    shed.add(slab(M.dark, MACHINE_X, MACHINE_X + 0.012, 0.96, 1.62, B_Z - 0.4, B_Z + 0.4));
    shed.add(slab(M.light, MACHINE_X, MACHINE_X + 0.02, 1.68, 1.74, 3.6, 3.75)); // status lamps
    shed.add(slab(M.tail, MACHINE_X, MACHINE_X + 0.02, 1.68, 1.74, 3.8, 3.95));
    // gutter and downpipes
    shed.add(slab(M.blueDeep, x1 + 0.45, x1 + 0.6, h + 0.1, h + 0.24, z0 - 0.35, z1 + 0.45));
    for (const z of [z0 - 0.2, z1 + 0.3]) shed.add(slab(M.blueDeep, x1 + 0.48, x1 + 0.56, 0.12, h + 0.1, z - 0.04, z + 0.04));
    // wall panel joints
    for (const z of [3.4, 4.5, 5.6]) shed.add(slab(M.steel, x0 + 0.12, x0 + 0.135, 0.6, h, z - 0.01, z + 0.01));
    // shelving rack against the road-side wall
    for (const y of [0.16, 1.05, 1.95, 2.8]) shed.add(slab(M.accent, -9.7, -6.9, y, y + 0.06, z0 + 0.15, z0 + 0.75));
    for (const x of [-9.68, -8.3, -6.92]) shed.add(slab(M.blueDeep, x - 0.04, x + 0.04, 0.12, 2.9, z0 + 0.15, z0 + 0.75));
  }
  root.add(shed);
  root.add(shadow(6.0, 5.8, 0.28, -7.7, 0.13, 4.55));

  /* ---------- conveyors (two rows) ---------- */
  const belts = new THREE.Group();
  const rail = 0.42;
  // row A along X, then the turntable, then along -Z to the truck door
  belts.add(slab(M.accent, MACHINE_X, A_CORNER_X - rail, 0.84, 0.97, A_Z + rail - 0.06, A_Z + rail + 0.02));
  belts.add(slab(M.accent, MACHINE_X, A_CORNER_X + rail, 0.84, 0.97, A_Z - rail - 0.02, A_Z - rail + 0.06));
  belts.add(slab(M.accent, A_CORNER_X + rail - 0.06, A_CORNER_X + rail + 0.02, 0.84, 0.97, 1.12, A_Z + rail + 0.02));
  belts.add(slab(M.accent, A_CORNER_X - rail - 0.02, A_CORNER_X - rail + 0.06, 0.84, 0.97, 1.12, A_Z - rail));
  belts.add(slab(M.steel, A_CORNER_X - rail + 0.06, A_CORNER_X + rail - 0.06, 0.86, 0.94, A_Z - rail + 0.06, A_Z + rail - 0.06));
  // row B along X
  belts.add(slab(M.accent, MACHINE_X, B_START_X + 0.3, 0.84, 0.97, B_Z + rail - 0.06, B_Z + rail + 0.02));
  belts.add(slab(M.accent, MACHINE_X, B_START_X + 0.3, 0.84, 0.97, B_Z - rail - 0.02, B_Z - rail + 0.06));
  belts.add(slab(M.blueDeep, B_START_X + 0.22, B_START_X + 0.3, 0.84, 1.05, B_Z - rail, B_Z + rail)); // end stop
  // low guide rails above the side frames
  for (const z of [A_Z + rail - 0.02, B_Z - rail + 0.02, B_Z + rail - 0.02]) {
    belts.add(slab(M.reflect, MACHINE_X + 0.1, z === A_Z + rail - 0.02 ? A_CORNER_X - rail : B_START_X + 0.2, 1.13, 1.16, z - 0.015, z + 0.015));
    for (let x = MACHINE_X + 0.6; x < (z === A_Z + rail - 0.02 ? A_CORNER_X - rail : B_START_X); x += 1.1)
      belts.add(slab(M.steel, x - 0.012, x + 0.012, 0.96, 1.13, z - 0.012, z + 0.012));
  }
  // emergency-stop boxes
  belts.add(slab(M.dark, -2.95, -2.75, 0.78, 0.98, A_Z - rail - 0.14, A_Z - rail - 0.02));
  belts.add(slab(M.tail, -2.9, -2.8, 0.98, 1.03, A_Z - rail - 0.11, A_Z - rail - 0.05));
  {
    const parts: THREE.BufferGeometry[] = [];
    const leg = (x: number, z: number, y0: number) => parts.push(new THREE.BoxGeometry(0.08, 0.86 - y0, 0.08).translate(x, (0.86 + y0) / 2, z));
    for (const x of [-7.6, -5.2, -2.8, -0.4]) for (const dz of [-rail, rail]) leg(x, A_Z + dz, 0.12);
    for (const x of [-7.6, -5.0, -2.4, 0.2, 1.9]) for (const dz of [-rail, rail]) leg(x, B_Z + dz, 0.12);
    for (const z of [2.4]) for (const dx of [-rail, rail]) leg(A_CORNER_X + dx, z, 0.12);
    for (const z of [1.35]) for (const dx of [-rail, rail]) leg(A_CORNER_X + dx, z, 0.0);
    const g = mergeGeometries(parts)!;
    parts.forEach((p) => p.dispose());
    belts.add(mesh(track(g), M.steel));
  }
  // rollers: one instanced mesh for all three runs
  const rollerGeo = track(new THREE.CylinderGeometry(0.07, 0.07, 0.74, low ? 8 : 10).rotateX(Math.PI / 2));
  interface RollerSpot { x: number; z: number; yaw: number; dir: number }
  const spots: RollerSpot[] = [];
  for (let x = MACHINE_X + 0.15; x < A_CORNER_X - rail; x += 0.27) spots.push({ x, z: A_Z, yaw: 0, dir: 1 });
  for (let z = A_Z - rail - 0.15; z > 1.2; z -= 0.27) spots.push({ x: A_CORNER_X, z, yaw: Math.PI / 2, dir: -1 });
  for (let x = MACHINE_X + 0.15; x < B_START_X + 0.2; x += 0.27) spots.push({ x, z: B_Z, yaw: 0, dir: -1 });
  const rollers = new THREE.InstancedMesh(rollerGeo, M.roller, spots.length);
  const tmp = new THREE.Object3D();
  tmp.rotation.order = 'YXZ';
  belts.add(rollers);
  root.add(belts);

  /* ---------- truck ---------- */
  const truck = new THREE.Group();
  const truckBody = new THREE.Group(); // bob/pitch happen here, wheels stay planted
  truck.add(truckBody);
  const cx0 = -2.6;
  const cx1 = 0.8;
  const door0 = -0.56;
  const door1 = 0.66;
  const sideDoor = new THREE.Group();
  {
    const B = truckBody;
    B.add(slab(M.dark, -2.5, 2.45, 0.5, 0.8, -0.82, 0.82)); // chassis
    B.add(slab(M.dark, -2.68, -2.5, 0.5, 0.74, -1.04, 1.04)); // rear bumper
    // cargo box: open side door on the camera side
    B.add(slab(M.navy, cx0, cx1, 0.86, 0.98, -1.06, 1.06)); // floor
    B.add(mesh(track(new RoundedBoxGeometry(cx1 - cx0 + 0.04, 0.14, 2.16, 2, 0.05)), M.body, 1, 1, 1, (cx0 + cx1) / 2, 3.0, 0));
    // rounded trims on the box edges so it doesn't read as a plain cube
    {
      const trim = (x: number, y: number, z: number, len: number, axis: 'x' | 'y') => {
        const t = new THREE.Mesh(G.pole, M.body);
        t.scale.set(0.085, len, 0.085);
        if (axis === 'x') t.rotation.z = Math.PI / 2;
        t.position.set(x, y, z);
        t.matrixAutoUpdate = false;
        t.updateMatrix();
        B.add(t);
      };
      for (const z of [-1.0, 1.0]) {
        trim((cx0 + cx1) / 2, 2.98, z, cx1 - cx0, 'x'); // roof edges
        trim(cx0 + 0.02, 1.97, z, 2.0, 'y'); // rear corners
        trim(cx1 - 0.02, 1.97, z, 2.0, 'y'); // front corners
      }
      for (const z of [-1.0, 1.0]) {
        const ball = new THREE.Mesh(track(new THREE.SphereGeometry(0.085, 14, 10)), M.body);
        for (const x of [cx0 + 0.02, cx1 - 0.02]) {
          const bb = ball.clone();
          bb.position.set(x, 2.98, z);
          bb.matrixAutoUpdate = false;
          bb.updateMatrix();
          B.add(bb);
        }
      }
    }
    B.add(slab(M.body, cx0, cx1, 0.98, 2.95, -1.06, -1.0)); // far wall
    B.add(slab(M.body, cx0, door0, 0.98, 2.95, 1.0, 1.06)); // near wall, rear part
    B.add(slab(M.body, door1, cx1, 0.98, 2.95, 1.0, 1.06)); // near wall, front part
    B.add(slab(M.body, door0, door1, 2.7, 2.95, 1.0, 1.06)); // header
    B.add(slab(M.steel, door0 - 0.05, door0 + 0.01, 0.9, 2.95, 0.99, 1.09));
    B.add(slab(M.steel, door1 - 0.01, door1 + 0.05, 0.9, 2.95, 0.99, 1.09));
    B.add(slab(M.body, cx1 - 0.06, cx1, 0.98, 2.95, -1.06, 1.06)); // front wall
    B.add(slab(M.body, cx0, cx0 + 0.06, 0.98, 2.95, -1.06, 1.06)); // rear wall (closed)
    B.add(slab(M.steel, cx0 - 0.06, cx0 + 0.02, 0.86, 3.0, 0.98, 1.08));
    B.add(slab(M.steel, cx0 - 0.06, cx0 + 0.02, 0.86, 3.0, -1.08, -0.98));
    B.add(slab(M.dark, cx0 - 0.015, cx0, 1.0, 2.9, -0.01, 0.01)); // rear door seam
    B.add(slab(M.steel, cx0 - 0.05, cx0, 1.7, 2.3, 0.12, 0.17));
    B.add(slab(M.steel, cx0 - 0.05, cx0, 1.7, 2.3, -0.17, -0.12));
    B.add(slab(M.tail, cx0 - 0.04, cx0, 1.05, 1.4, 0.86, 1.0));
    B.add(slab(M.tail, cx0 - 0.04, cx0, 1.05, 1.4, -1.0, -0.86));
    B.add(slab(M.accent, cx0 - 0.03, cx0, 0.98, 1.06, -1.0, 1.0)); // rear yellow bar
    for (let i = 0; i < 6; i++) B.add(slab(i % 2 ? M.tail : M.body, cx0 - 0.035, cx0 - 0.02, 0.6, 0.68, -0.9 + i * 0.3, -0.9 + i * 0.3 + 0.28)); // reflective strip
    // sliding side door (its own group so it can close), parked open over the rear part
    sideDoor.add(slab(M.body, door0 - 1.26, door0, 1.0, 2.88, 1.07, 1.11));
    sideDoor.add(slab(M.steel, door0 - 0.18, door0 - 0.12, 1.65, 2.1, 1.11, 1.13));
    for (const y of [1.0, 2.86]) sideDoor.add(slab(M.dark, door0 - 1.2, door0 - 1.08, y - 0.02, y + 0.02, 1.06, 1.08)); // rollers
    B.add(slab(M.dark, door0 - 1.5, door1 + 0.05, 2.9, 2.94, 1.04, 1.1)); // rail
    B.add(slab(M.dark, door0 - 1.5, door1 + 0.05, 0.96, 0.99, 1.04, 1.1)); // bottom track
    // livery: blue band + yellow stripes
    const band = (z0: number, z1: number, xa: number, xb: number, to: THREE.Group = B) => {
      to.add(slab(M.blue, xa, xb, 0.98, 1.36, z0, z1));
      to.add(slab(M.accent, xa, xb, 1.4, 1.5, z0, z1));
      to.add(slab(M.accent, xa, xb, 2.78, 2.84, z0, z1));
    };
    band(-1.075, -1.06, cx0, cx1 + 0.02);
    band(1.06, 1.075, cx0, door0 - 1.26);
    band(1.11, 1.12, door0 - 1.26, door0, sideDoor);
    band(1.06, 1.075, door1, cx1 + 0.02);
    // panel ribs on the box body and seams on the roof
    for (const x of [-2.05, -1.45]) B.add(slab(M.reflect, x - 0.02, x + 0.02, 1.52, 2.76, 1.075, 1.09));
    for (const x of [-2.05, -1.25, -0.45, 0.35]) B.add(slab(M.reflect, x - 0.02, x + 0.02, 1.52, 2.76, -1.09, -1.075));
    for (const x of [-1.75, -0.9, -0.05]) B.add(slab(M.reflect, x - 0.015, x + 0.015, 3.07, 3.08, -1.0, 1.0));
    B.add(slab(M.dark, door0 + 0.02, door1 - 0.02, 0.98, 1.0, 1.0, 1.07)); // door threshold
    // branding: near-side door, far side, roof
    sideDoor.add(flatDecal(brandMat, 1.24, 0.62, door0 - 0.63, 2.1, 1.122));
    B.add(sideDoor);
    B.add(flatDecal(brandMat, 2.3, 1.15, -0.9, 2.2, -1.078, Math.PI));
    B.add(flatDecal(brandMat, 2.8, 1.4, -0.9, 3.072, 0, 0, -Math.PI / 2));
    // parcels already loaded (visible through the door)
    const pm = M.cardboard;
    B.add(mesh(G.parcel, pm, 0.6, 0.5, 0.6, -2.1, 1.23, -0.55));
    B.add(mesh(G.parcel, pm, 0.55, 0.45, 0.55, -2.15, 1.71, -0.55));
    B.add(mesh(G.parcel, pm, 0.62, 0.55, 0.6, -1.4, 1.26, -0.6));
    B.add(mesh(G.parcel, pm, 0.5, 0.4, 0.5, -1.45, 1.74, -0.6));
    B.add(mesh(G.parcel, pm, 0.6, 0.5, 0.58, -0.25, 1.23, -0.62));
    B.add(mesh(G.parcel, pm, 0.6, 0.5, 0.5, -0.9, 1.23, 0.1));

    // cab-over, rounded
    const cab0 = 0.84;
    const cab1 = 2.6;
    B.add(mesh(track(new RoundedBoxGeometry(cab1 - cab0, 1.92, 2.04, 5, 0.3)), M.body, 1, 1, 1, (cab0 + cab1) / 2, 1.66, 0));
    B.add(mesh(track(new RoundedBoxGeometry(cab1 - cab0 + 0.04, 0.42, 2.08, 3, 0.14)), M.blue, 1, 1, 1, (cab0 + cab1) / 2, 0.98, 0));
    B.add(slab(M.accent, cab0 + 0.1, cab1 - 0.1, 1.2, 1.28, -1.045, 1.045));
    B.add(mesh(track(new RoundedBoxGeometry(1.05, 0.42, 1.9, 2, 0.14)), M.body, 1, 1, 1, 1.38, 2.78, 0)); // roof fairing
    for (const zz of [-0.4, 0, 0.4]) B.add(slab(M.accent, 2.36, 2.48, 2.6, 2.67, zz - 0.08, zz + 0.08));
    // glazing
    B.add(slab(M.glass, cab1 - 0.02, cab1 + 0.012, 1.78, 2.42, -0.86, 0.86));
    for (const sd of [1, -1]) B.add(slab(M.glass, 1.62, 2.42, 1.86, 2.42, sd * 1.0, sd * 1.032));
    for (const zz of [-0.45, 0.35]) B.add(slab(M.dark, cab1 + 0.012, cab1 + 0.03, 1.8, 1.83, zz - 0.32, zz + 0.32)); // wipers
    // face
    B.add(slab(M.dark, cab1 - 0.01, cab1 + 0.03, 1.22, 1.5, -0.5, 0.5));
    for (const yy of [1.27, 1.34, 1.41]) B.add(slab(M.chrome, cab1 + 0.03, cab1 + 0.04, yy, yy + 0.03, -0.48, 0.48));
    B.add(slab(M.light, cab1 - 0.01, cab1 + 0.035, 1.28, 1.46, 0.62, 0.92));
    B.add(slab(M.light, cab1 - 0.01, cab1 + 0.035, 1.28, 1.46, -0.92, -0.62));
    B.add(mesh(track(new RoundedBoxGeometry(0.22, 0.26, 2.12, 2, 0.06)), M.dark, 1, 1, 1, cab1 + 0.04, 0.7, 0));
    B.add(slab(M.accent, cab1 + 0.15, cab1 + 0.16, 0.66, 0.74, -1.0, -0.62));
    B.add(slab(M.accent, cab1 + 0.15, cab1 + 0.16, 0.66, 0.74, 0.62, 1.0));
    B.add(slab(M.plate, cab1 + 0.15, cab1 + 0.17, 0.62, 0.79, -0.32, 0.32));
    B.add(slab(M.blue, cab1 + 0.17, cab1 + 0.175, 0.62, 0.79, 0.25, 0.32));
    for (const sd of [1, -1]) {
      B.add(slab(M.dark, 2.36, 2.42, 2.0, 2.04, sd * 1.02, sd * 1.22)); // mirror arm
      B.add(slab(M.dark, 2.34, 2.44, 1.82, 2.18, sd * 1.2, sd * 1.27));
      B.add(slab(M.dark, 1.5, 1.52, 0.9, 2.45, sd * 1.0, sd * 1.034)); // door seam
      B.add(slab(M.dark, 0.9, 0.92, 0.9, 2.45, sd * 1.0, sd * 1.034));
      B.add(slab(M.dark, 0.9, 1.52, 2.45, 2.47, sd * 1.0, sd * 1.034));
      B.add(slab(M.dark, 1.62, 2.42, 1.83, 1.86, sd * 1.0, sd * 1.036)); // window frame
      B.add(slab(M.dark, 1.3, 1.44, 1.66, 1.71, sd * 1.03, sd * 1.06)); // handle
      B.add(slab(M.dark, 1.15, 1.62, 0.52, 0.58, sd * 1.0, sd * 1.17)); // step
      B.add(slab(M.dark, -2.08, -2.04, 0.18, 0.72, sd * 0.76, sd * 1.06)); // mud flap
      for (const xx of [-2.3, -1.2]) B.add(slab(M.accent, xx - 0.06, xx + 0.06, 0.88, 0.95, sd * 1.06, sd * 1.09)); // side markers
      B.add(flatDecal(emblemMat, 0.5, 0.5, 1.18, 1.6, sd * 1.026, sd < 0 ? Math.PI : 0));
    }
    const tank = new THREE.Mesh(G.pole, M.chrome);
    tank.scale.set(0.2, 1.0, 0.2);
    tank.rotation.z = Math.PI / 2;
    tank.position.set(0.15, 0.55, -0.72);
    tank.matrixAutoUpdate = false;
    tank.updateMatrix();
    B.add(tank);
    for (const x of [-1.55, 1.62])
      for (const sd of [1, -1]) {
        const a = new THREE.Mesh(G.arch, M.dark);
        a.position.set(x, WHEEL_R, sd * 1.085);
        if (sd < 0) a.rotation.y = Math.PI;
        a.matrixAutoUpdate = false;
        a.updateMatrix();
        B.add(a);
      }
  }
  // wheels
  const wheelMesh = () => {
    const w = new THREE.Group();
    w.add(new THREE.Mesh(G.tire, M.rubber), new THREE.Mesh(G.hub, M.hub), new THREE.Mesh(G.cap, M.dark));
    w.add(slab(M.dark, -0.03, 0.03, 0.12, 0.2, -0.16, 0.16));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const nut = new THREE.Mesh(G.pole, M.chrome);
      nut.scale.set(0.022, 0.04, 0.022);
      nut.rotation.x = Math.PI / 2;
      nut.position.set(Math.cos(a) * 0.15, Math.sin(a) * 0.15, 0.17);
      w.add(nut);
    }
    return w;
  };
  const wheels: THREE.Group[] = [];
  for (const x of [-1.55, 1.62])
    for (const sd of [1, -1]) {
      const hold = new THREE.Group();
      hold.position.set(x, WHEEL_R, sd * 0.92);
      const w = wheelMesh();
      hold.add(w);
      truck.add(hold);
      wheels.push(w);
    }
  truck.add(shadow(6.8, 3.3, 0.5, 0, 0.014, 0), shadow(5.6, 2.3, 0.35, 0, 0.016, 0));
  root.add(truck);

  /* ---------- static parcels (instanced) ---------- */
  const cardColors = ['#D29B5B', '#C68A4C', '#DCA96E', '#BF8447', '#D6A066'].map((c, i) => (i === 0 ? new THREE.Color(C.cardboard) : new THREE.Color(c)));
  interface StaticParcel { p: [number, number, number]; s: [number, number, number]; r: number; k?: string }
  let kind = 'p';
  const staticParcels: StaticParcel[] = [];
  const addStack = (x: number, y: number, z: number, items: StaticParcel[]) =>
    items.forEach((it) => staticParcels.push({ p: [x + it.p[0], y + it.p[1], z + it.p[2]], s: it.s, r: it.r, k: kind }));

  const palletGeo = track(makePalletGeometry());
  const pallet = (x: number, y: number, z: number, r: number) => {
    const m = new THREE.Mesh(palletGeo, M.wood);
    m.position.set(x, y, z);
    m.rotation.y = r;
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    root.add(m);
    root.add(shadow(1.9, 1.6, 0.32, x, y + 0.008, z));
  };
  // pallet feeding row B
  pallet(3.45, 0.12, 5.75, 0.08);
  addStack(3.45, 0.12 + 0.17, 5.75, [
    { p: [-0.3, 0.3, -0.2], s: [0.6, 0.6, 0.6], r: 0.05 },
    { p: [0.33, 0.25, -0.15], s: [0.52, 0.5, 0.56], r: -0.1 },
    { p: [0.0, 0.27, 0.35], s: [0.62, 0.54, 0.48], r: 0.02 },
    { p: [-0.2, 0.86, -0.15], s: [0.48, 0.5, 0.5], r: 0.14 },
  ]);
  // pallet by the road
  pallet(3.1, 0.12, 2.95, -0.1);
  addStack(3.1, 0.12 + 0.17, 2.95, [
    { p: [-0.3, 0.32, 0.05], s: [0.66, 0.64, 0.7], r: -0.1 },
    { p: [0.34, 0.27, 0.0], s: [0.52, 0.54, 0.72], r: -0.16 },
    { p: [-0.18, 0.93, 0.02], s: [0.46, 0.42, 0.52], r: 0.05 },
  ]);
  // shelves in the shed
  for (const [y, xs] of [
    [0.22, [-9.35, -8.75, -7.95, -7.3]],
    [1.11, [-9.4, -8.65, -7.7]],
    [2.01, [-9.3, -8.0, -7.35]],
  ] as const)
    xs.forEach((x, i) => {
      const s: [number, number, number] = [0.5 + ((i * 37) % 3) * 0.06, 0.42 + ((i * 53) % 3) * 0.08, 0.48];
      staticParcels.push({ p: [x, y + s[1] / 2, 2.75], s, r: (i % 2 ? 1 : -1) * 0.05, k: 'r' });
    });
  // trolley at the end of the courier's walk
  const trolley = makeTrolley(M, track);
  trolley.position.set(-1.75, 0.12, 6.25);
  trolley.rotation.y = -0.2;
  root.add(trolley);
  root.add(shadow(1.5, 1.3, 0.3, -1.75, 0.13, 6.25));
  const tw = new THREE.Vector3();
  const addOnTrolley = (lx: number, ly: number, lz: number, s: [number, number, number], r: number) => {
    tw.set(lx, ly, lz).applyEuler(trolley.rotation).add(trolley.position);
    staticParcels.push({ p: [tw.x, tw.y, tw.z], s, r: trolley.rotation.y + r, k: 't' });
  };
  addOnTrolley(0.05, 0.47, 0.0, [0.58, 0.5, 0.62], 0.05);
  addOnTrolley(0.02, 0.94, 0.02, [0.44, 0.42, 0.48], -0.15);

  const tapeBeige = new THREE.Color('#E4C894');
  const tapeBlue = new THREE.Color(C.blue);
  const tapeYellow = new THREE.Color(C.accent);
  const n = staticParcels.length;
  const iBody = new THREE.InstancedMesh(G.parcel, M.card, n);
  const iTape = new THREE.InstancedMesh(G.box, M.card, n);
  const iLabel = new THREE.InstancedMesh(G.plane, labelMat, n);
  {
    const mat4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const v = new THREE.Vector3();
    const sc = new THREE.Vector3();
    staticParcels.forEach((sp, i) => {
      const [w, h, d] = sp.s;
      q.setFromEuler(e.set(0, sp.r, 0));
      mat4.compose(v.set(...sp.p), q, sc.set(w, h, d));
      iBody.setMatrixAt(i, mat4);
      iBody.setColorAt(i, cardColors[i % cardColors.length]);
      mat4.compose(v.set(...sp.p), q, sc.set(w + 0.012, h + 0.012, Math.min(0.16, d * 0.26)));
      iTape.setMatrixAt(i, mat4);
      iTape.setColorAt(i, i % 3 === 1 ? tapeBlue : i % 3 === 2 ? tapeYellow : tapeBeige);
      const lp = new THREE.Vector3(w * 0.12, h * 0.05, d / 2 + 0.004).applyQuaternion(q).add(v.set(...sp.p));
      mat4.compose(lp, q, sc.set(Math.min(0.34, w * 0.5), Math.min(0.24, h * 0.42), 1));
      iLabel.setMatrixAt(i, mat4);
    });
  }
  root.add(iBody, iTape, iLabel);

  /* ---------- moving parcels ---------- */
  const parcelMats = cardColors.map((c) => std('#' + c.getHexString(), 0.82));
  const tapes = [M.tape, M.blue, M.accent];
  const makeParcel = (s: [number, number, number], i: number) => {
    const g = new THREE.Group();
    g.add(mesh(G.parcel, parcelMats[(i + 2) % parcelMats.length], s[0], s[1], s[2], 0, s[1] / 2, 0));
    g.add(mesh(G.box, tapes[i % 3], s[0] + 0.012, s[1] + 0.012, 0.14, 0, s[1] / 2, 0));
    g.add(mesh(G.plane, labelMat, 0.3, 0.2, 1, 0.06, s[1] * 0.55, s[2] / 2 + 0.004));
    root.add(g);
    return g;
  };
  const sizes: [number, number, number][] = [
    [0.6, 0.48, 0.58],
    [0.5, 0.42, 0.54],
    [0.58, 0.5, 0.6],
    [0.5, 0.56, 0.5],
    [0.6, 0.38, 0.56],
    [0.46, 0.4, 0.46],
  ];
  const rowA = A_ARRIVALS.map((_, i) => makeParcel(sizes[i % sizes.length], i));
  const rowB = Array.from({ length: B_COUNT }, (_, i) => makeParcel(sizes[(i + 3) % sizes.length], i + 1));

  /* ---------- people ---------- */
  // sorter between the road and row A, scanner in hand
  const sorter = makeWorker(M, track, { scanner: true });
  const SORTER = new THREE.Vector3(-2.7, 0.12, 3.3);
  root.add(sorter.group);
  root.add(shadow(0.9, 0.9, 0.35, SORTER.x, 0.13, SORTER.z));
  // loader putting parcels on row B
  const loader = makeWorker(M, track, {});
  loader.group.position.set(2.6, 0.12, B_Z);
  loader.group.rotation.y = -Math.PI / 2;
  root.add(loader.group);
  root.add(shadow(0.9, 0.9, 0.35, 2.6, 0.13, B_Z));
  // courier walking from the shed to the trolley and back
  const courier = makeWorker(M, track, {});
  root.add(courier.group);
  const carried = new THREE.Group();
  carried.add(mesh(G.parcel, M.cardboard, 0.44, 0.34, 0.4), mesh(G.box, M.accent, 0.452, 0.352, 0.1), mesh(G.plane, labelMat, 0.2, 0.13, 1, 0.05, 0.02, 0.204));
  carried.position.set(0, 1.05, 0.34);
  courier.group.add(carried);
  const courierShadow = shadow(0.9, 0.9, 0.35);
  root.add(courierShadow);
  const WALK_A = new THREE.Vector3(-6.1, 0.12, 6.0);
  const WALK_B = new THREE.Vector3(-2.55, 0.12, 6.2);

  /* ---------- picking + selection marker ---------- */
  rowA.forEach((g, i) => (g.userData.pid = 'a' + i));
  rowB.forEach((g, i) => (g.userData.pid = 'b' + i));
  carried.userData.pid = 'c0';
  const pickables: THREE.Object3D[] = [...rowA, ...rowB, iBody, carried];
  const marker = new THREE.Group();
  {
    const pin = new THREE.Mesh(track(new THREE.ConeGeometry(0.13, 0.3, 20)), M.accent);
    pin.rotation.x = Math.PI;
    pin.position.y = 0.15;
    const ball = new THREE.Mesh(track(new THREE.SphereGeometry(0.13, 20, 14)), M.accent);
    ball.position.y = 0.34;
    const dot = new THREE.Mesh(track(new THREE.SphereGeometry(0.055, 12, 8)), M.blue);
    dot.position.set(0, 0.34, 0.1);
    const ring = new THREE.Mesh(track(new THREE.TorusGeometry(0.42, 0.025, 8, 40)), M.accent);
    ring.rotation.x = Math.PI / 2;
    ring.name = 'ring';
    marker.add(pin, ball, dot, ring);
  }
  marker.visible = false;
  marker.scale.setScalar(1.7);
  root.add(marker);
  let selected: string | null = null;
  const selPos = new THREE.Vector3();
  const visibleChain = (o: THREE.Object3D | null) => {
    for (; o; o = o.parent) if (!o.visible) return false;
    return true;
  };
  /** Top-centre of a parcel in world space; false if hidden. */
  const parcelTop = (id: string, out: THREE.Vector3) => {
    const k = id[0];
    if (k === 's' || k === 'p' || k === 'r' || k === 't') {
      const sp = staticParcels[+id.slice(1)];
      if (!sp) return false;
      let top = sp.p[1] + sp.s[1] / 2;
      for (const o of staticParcels) if (Math.hypot(o.p[0] - sp.p[0], o.p[2] - sp.p[2]) < 0.45) top = Math.max(top, o.p[1] + o.s[1] / 2);
      out.set(sp.p[0], top, sp.p[2]);
      return true;
    }
    const g = k === 'a' ? rowA[+id.slice(1)] : k === 'b' ? rowB[+id.slice(1)] : carried;
    if (!g || !visibleChain(g)) return false;
    g.getWorldPosition(out);
    out.y += k === 'c' ? 0.17 : (g.children[0] as THREE.Mesh).scale.y;
    return true;
  };

  /* ---------- postal motorbike courier ---------- */
  const bike = new THREE.Group();
  const bikeWheels: THREE.Object3D[] = [];
  {
    const B = new THREE.Group();
    for (const x of [0.55, -0.55]) {
      const w = new THREE.Group();
      w.position.set(x, 0.3, 0);
      w.add(mesh(G.tire, M.rubber, 0.68, 0.68, 0.45), mesh(G.hub, M.hub, 0.6, 0.6, 0.5));
      B.add(w);
      bikeWheels.push(w);
    }
    B.add(slab(M.blue, -0.5, 0.25, 0.38, 0.66, -0.17, 0.17));
    B.add(slab(M.dark, -0.15, 0.32, 0.3, 0.36, -0.16, 0.16));
    B.add(slab(M.blue, 0.24, 0.4, 0.36, 1.08, -0.18, 0.18));
    B.add(slab(M.accent, 0.24, 0.41, 0.6, 0.66, -0.185, 0.185));
    B.add(slab(M.light, 0.4, 0.43, 0.86, 0.98, -0.08, 0.08));
    B.add(slab(M.chrome, 0.34, 0.4, 0.3, 0.9, -0.03, 0.03));
    B.add(slab(M.dark, 0.3, 0.38, 1.08, 1.13, -0.34, 0.34));
    B.add(slab(M.dark, -0.55, -0.05, 0.66, 0.77, -0.16, 0.16));
    B.add(mesh(track(new RoundedBoxGeometry(0.5, 0.44, 0.5, 2, 0.05)), M.accent, 1, 1, 1, -0.65, 1.0, 0)); // top box
    B.add(slab(M.blue, -0.905, -0.395, 0.9, 0.96, -0.255, 0.255));
    for (const sd of [1, -1]) B.add(flatDecal(emblemMat, 0.26, 0.26, -0.65, 1.04, sd * 0.252, sd < 0 ? Math.PI : 0));
    bike.add(B);
  }
  const rider = makeWorker(M, track, { helmet: true });
  rider.group.rotation.y = Math.PI / 2; // worker faces +Z; bike faces +X
  rider.group.position.set(-0.22, 0.0, 0);
  rider.legL.rotation.x = -1.35;
  rider.legR.rotation.x = -1.35;
  rider.armL.rotation.x = -1.2;
  rider.armR.rotation.x = -1.2;
  rider.group.scale.setScalar(0.95);
  bike.add(rider.group);
  bike.add(shadow(1.9, 1.0, 0.35, 0, 0.012, 0));
  root.add(bike);
  const BIKE_Z = -2.45;
  const BIKE_STOP_X = -3.2;

  /* ---------- streetscape (far sidewalk) ---------- */
  const street = new THREE.Group();
  const tree = (x: number, z: number, sc: number) => {
    street.add(mesh(G.pole, M.trunk, 0.07 * sc, 0.9 * sc, 0.07 * sc, x, 0.45 * sc, z));
    street.add(mesh(G.canopy, M.leaf, 0.62 * sc, 0.66 * sc, 0.62 * sc, x, 1.3 * sc, z));
    street.add(mesh(G.canopy, M.leafDark, 0.42 * sc, 0.44 * sc, 0.42 * sc, x + 0.32 * sc, 1.05 * sc, z + 0.18 * sc));
    root.add(shadow(1.8 * sc, 1.8 * sc, 0.28, x + 0.15, 0.01, z));
  };
  tree(-9.2, -4.6, 1.15);
  tree(-1.0, -4.7, 1.0);
  tree(5.4, -4.6, 1.1);
  tree(6.2, 6.4, 0.9);
  tree(-11.4, 6.0, 1.0);
  const lamp = (x: number) => {
    street.add(mesh(G.pole, M.blueDeep, 0.05, 3.1, 0.05, x, 1.55, -4.0));
    street.add(slab(M.blueDeep, x - 0.03, x + 0.03, 3.05, 3.1, -4.0, -3.35));
    street.add(slab(M.blueDeep, x - 0.12, x + 0.12, 2.98, 3.08, -3.5, -3.18));
    street.add(slab(M.light, x - 0.1, x + 0.1, 2.96, 2.98, -3.48, -3.2));
    root.add(shadow(0.7, 0.7, 0.3, x, 0.01, -4.0));
  };
  lamp(-6.0);
  lamp(2.4);
  // post box where the motorbike stops
  street.add(slab(M.dark, -3.56, -3.44, 0, 0.55, -4.36, -4.24));
  street.add(mesh(track(new RoundedBoxGeometry(0.52, 0.62, 0.44, 2, 0.07)), M.accent, 1, 1, 1, -3.5, 0.86, -4.3));
  street.add(slab(M.blue, -3.77, -3.23, 1.17, 1.25, -4.53, -4.07));
  street.add(slab(M.dark, -3.66, -3.34, 0.98, 1.02, -4.09, -4.07));
  root.add(flatDecal(emblemMat, 0.26, 0.26, -3.5, 0.78, -4.077));
  root.add(shadow(0.9, 0.8, 0.32, -3.5, 0.01, -4.3));
  // bollards along the apron kerb
  for (const x of [-4.6, -3.3, 1.4, 2.7]) {
    street.add(mesh(G.pole, M.accent, 0.07, 0.75, 0.07, x, 0.12 + 0.375, 2.25));
    street.add(mesh(G.pole, M.dark, 0.075, 0.08, 0.075, x, 0.12 + 0.56, 2.25));
  }
  root.add(street);

  /* ---------- draw-call reduction: bake static pieces per material ---------- */
  track({ dispose: mergeStatic(world) });
  track({ dispose: mergeStatic(shed) });
  track({ dispose: mergeStatic(belts) });
  track({ dispose: mergeStatic(truckBody) });
  track({ dispose: mergeStatic(street) });
  root.add(world);

  /* ---------- animation ---------- */
  /** Truck x along the road and distance driven since the loop started. */
  const truckAt = (tc: number) => {
    if (tc < T_DEPART[0]) return { x: 0, d: 0 };
    if (tc < T_DEPART[1]) {
      const d = DEPART_DIST * easeInCubic(phase(tc, T_DEPART[0], T_DEPART[1]));
      return { x: d, d };
    }
    if (tc < T_ARRIVE[0]) return { x: 99, d: DEPART_DIST };
    if (tc < T_ARRIVE[1]) {
      const d = ARRIVE_DIST * easeOutCubic(phase(tc, T_ARRIVE[0], T_ARRIVE[1]));
      return { x: -ARRIVE_DIST + d, d: DEPART_DIST + d };
    }
    return { x: 0, d: LOOP_DIST };
  };
  const bikeAt = (tc: number) => {
    // rides in from the right, stops at the post box, leaves to the left
    if (tc < 2.5 || tc > 16.5) return { x: 99, d: 0 };
    if (tc < 8) return { x: BIKE_STOP_X + 28 * (1 - easeOutCubic(phase(tc, 2.5, 8))), d: 28 * easeOutCubic(phase(tc, 2.5, 8)) };
    if (tc < 12) return { x: BIKE_STOP_X, d: 28 };
    const u = easeInCubic(phase(tc, 12, 16.5));
    return { x: BIKE_STOP_X - 28 * u, d: 28 + 28 * u };
  };
  const tgt = new THREE.Vector3();
  const beltPos: { x: number; z: number; on: boolean }[] = rowA.map(() => ({ x: 0, z: 0, on: false }));

  const audio: AudioState = { truck: 0, truckX: 0, truckVisible: true, bike: 0, bikeX: 0, bikeVisible: false, door: 0, thuds: 0 };
  const update = (time: number) => {
    const tc = wrap(time);
    {
      const cyc = Math.floor(time / LOOP);
      const t0 = truckAt(wrap(tc - 0.05));
      const t1 = truckAt(tc);
      audio.truck = clamp01(Math.abs(t1.d - t0.d) > 5 ? 0 : (t1.d - t0.d) / 0.05 / 18);
      audio.truckX = t1.x;
      audio.truckVisible = Math.abs(t1.x) < 16;
      const b0 = bikeAt(wrap(tc - 0.05));
      const b1 = bikeAt(tc);
      audio.bike = clamp01(Math.abs(b1.d - b0.d) > 5 ? 0 : (b1.d - b0.d) / 0.05 / 12);
      audio.bikeX = b1.x;
      audio.bikeVisible = Math.abs(b1.x) < 20;
      audio.door = (tc > T_DOOR_CLOSE[0] && tc < T_DOOR_CLOSE[1]) || (tc > T_DOOR_OPEN[0] && tc < T_DOOR_OPEN[1]) ? 1 : 0;
      audio.thuds = Math.floor((time - 0.3) / B_EVERY) + cyc * A_ARRIVALS.length + A_ARRIVALS.filter((a) => a - 1.1 <= tc).length;
    }

    // truck
    const now = truckAt(tc);
    const prev = truckAt(wrap(tc - 0.05));
    const speed = Math.abs(now.d - prev.d < -1 ? 0 : now.d - prev.d) / 0.05;
    truck.visible = Math.abs(now.x) < 30;
    truck.position.set(now.x, 0, TRUCK_Z);
    truck.rotation.y = low ? 0 : 0.012 * Math.sin(now.d * 0.25) * clamp01(speed / 4);
    for (const w of wheels) w.rotation.z = -now.d / WHEEL_R;
    if (!low) {
      const ahead = truckAt(wrap(tc + 0.1)).d;
      const behind = truckAt(wrap(tc - 0.1)).d;
      const accel = Math.abs(ahead - behind) > 5 ? 0 : (ahead - 2 * now.d + behind) / 0.01;
      truckBody.position.y = 0.006 * Math.sin(time * 9) + 0.012 * Math.sin(now.d * 7) * clamp01(speed / 2);
      truckBody.rotation.z = THREE.MathUtils.clamp(-accel * 0.0025, -0.014, 0.014);
    }

    // side door
    const closed =
      tc < T_DOOR_CLOSE[0] ? 0 : tc < T_DOOR_OPEN[0] ? smooth(phase(tc, T_DOOR_CLOSE[0], T_DOOR_CLOSE[1])) : 1 - smooth(phase(tc, T_DOOR_OPEN[0], T_DOOR_OPEN[1]));
    sideDoor.position.x = (door1 - door0) * closed;
    sideDoor.position.z = 0.03 * Math.sin(Math.PI * clamp01(closed)) * (closed < 1 && closed > 0 ? 1 : 0);

    // row A: shed → along X → turntable → into the truck's side door
    rowA.forEach((g, i) => {
      const spawn = A_ARRIVALS[i] - A_TRAVEL;
      const s = wrap(tc - spawn) * BELT_SPEED;
      const leg1 = A_CORNER_X - A_START_X;
      let x = A_START_X + Math.min(s, leg1);
      let z = A_Z;
      if (s > leg1) {
        x = A_CORNER_X;
        z = A_Z - (s - leg1);
      }
      const on = s < A_LEN && x > MACHINE_X - 0.2;
      g.visible = on;
      g.position.set(x, BELT_TOP, z);
      beltPos[i].x = x;
      beltPos[i].z = z;
      beltPos[i].on = on && z > 1.9;
      // inside the truck it moves with the truck (only ever there while parked)
      if (z < 1.1) g.position.y = 0.98 + truckBody.position.y;
    });
    // row B: pallet → shed, with a small drop as the loader sets each parcel down
    rowB.forEach((g, i) => {
      const age = wrap(tc - i * B_EVERY);
      const s = age * BELT_SPEED;
      const x = B_START_X - s;
      g.visible = s < B_START_X - B_END_X;
      const drop = age < 0.35 ? 1 - smooth(age / 0.35) : 0;
      g.position.set(x, BELT_TOP + drop * 0.25, B_Z);
      g.rotation.y = 0.04 * Math.sin(i * 1.7);
    });
    // rollers (8-sided, so the spin reads)
    const spin = -(time * BELT_SPEED) / 0.07;
    spots.forEach((p, i) => {
      tmp.position.set(p.x, 0.92, p.z);
      tmp.rotation.set(0, p.yaw, spin * p.dir);
      tmp.updateMatrix();
      rollers.setMatrixAt(i, tmp.matrix);
    });
    rollers.instanceMatrix.needsUpdate = true;

    // sorter steps along the belt following the nearest parcel, scanner raised
    let nearX = SORTER.x;
    let best = 99;
    for (const p of beltPos) if (p.on && p.z > 3.5 && Math.abs(p.x - SORTER.x) < best) { best = Math.abs(p.x - SORTER.x); nearX = p.x; }
    const want = THREE.MathUtils.clamp(nearX, SORTER.x - 0.6, SORTER.x + 0.6);
    const sx = THREE.MathUtils.clamp(SORTER.x + 0.45 * Math.sin(time * 0.5), SORTER.x - 0.6, SORTER.x + 0.6);
    sorter.group.position.set(low ? SORTER.x : sx, SORTER.z === 0 ? 0 : 0.12, SORTER.z);
    sorter.head.rotation.y = THREE.MathUtils.clamp((want - sx) * 0.9, -0.8, 0.8);
    const scanD = best < 99 ? best : 9;
    const scan = Math.exp(-scanD * scanD * 5);
    sorter.armR.rotation.x = -0.3 - 1.0 * scan;
    sorter.armL.rotation.x = -0.12 + 0.05 * Math.sin(time * 1.3);
    sorter.torso.scale.y = 1 + 0.015 * Math.sin(time * 2.1);
    const step = low ? 0 : Math.cos(time * 0.5) * 0.25;
    sorter.legL.rotation.x = step * Math.sin(time * 6);
    sorter.legR.rotation.x = -step * Math.sin(time * 6);

    // loader: turn to the pallet, lift, set down on the belt every B_EVERY seconds
    const lp = (tc % B_EVERY) / B_EVERY;
    const toPallet = smooth(phase(lp, 0.35, 0.6)) * (1 - smooth(phase(lp, 0.75, 0.98)));
    loader.group.rotation.y = -Math.PI / 2 + toPallet * 1.6;
    const lift = 1 - smooth(phase(lp, 0.0, 0.18)) * (1 - smooth(phase(lp, 0.8, 1.0)));
    loader.armL.rotation.x = -0.25 - 0.95 * lift;
    loader.armR.rotation.x = -0.25 - 0.95 * lift;
    loader.torso.rotation.x = 0.18 * lift;
    loader.head.rotation.y = 0.2 * Math.sin(time * 0.8);

    // courier: two round trips per loop
    const ct = tc % (LOOP / 2);
    const out = Math.atan2(WALK_B.x - WALK_A.x, WALK_B.z - WALK_A.z);
    let u = 0;
    let face = out;
    let walking = 0;
    if (ct < 4.2) { u = easeWalk(ct / 4.2); walking = 1; }
    else if (ct < 5.0) { u = 1; }
    else if (ct < 5.7) { u = 1; face = out + Math.PI * smooth((ct - 5.0) / 0.7); }
    else if (ct < 9.9) { u = 1 - easeWalk((ct - 5.7) / 4.2); face = out + Math.PI; walking = 1; }
    else { u = 0; face = out + Math.PI + Math.PI * smooth(clamp01((ct - 9.9) / 0.7)); }
    tgt.lerpVectors(WALK_A, WALK_B, u);
    courier.group.position.copy(tgt);
    courier.group.position.y += walking ? Math.abs(Math.sin(ct * 7.5)) * 0.03 : 0;
    courier.group.rotation.y = face;
    courierShadow.position.set(tgt.x, 0.13, tgt.z);
    const stride = walking ? Math.sin(ct * 7.5) * 0.55 : 0;
    courier.legL.rotation.x = stride;
    courier.legR.rotation.x = -stride;
    const holding = ct < 4.6 || ct > 10.6;
    carried.visible = holding;
    courier.armL.rotation.x = holding ? -1.15 : -stride * 0.6;
    courier.armR.rotation.x = holding ? -1.15 : stride * 0.6;
    courier.head.rotation.y = ct > 4.2 && ct < 5.0 ? -0.35 : 0;

    // motorbike courier
    const b = bikeAt(tc);
    bike.visible = b.x < 30 && b.x > -32;
    bike.position.set(b.x, 0, BIKE_Z);
    bike.rotation.y = Math.PI; // heading -X
    const parked = tc >= 8 && tc < 12;
    bike.rotation.x = parked ? 0 : 0;
    bike.children[0].rotation.x = parked ? 0.06 : 0; // lean onto the stand
    for (const w of bikeWheels) w.rotation.z = -b.d / 0.3;
    rider.head.rotation.y = parked ? -0.9 * smooth(phase(tc, 8.3, 9.0)) * (1 - smooth(phase(tc, 11.2, 11.9))) : 0;
    rider.armR.rotation.x = parked ? -1.2 + 0.7 * smooth(phase(tc, 8.6, 9.2)) * (1 - smooth(phase(tc, 10.8, 11.4))) : -1.2;
    rider.legL.rotation.x = parked ? -0.5 : -1.35; // foot down while stopped

    // selection pin bobs above the chosen parcel
    if (selected && parcelTop(selected, selPos)) {
      marker.visible = true;
      marker.position.set(selPos.x, selPos.y + 0.12 + 0.06 * Math.sin(time * 4), selPos.z);
      const ring = marker.getObjectByName('ring')!;
      ring.position.y = -0.1 - 0.06 * Math.sin(time * 4);
      ring.scale.setScalar(1 + 0.08 * Math.sin(time * 4));
    } else marker.visible = false;
  };
  const ray = { hit: [] as THREE.Intersection[] };

  /* ---------- truck-only screen-space fade (it dissolves where the page copy starts) ---------- */
  const truckFade = { value: new THREE.Vector2(1e6, 1e6 + 1) };
  {
    const clones = new Map<THREE.Material, THREE.Material>();
    const fadeable = (src: THREE.Material) => {
      let m = clones.get(src);
      if (!m) {
        m = src.clone();
        m.transparent = true;
        m.onBeforeCompile = (shader) => {
          shader.uniforms.uTruckFade = truckFade;
          shader.fragmentShader =
            'uniform vec2 uTruckFade;\n' +
            shader.fragmentShader.replace(
              '#include <dithering_fragment>',
              `#include <dithering_fragment>
              float tf = clamp((uTruckFade.y - gl_FragCoord.x) / (uTruckFade.y - uTruckFade.x), 0.0, 1.0);
              tf = tf * tf * (3.0 - 2.0 * tf);
              gl_FragColor.a *= tf;`,
            );
        };
        m.customProgramCacheKey = () => 'truckfade';
        clones.set(src, m);
        track(m);
      }
      return m;
    };
    truck.traverse((o) => {
      const me = o as THREE.Mesh;
      if (!me.isMesh) return;
      const src = me.material as THREE.Material;
      const isShadow = src.transparent && (src as THREE.MeshBasicMaterial).map === shadowTex;
      const isDecal = src.transparent && !isShadow;
      me.material = fadeable(src);
      me.renderOrder = isShadow ? 1 : isDecal ? 3 : 2;
    });
  }

  update(1.4);

  return {
    audio,
    setTruckFade(from, to) {
      if (from === null || to === undefined) truckFade.value.set(1e6, 1e6 + 1);
      else truckFade.value.set(from, to);
    },
    root,
    update,
    pick(raycaster) {
      ray.hit.length = 0;
      raycaster.intersectObjects(pickables, true, ray.hit);
      for (const h of ray.hit) {
        if (!visibleChain(h.object)) continue;
        if (h.object === iBody && h.instanceId !== undefined) return (staticParcels[h.instanceId].k ?? 'p') + h.instanceId;
        for (let o: THREE.Object3D | null = h.object; o; o = o.parent) if (o.userData.pid) return o.userData.pid as string;
      }
      return null;
    },
    select(id) {
      selected = id;
      if (!id) marker.visible = false;
    },
    selectedPosition(target) {
      return !!selected && parcelTop(selected, target);
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
      rollers.dispose();
      iBody.dispose();
      iTape.dispose();
      iLabel.dispose();
      root.clear();
    },
  };
}

/* ------------------------------------------------------------------ */
/* Camera framing (shared by R3F and vanilla)                          */
/* ------------------------------------------------------------------ */

/** Isometric-leaning three-quarter view: azimuth ~36°, elevation ~31°. */
export const CAMERA_DIRECTION = new THREE.Vector3(0.6, 0.55, 0.9).normalize();
export const CAMERA_FOV = 24;
/**
 * Oval vignette that fades the render to transparent toward the edges, so the hero is
 * not a rectangle and the truck dissolves as it drives out. One full-screen triangle,
 * blended multiplicatively into the (premultiplied) canvas — no render targets.
 */
export interface EdgeFadeOptions {
  /** Centre of the fully visible oval, as fractions of the canvas (x from the left, y from the bottom). */
  center?: [number, number];
  /** Radii of the oval where everything has faded out, as fractions of the canvas. */
  radius?: [number, number];
  /** Where the fade starts, as a fraction of the radius (0..1). */
  inner?: number;
}

export function createEdgeFade(opts: EdgeFadeOptions = {}) {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const uniforms = {
    uCenter: { value: new THREE.Vector2(0.48, 0.5) },
    uRadius: { value: new THREE.Vector2(0.55, 0.54) },
    uInner: { value: 0.66 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform vec2 uCenter; uniform vec2 uRadius; uniform float uInner;
      void main(){
        float r = length((vUv - uCenter) / uRadius);
        float a = 1.0 - smoothstep(uInner, 1.0, r);
        // also melt into every border of the canvas, so no straight edge can ever show
        a *= smoothstep(0.0, 0.1, vUv.x) * smoothstep(0.0, 0.1, 1.0 - vUv.x)
           * smoothstep(0.0, 0.14, vUv.y) * smoothstep(0.0, 0.14, 1.0 - vUv.y);
        gl_FragColor = vec4(a, a, a, a);
      }`,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.ZeroFactor,
    blendDst: THREE.SrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.SrcAlphaFactor,
  });
  const set = (o: EdgeFadeOptions) => {
    if (o.center) uniforms.uCenter.value.set(o.center[0], o.center[1]);
    if (o.radius) uniforms.uRadius.value.set(o.radius[0], o.radius[1]);
    if (o.inner !== undefined) uniforms.uInner.value = o.inner;
  };
  set(opts);
  const quad = new THREE.Mesh(geo, mat);
  quad.frustumCulled = false;
  scene.add(quad);
  return {
    scene,
    camera,
    set,
    render(renderer: THREE.WebGLRenderer) {
      const tm = renderer.toneMapping;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.render(scene, camera);
      renderer.toneMapping = tm;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

export interface Framing {
  target: THREE.Vector3;
  distance: number;
  /** Horizontal centre of the composition on screen (fraction of width). */
  centerX: number;
}

/**
 * Fit the composition to the viewport. `compact` (phones / narrow boxes) frames the
 * truck and the conveyors tighter. `region` places the scene inside a horizontal band of the
 * canvas (fractions of its width) — e.g. [0, 0.56] when the canvas fills a hero whose copy
 * sits on the right.
 */
export function computeFraming(aspect: number, compact: boolean, region: [number, number] = [0, 1]): Framing {
  const target = compact ? new THREE.Vector3(-0.45, 1.0, 1.6) : new THREE.Vector3(-2.3, 0.8, 1.5);
  const radius = compact ? 6.7 : 8.1;
  const rw = Math.max(0.2, region[1] - region[0]);
  const pad = rw < 0.999 ? 1.1 : 1; // full-bleed: a little more air around the scene
  const vFov = THREE.MathUtils.degToRad(CAMERA_FOV);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect * rw);
  const fitFov = Math.min(vFov, hFov);
  const distance = radius / Math.sin(fitFov / 2);
  return { target, distance: distance * 0.9 * pad, centerX: (region[0] + region[1]) / 2 };
}

export function applyCamera(cam: THREE.PerspectiveCamera, f: Framing, parallaxX = 0, parallaxY = 0) {
  const dir = CAMERA_DIRECTION.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), parallaxX * 0.05);
  dir.y += parallaxY * 0.03;
  dir.normalize();
  cam.position.copy(f.target).addScaledVector(dir, f.distance);
  cam.near = Math.max(0.1, f.distance - 40);
  cam.far = f.distance + 40;
  cam.lookAt(f.target);
  // shift the frustum so the target lands at f.centerX instead of the middle
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
  cam.filmOffset = (0.5 - f.centerX) * cam.aspect * 2 * tanHalf * cam.getFilmWidth();
  cam.updateProjectionMatrix();
}

/**
 * Merge a group's direct, static (matrixAutoUpdate === false), non-instanced, opaque
 * mesh children that share a material into one mesh each. Returns a disposer.
 */
export function mergeStatic(group: THREE.Group): () => void {
  const byMat = new Map<THREE.Material, THREE.Mesh[]>();
  for (const c of group.children) {
    const m = c as THREE.Mesh;
    if (!m.isMesh || (m as any).isInstancedMesh || m.matrixAutoUpdate || Array.isArray(m.material) || (m.material as THREE.Material).transparent) continue;
    const list = byMat.get(m.material as THREE.Material) ?? [];
    list.push(m);
    byMat.set(m.material as THREE.Material, list);
  }
  const made: THREE.BufferGeometry[] = [];
  byMat.forEach((list, mat) => {
    if (list.length < 2) return;
    const geos = list.map((m) => {
      const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix);
      return g;
    });
    const merged = mergeGeometries(geos);
    geos.forEach((g) => g.dispose());
    if (!merged) return;
    list.forEach((m) => group.remove(m));
    const mm = new THREE.Mesh(merged, mat);
    mm.matrixAutoUpdate = false;
    group.add(mm);
    made.push(merged);
  });
  return () => made.forEach((g) => g.dispose());
}

/* ------------------------------------------------------------------ */
/* Sub-builders                                                        */
/* ------------------------------------------------------------------ */

function makePalletGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const W = 1.5;
  const D = 1.2;
  for (let i = 0; i < 5; i++) parts.push(new THREE.BoxGeometry(W, 0.04, 0.18).translate(0, 0.15, -D / 2 + 0.09 + i * ((D - 0.18) / 4)));
  for (const z of [-D / 2 + 0.08, 0, D / 2 - 0.08]) parts.push(new THREE.BoxGeometry(W, 0.03, 0.16).translate(0, 0.095, z));
  for (const x of [-W / 2 + 0.08, 0, W / 2 - 0.08]) for (const z of [-D / 2 + 0.08, 0, D / 2 - 0.08]) parts.push(new THREE.BoxGeometry(0.16, 0.08, 0.16).translate(x, 0.04, z));
  const g = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  return g;
}

function makeTrolley(M: Record<string, THREE.Material>, track: <T extends { dispose(): void }>(o: T) => T) {
  const g = new THREE.Group();
  const parts: THREE.BufferGeometry[] = [
    new THREE.BoxGeometry(0.9, 0.06, 0.8).translate(0, 0.2, 0),
    new THREE.BoxGeometry(0.05, 1.1, 0.05).translate(-0.43, 0.75, -0.36),
    new THREE.BoxGeometry(0.05, 1.1, 0.05).translate(-0.43, 0.75, 0.36),
    new THREE.BoxGeometry(0.05, 0.05, 0.78).translate(-0.43, 1.3, 0),
  ];
  const frame = track(mergeGeometries(parts)!);
  parts.forEach((p) => p.dispose());
  g.add(new THREE.Mesh(frame, M.blue));
  const wheel = track(new THREE.CylinderGeometry(0.09, 0.09, 0.06, 12).rotateX(Math.PI / 2));
  for (const x of [-0.34, 0.34])
    for (const z of [-0.33, 0.33]) {
      const w = new THREE.Mesh(wheel, M.rubber);
      w.position.set(x, 0.09, z);
      g.add(w);
    }
  return g;
}

export interface WorkerOpts {
  scanner?: boolean;
  helmet?: boolean;
}
/** Stylised postal worker: blue uniform, yellow hi-vis vest, cap or helmet. Faces +Z. */
export function makeWorker(M: Record<string, THREE.Material>, track: <T extends { dispose(): void }>(o: T) => T, opts: WorkerOpts) {
  const group = new THREE.Group();
  const limb = track(new RoundedBoxGeometry(1, 1, 1, 1, 0.16));
  const part = (mat: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(limb, mat);
    m.scale.set(sx, sy, sz);
    m.position.set(x, y, z);
    return m;
  };
  // legs pivot at the hip
  const leg = (side: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.11, 0.82, 0);
    pivot.add(part(M.navy, 0.17, 0.78, 0.2, 0, -0.39, 0));
    pivot.add(part(M.dark, 0.18, 0.09, 0.3, 0, -0.78, 0.05));
    group.add(pivot);
    return pivot;
  };
  const legL = leg(-1);
  const legR = leg(1);
  // torso: uniform + yellow vest with reflective band
  const torso = new THREE.Group();
  torso.position.y = 0.82;
  torso.add(part(M.blue, 0.5, 0.64, 0.3, 0, 0.32, 0));
  torso.add(part(M.accent, 0.53, 0.44, 0.33, 0, 0.3, 0));
  torso.add(part(M.reflect, 0.54, 0.06, 0.34, 0, 0.22, 0));
  torso.add(part(M.blueDeep, 0.5, 0.05, 0.31, 0, 0.0, 0)); // belt
  group.add(torso);
  const arm = (side: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.31, 1.38, 0);
    pivot.add(part(M.blue, 0.13, 0.5, 0.14, 0, -0.24, 0));
    pivot.add(part(M.skin, 0.11, 0.12, 0.12, 0, -0.53, 0));
    group.add(pivot);
    return pivot;
  };
  const armL = arm(-1);
  const armR = arm(1);
  if (opts.scanner) {
    const sc = part(M.dark, 0.08, 0.06, 0.2, 0, -0.6, 0.08);
    armR.add(sc);
    const beam = part(M.tail, 0.03, 0.02, 0.02, 0, -0.6, 0.19);
    armR.add(beam);
  }
  // head
  const head = new THREE.Group();
  head.position.y = 1.5;
  const headGeo = track(new THREE.SphereGeometry(0.15, 14, 10));
  const h = new THREE.Mesh(headGeo, M.skin);
  h.position.y = 0.14;
  head.add(h);
  if (opts.helmet) {
    const helm = new THREE.Mesh(headGeo, M.accent);
    helm.scale.set(1.22, 1.08, 1.22);
    helm.position.y = 0.18;
    head.add(helm);
    head.add(part(M.dark, 0.3, 0.09, 0.05, 0, 0.16, 0.17)); // visor
  } else {
    head.add(part(M.blue, 0.32, 0.1, 0.32, 0, 0.25, 0));
    head.add(part(M.accent, 0.33, 0.03, 0.33, 0, 0.21, 0));
    head.add(part(M.blueDeep, 0.26, 0.03, 0.16, 0, 0.21, 0.19));
  }
  group.add(head);
  return { group, head, torso, armL, armR, legL, legR };
}

/** Tyre with rounded shoulders (lathe), axis along Z. */
function makeTireGeometry(r: number, w: number, seg: number) {
  const pts: THREE.Vector2[] = [];
  const rr = w * 0.32;
  pts.push(new THREE.Vector2(r * 0.55, -w / 2));
  for (let i = 0; i <= 4; i++) {
    const a = -Math.PI / 2 + (i / 4) * (Math.PI / 2);
    pts.push(new THREE.Vector2(r - rr + Math.cos(a) * rr, -w / 2 + rr + Math.sin(a) * rr));
  }
  for (let i = 0; i <= 4; i++) {
    const a = (i / 4) * (Math.PI / 2);
    pts.push(new THREE.Vector2(r - rr + Math.cos(a) * rr, w / 2 - rr + Math.sin(a) * rr));
  }
  pts.push(new THREE.Vector2(r * 0.55, w / 2));
  return new THREE.LatheGeometry(pts, seg).rotateX(Math.PI / 2);
}

/* ------------------------------------------------------------------ */
/* Canvas textures                                                     */
/* ------------------------------------------------------------------ */

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function makeShadowTexture() {
  const c = canvas(128, 128);
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function makeLabelTexture(blue: string) {
  const c = canvas(128, 88);
  const g = c.getContext('2d')!;
  g.fillStyle = '#FBFBF8';
  g.fillRect(0, 0, 128, 88);
  g.fillStyle = blue;
  g.fillRect(0, 0, 128, 18);
  g.fillStyle = '#2B2F36';
  let x = 10;
  for (let i = 0; i < 26; i++) {
    const w = i % 3 === 0 ? 3 : i % 2 ? 1.5 : 2;
    g.fillRect(x, 30, w, 34);
    x += w + 2;
  }
  g.fillRect(10, 70, 70, 5);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Iran Post bird mark, traced from the logo on post.ir (770 × 700 box). */
const BIRD_PATH = 'M325 272 L765 8 C750 130 725 250 690 330 C660 400 620 430 565 465 L470 520 C420 545 385 535 350 492 L228 318 C200 280 170 270 135 272 L95 285 L300 575 C335 620 370 630 420 630 L592 628 L533 532 L580 505 L712 695 L400 697 C320 695 280 665 235 605 L8 272 L50 240 C80 218 110 210 150 212 C210 218 240 240 278 290 L385 445 C405 470 420 470 445 458 L565 380 C620 340 645 300 660 230 L680 130 L355 320 Z';
export function drawBird(g: CanvasRenderingContext2D, cx: number, cy: number, width: number, color: string) {
  const k = width / 770;
  g.save();
  g.translate(cx - 385 * k, cy - 350 * k);
  g.scale(k, k);
  g.fillStyle = color;
  g.fill(new Path2D(BIRD_PATH));
  g.restore();
}

export function drawEmblem(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, C: PostalBrandColors) {
  g.save();
  g.fillStyle = C.blueDeep;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fill();
  drawBird(g, cx, cy, r * 1.36, C.accent);
  g.restore();
}

export function makeEmblemTexture(C: PostalBrandColors) {
  const c = canvas(256, 256);
  const g = c.getContext('2d')!;
  drawEmblem(g, 128, 128, 118, C);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function makeBrandTexture(C: PostalBrandColors, title: string, subtitle: string, font: string) {
  const c = canvas(1024, 512);
  const g = c.getContext('2d')!;
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const redraw = () => {
    g.clearRect(0, 0, 1024, 512);
    // emblem on the right (RTL reading order)
    drawEmblem(g, 870, 230, 128, C);
    g.direction = 'rtl';
    g.textAlign = 'right';
    g.textBaseline = 'alphabetic';
    g.fillStyle = C.blue;
    g.font = `800 230px ${font}`;
    g.fillText(title, 705, 300);
    g.fillStyle = C.blueDeep;
    g.font = `600 62px ${font}`;
    g.fillText(subtitle, 705, 405);
    texture.needsUpdate = true;
  };
  redraw();
  return { texture, redraw };
}

/** Paving: offset rows of small slabs with grout lines. */
function drawPavers(g: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number, pw: number, ph: number, base: string, alt: string, grout: string) {
  g.fillStyle = grout;
  g.fillRect(x0, y0, w, h);
  let row = 0;
  for (let y = y0; y < y0 + h; y += ph, row++) {
    for (let x = x0 - (row % 2 ? pw / 2 : 0); x < x0 + w; x += pw) {
      g.fillStyle = ((x * 7 + y * 13) | 0) % 5 === 0 ? alt : base;
      g.fillRect(Math.max(x0, x + 1), y + 1, Math.min(pw - 2, x0 + w - x - 1), Math.min(ph - 2, y0 + h - y - 1));
    }
  }
}

/** Road strip texture (64 × 9.05 units): far sidewalk, two lanes, near sidewalk; both ends fade out. */
function makeRoadTexture(C: PostalBrandColors) {
  const W = 2048;
  const H = 320;
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  const u = H / 9.05; // px per unit across; z = -5.45 at the top row
  const row = (z: number) => (z + 5.45) * u;
  const ux = W / 64;
  // sidewalks (pavers) and kerbs
  drawPavers(g, 0, 0, W, row(-3.75), ux * 0.62, u * 0.42, '#B7C0CC', '#A9B3C1', '#8F9AAA');
  drawPavers(g, 0, row(2.2), W, H - row(2.2), ux * 0.62, u * 0.42, '#B7C0CC', '#A9B3C1', '#8F9AAA');
  g.fillStyle = '#E9EDF2';
  g.fillRect(0, row(-3.75), W, row(-3.6) - row(-3.75));
  g.fillRect(0, row(1.95), W, row(2.2) - row(1.95));
  g.fillStyle = 'rgba(0,0,0,0.14)';
  g.fillRect(0, row(-3.6) - 2, W, 2);
  g.fillRect(0, row(2.2), W, 2);
  // asphalt
  g.fillStyle = C.road;
  g.fillRect(0, row(-3.6), W, row(1.95) - row(-3.6));
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
    g.fillRect(Math.random() * W, row(-3.6) + Math.random() * (row(1.95) - row(-3.6)), 2, 2);
  }
  g.fillStyle = 'rgba(0,0,0,0.18)';
  g.fillRect(0, row(-3.6), W, 4);
  g.fillStyle = '#F4F6F9';
  g.fillRect(0, row(-3.38), W, 3);
  g.fillRect(0, row(1.72), W, 3);
  g.fillStyle = C.accent;
  for (let x = 0; x < W; x += ux * 2.4) {
    g.fillRect(x, row(-1.28), ux * 1.4, 3);
    g.fillRect(x, row(-1.18), ux * 1.4, 3);
  }
  // loading-bay box
  g.strokeStyle = 'rgba(255,255,255,0.75)';
  g.lineWidth = 3;
  const bx = (x: number) => (x + 34.5) * ux;
  g.strokeRect(bx(-3.0), row(-1.05), bx(3.0) - bx(-3.0), row(1.6) - row(-1.05));
  // fade both ends
  g.globalCompositeOperation = 'destination-in';
  const grd = g.createLinearGradient(0, 0, W, 0);
  grd.addColorStop(0, 'rgba(0,0,0,0)');
  grd.addColorStop(0.24, 'rgba(0,0,0,1)');
  grd.addColorStop(0.78, 'rgba(0,0,0,1)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, W, H);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Slate floor tiles for the loading yard (repeats). */
function makeTileTexture() {
  const c = canvas(256, 256);
  const g = c.getContext('2d')!;
  g.fillStyle = '#4E5867';
  g.fillRect(0, 0, 256, 256);
  const shades = ['#7A8596', '#717C8D', '#808B9B', '#76818F'];
  for (let y = 0; y < 2; y++)
    for (let x = 0; x < 2; x++) {
      g.fillStyle = shades[y * 2 + x];
      g.fillRect(x * 128 + 3, y * 128 + 3, 122, 122);
      g.fillStyle = 'rgba(255,255,255,0.07)';
      g.fillRect(x * 128 + 3, y * 128 + 3, 122, 4);
      g.fillStyle = 'rgba(0,0,0,0.08)';
      g.fillRect(x * 128 + 3, y * 128 + 121, 122, 4);
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Soft elliptical alpha for the ground plane. */
export function makeGroundAlpha() {
  const c = canvas(256, 256);
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(128, 128, 20, 128, 128, 128);
  grd.addColorStop(0, '#FFFFFF');
  grd.addColorStop(0.4, '#FFFFFF');
  grd.addColorStop(1, '#000000');
  g.fillStyle = '#000000';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}
