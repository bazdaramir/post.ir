/**
 * PostalTruckScene.tsx — the WebGL part, code-split away from the wrapper so the
 * three / R3F chunk only downloads when the hero is about to be on screen.
 */
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  applyCamera,
  CAMERA_FOV,
  createEdgeFade,
  computeFraming,
  createEnvironment,
  createPostalScene,
  type EdgeFadeOptions,
  type PostalSceneOptions,
} from './postalScene';
import { createSoundscape } from './sound';

export interface PostalTruckSceneProps extends PostalSceneOptions {
  /** Pause rendering entirely (offscreen / tab hidden). */
  paused: boolean;
  reducedMotion: boolean;
  parallax: boolean;
  compact: boolean;
  onReady?: () => void;
  /** Click/tap parcels to select them. */
  interactive: boolean;
  selectedId: string | null;
  onPick: (id: string | null) => void;
  /** Element positioned above the selected parcel each frame (the info card). */
  cardRef: RefObject<HTMLDivElement>;
  region?: [number, number];
  truckFade?: [number, number];
  edge?: EdgeFadeOptions;
  soundOn: boolean;
  volume?: number;
}

function World({ paused, reducedMotion, parallax, compact, onReady, interactive, selectedId, onPick, cardRef, region, truckFade, edge, soundOn, volume, ...sceneOpts }: PostalTruckSceneProps) {
  const { camera, size, gl, invalidate, scene: three } = useThree();
  const quality = sceneOpts.quality;
  const key = JSON.stringify([sceneOpts.colors, sceneOpts.title, sceneOpts.subtitle, sceneOpts.fontFamily, quality]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const scene = useMemo(() => createPostalScene(sceneOpts), [key]);
  useEffect(() => () => scene.dispose(), [scene]);
  useEffect(() => {
    const env = createEnvironment(gl);
    three.environment = env;
    three.environmentIntensity = 0.45;
    return () => {
      three.environment = null;
      env.dispose();
    };
  }, [gl, three]);

  const pointer = useRef({ x: 0, y: 0, sx: 0, sy: 0 });
  const regionKey = region ? region.join(',') : '';
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const framing = useMemo(() => computeFraming(size.width / Math.max(1, size.height), compact, compact ? undefined : region), [size.width, size.height, compact, regionKey]);
  // truck-only fade band, converted to device pixels
  useEffect(() => {
    if (!truckFade || compact) return scene.setTruckFade(null);
    const w = gl.domElement.width;
    scene.setTruckFade(truckFade[0] * w, truckFade[1] * w);
  }, [scene, truckFade?.[0], truckFade?.[1], compact, size.width, gl]); // eslint-disable-line react-hooks/exhaustive-deps
  // sound
  const sound = useMemo(() => createSoundscape(volume ?? 0.5), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => sound.dispose(), [sound]);
  useEffect(() => sound.setEnabled(soundOn && !paused), [sound, soundOn, paused]);

  // Subtle pointer parallax, listened on window so the hero never captures events.
  useEffect(() => {
    if (!parallax || reducedMotion) return;
    const onMove = (e: PointerEvent) => {
      const r = gl.domElement.getBoundingClientRect();
      pointer.current.x = THREE.MathUtils.clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1.5, 1.5);
      pointer.current.y = THREE.MathUtils.clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1.5, 1.5);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [parallax, reducedMotion, gl]);

  useEffect(() => {
    applyCamera(camera as THREE.PerspectiveCamera, framing);
    if (reducedMotion) scene.update(1.2); // a composed still: truck docked, parcel mid-transfer
    invalidate();
    onReady?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, framing, reducedMotion, scene]);

  // Parcel picking: click/tap selects, hover shows a pointer cursor.
  useEffect(() => scene.select(selectedId), [scene, selectedId]);
  useEffect(() => {
    if (!interactive) return;
    const el = gl.domElement;
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const hit = (e: PointerEvent | MouseEvent) => {
      const r = el.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      return scene.pick(ray);
    };
    let last = 0;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || performance.now() - last < 60) return;
      last = performance.now();
      el.style.cursor = hit(e) ? 'pointer' : '';
    };
    const onClick = (e: MouseEvent) => {
      const id = hit(e);
      if (id) sound.blip();
      onPick(id);
      invalidate();
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('click', onClick);
    return () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('click', onClick);
      el.style.cursor = '';
    };
  }, [interactive, gl, camera, scene, onPick, invalidate, sound]);

  // Draw manually (priority 1) so the oval edge fade is composited after the scene.
  const fade = useMemo(() => createEdgeFade(), []);
  useEffect(() => fade.set(compact ? { center: [0.48, 0.5], radius: [0.55, 0.54], inner: 0.66 } : edge ?? { center: [0.48, 0.5], radius: [0.55, 0.54], inner: 0.66 }), [fade, edge, compact]);
  useEffect(() => () => fade.dispose(), [fade]);
  useFrame(() => {
    gl.autoClear = false;
    gl.clear();
    gl.render(three, camera);
    fade.render(gl);
    // keep the info card above the selected parcel
    const card = cardRef.current;
    if (card && selectedId) {
      if (scene.selectedPosition(cardPos)) {
        cardPos.project(camera);
        const w = size.width;
        const h = size.height;
        const cw = card.offsetWidth;
        const ch = card.offsetHeight;
        const x = THREE.MathUtils.clamp((cardPos.x * 0.5 + 0.5) * w - cw / 2, 8, Math.max(8, w - cw - 8));
        const y = THREE.MathUtils.clamp((-cardPos.y * 0.5 + 0.5) * h - ch - 34, 8, Math.max(8, h - ch - 8));
        card.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      } else onPick(null); // it went into the truck or out of sight
    }
  }, 1);

  const clock = useRef(0);
  const cardPos = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, delta) => {
    if (paused || reducedMotion) return;
    clock.current += Math.min(delta, 0.1); // no jumps after a hidden tab
    scene.update(clock.current);
    sound.tick(scene.audio);
    const p = pointer.current;
    p.sx += (p.x - p.sx) * Math.min(1, delta * 2.5);
    p.sy += (p.y - p.sy) * Math.min(1, delta * 2.5);
    applyCamera(camera as THREE.PerspectiveCamera, framing, p.sx, p.sy);
  });

  return <primitive object={scene.root} />;
}

/** Lowers the pixel ratio when the frame rate stays under ~45 fps (no extra dependency). */
function FpsGuard({ onDecline }: { onDecline: () => void }) {
  const acc = useRef({ t: 0, n: 0, drops: 0 });
  useFrame((_, delta) => {
    const a = acc.current;
    a.t += delta;
    a.n += 1;
    if (a.t >= 2) {
      const fps = a.n / a.t;
      if (fps < 45 && a.drops < 2) {
        a.drops += 1;
        onDecline();
      }
      a.t = 0;
      a.n = 0;
    }
  });
  return null;
}

export default function PostalTruckScene(props: PostalTruckSceneProps) {
  const low = props.quality === 'low';
  const [dpr, setDpr] = useState<number>(() => Math.min(typeof window !== 'undefined' ? window.devicePixelRatio : 1, low ? 1.5 : 2));
  const frameloop = props.paused ? 'never' : props.reducedMotion ? 'demand' : 'always';

  return (
    <Canvas
      frameloop={frameloop}
      dpr={dpr}
      camera={{ fov: CAMERA_FOV, near: 1, far: 200, position: [20, 16, 26] }}
      gl={{ alpha: true, antialias: !low || dpr < 1.5, powerPreference: 'high-performance', stencil: false }}
      onCreated={({ gl }) => {
        gl.setClearColor(0x000000, 0);
        gl.toneMapping = THREE.NeutralToneMapping;
        gl.toneMappingExposure = 1.0;
      }}
      style={{ background: 'transparent', touchAction: 'pan-y' }}
      aria-hidden
    >
      <FpsGuard onDecline={() => setDpr((d) => Math.max(1, d - 0.5))} />
      <World {...props} />
    </Canvas>
  );
}
