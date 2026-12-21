/** WebGL part of PostOfficeCounter3D (code-split). */
import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { applyCamera, CAMERA_FOV, createEdgeFade, createEnvironment, type PostalBrandColors } from '../PostalTruckHero3D/postalScene';
import { createCounterScene } from './counterScene';
import { counterFraming } from './framing';

export interface CounterCanvasProps {
  colors?: Partial<PostalBrandColors>;
  fontFamily?: string;
  quality: 'high' | 'low';
  paused: boolean;
  reducedMotion: boolean;
  parallax: boolean;
}

function Room({ colors, fontFamily, quality, paused, reducedMotion, parallax }: CounterCanvasProps) {
  const { camera, size, gl, scene: three, invalidate } = useThree();
  const key = JSON.stringify([colors, fontFamily, quality]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const scene = useMemo(() => createCounterScene({ colors, fontFamily, quality }), [key]);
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
  const fade = useMemo(() => createEdgeFade({ center: [0.5, 0.5], radius: [0.56, 0.58], inner: 0.62 }), []);
  useEffect(() => () => fade.dispose(), [fade]);
  const framing = useMemo(() => counterFraming(size.width / Math.max(1, size.height)), [size.width, size.height]);
  const ptr = useRef({ x: 0, y: 0, sx: 0, sy: 0 });
  useEffect(() => {
    if (!parallax || reducedMotion) return;
    const onMove = (e: PointerEvent) => {
      const r = gl.domElement.getBoundingClientRect();
      ptr.current.x = THREE.MathUtils.clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1.5, 1.5);
      ptr.current.y = THREE.MathUtils.clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1.5, 1.5);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [parallax, reducedMotion, gl]);
  useEffect(() => {
    applyCamera(camera as THREE.PerspectiveCamera, framing);
    if (reducedMotion) scene.update(5.5);
    invalidate();
  }, [camera, framing, reducedMotion, scene, invalidate]);

  const clock = useRef(5.5);
  useFrame((_, delta) => {
    if (paused || reducedMotion) return;
    clock.current += Math.min(delta, 0.1);
    scene.update(clock.current);
    const p = ptr.current;
    p.sx += (p.x - p.sx) * Math.min(1, delta * 2.5);
    p.sy += (p.y - p.sy) * Math.min(1, delta * 2.5);
    applyCamera(camera as THREE.PerspectiveCamera, framing, p.sx, p.sy);
  });
  useFrame(() => {
    gl.autoClear = false;
    gl.clear();
    gl.render(three, camera);
    fade.render(gl);
  }, 1);
  return <primitive object={scene.root} />;
}

export default function CounterCanvas(props: CounterCanvasProps) {
  const low = props.quality === 'low';
  return (
    <Canvas
      frameloop={props.paused ? 'never' : props.reducedMotion ? 'demand' : 'always'}
      dpr={[1, low ? 1.5 : 2]}
      camera={{ fov: CAMERA_FOV, near: 1, far: 200, position: [12, 10, 16] }}
      gl={{ alpha: true, antialias: true, powerPreference: 'high-performance', stencil: false }}
      onCreated={({ gl }) => {
        gl.setClearColor(0x000000, 0);
        gl.toneMapping = THREE.NeutralToneMapping;
      }}
      style={{ background: 'transparent', touchAction: 'pan-y' }}
      aria-hidden
    >
      <Room {...props} />
    </Canvas>
  );
}
