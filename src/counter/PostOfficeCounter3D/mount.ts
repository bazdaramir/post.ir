// Plain-JS mount of the counter scene (no React). Exposes window.PostOfficeCounter.mount(canvas, opts).
import * as THREE from 'three';
import { applyCamera, CAMERA_FOV, createEdgeFade, createEnvironment, type EdgeFadeOptions } from '../PostalTruckHero3D/postalScene';
import { createCounterScene, type CounterSceneOptions } from './counterScene';
import { counterFraming } from './framing';

export interface CounterMountOptions extends CounterSceneOptions {
  /** Fixed time (seconds) for a still frame; omit to animate. */
  time?: number;
  edge?: EdgeFadeOptions;
}

export function mount(canvas: HTMLCanvasElement, opts: CounterMountOptions = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.autoClear = false;
  const scene = new THREE.Scene();
  const env = createEnvironment(renderer);
  scene.environment = env;
  scene.environmentIntensity = 0.45;
  const counter = createCounterScene(opts);
  scene.add(counter.root);
  const fade = createEdgeFade(opts.edge ?? { center: [0.5, 0.5], radius: [0.56, 0.58], inner: 0.62 });
  const cam = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 1, 200);
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  let framing = counterFraming(1);
  let raf = 0;
  let t = opts.time ?? 5.5;
  let last = performance.now();
  let visible = true;
  const ptr = { x: 0, y: 0, sx: 0, sy: 0 };

  const draw = () => {
    renderer.clear();
    renderer.render(scene, cam);
    fade.render(renderer);
  };
  const resize = () => {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    framing = counterFraming(cam.aspect);
    applyCamera(cam, framing, ptr.sx, ptr.sy);
    draw();
  };
  const frame = (now: number) => {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    t += dt;
    counter.update(t);
    ptr.sx += (ptr.x - ptr.sx) * Math.min(1, dt * 2.5);
    ptr.sy += (ptr.y - ptr.sy) * Math.min(1, dt * 2.5);
    applyCamera(cam, framing, ptr.sx, ptr.sy);
    draw();
    raf = requestAnimationFrame(frame);
  };
  const start = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    if (mq.matches || !visible || opts.time !== undefined) {
      counter.update(opts.time ?? 5.5);
      draw();
      return;
    }
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };
  const onMove = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    ptr.x = Math.max(-1.5, Math.min(1.5, ((e.clientX - r.left) / r.width) * 2 - 1));
    ptr.y = Math.max(-1.5, Math.min(1.5, ((e.clientY - r.top) / r.height) * 2 - 1));
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    start();
  });
  io.observe(canvas);
  mq.addEventListener('change', start);
  window.addEventListener('pointermove', onMove, { passive: true });
  resize();
  start();
  return {
    render(time: number) {
      counter.update(time);
      draw();
    },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      mq.removeEventListener('change', start);
      window.removeEventListener('pointermove', onMove);
      counter.dispose();
      fade.dispose();
      env.dispose();
      renderer.dispose();
    },
  };
}

(window as any).PostOfficeCounter = { mount };
