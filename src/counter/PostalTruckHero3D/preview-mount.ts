// Vanilla mount used for previews outside React (same scene module as the component).
import * as THREE from 'three';
import { createSoundscape } from './sound';
import { applyCamera, CAMERA_FOV, createEdgeFade, type EdgeFadeOptions, computeFraming, createEnvironment, createPostalScene, parcelInfo, type ParcelInfo } from './postalScene';

export interface MountOptions {
  compact?: boolean;
  quality?: 'high' | 'low';
  time?: number;
  /** Element kept above the selected parcel each frame (e.g. an info card). */
  card?: HTMLElement | null;
  /** Called with sample parcel info on click/tap, or null. */
  onSelect?: (info: ParcelInfo | null) => void;
  /** Horizontal band (fractions of width) the scene is framed into, e.g. [0, 0.56] for a full-bleed hero. */
  region?: [number, number];
  /** Truck-only fade band as fractions of width: visible at [0], gone at [1] (e.g. [0.5, 0.6]). */
  truckFade?: [number, number];
  /** Soft oval fade of the whole render toward the edges. */
  edge?: EdgeFadeOptions;
  /** Master volume of the (muted until enabled) soundscape, 0..1. Default 0.5. */
  volume?: number;
}

export function mount(canvas: HTMLCanvasElement, opts: MountOptions = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.autoClear = false;
  const fade = createEdgeFade(opts.edge);
  const sound = createSoundscape(opts.volume ?? 0.5);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const env = createEnvironment(renderer);
  scene.environment = env;
  scene.environmentIntensity = 0.45;
  const postal = createPostalScene({ quality: opts.quality });
  scene.add(postal.root);
  const cam = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 1, 200);
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  let framing = computeFraming(1, !!opts.compact);
  let raf = 0;
  let t = opts.time ?? 0;
  let last = performance.now();
  let visible = true;
  const ptr = { x: 0, y: 0, sx: 0, sy: 0 };

  let selected: string | null = null;
  const cardPos = new THREE.Vector3();
  const placeCard = () => {
    const card = opts.card;
    if (!card || !selected) return;
    if (!postal.selectedPosition(cardPos)) return setSelected(null);
    cardPos.project(cam);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const x = Math.min(Math.max((cardPos.x * 0.5 + 0.5) * w - card.offsetWidth / 2, 8), Math.max(8, w - card.offsetWidth - 8));
    const y = Math.min(Math.max((-cardPos.y * 0.5 + 0.5) * h - card.offsetHeight - 34, 8), Math.max(8, h - card.offsetHeight - 8));
    card.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  };
  const draw = () => {
    renderer.clear();
    renderer.render(scene, cam);
    fade.render(renderer);
    placeCard();
  };
  const setSelected = (id: string | null) => {
    if (id === selected) return;
    selected = id;
    postal.select(id);
    opts.onSelect?.(id ? parcelInfo(id) : null);
    if (raf === 0 || mq.matches) requestAnimationFrame(() => draw());
  };
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const hit = (e: MouseEvent) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, cam);
    return postal.pick(ray);
  };
  let lastHover = 0;
  const onHover = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || performance.now() - lastHover < 60) return;
    lastHover = performance.now();
    canvas.style.cursor = hit(e) ? 'pointer' : '';
  };
  const onClick = (e: MouseEvent) => {
    const id = hit(e);
    setSelected(id === selected ? null : id);
    if (id) sound.blip();
  };
  canvas.addEventListener('pointermove', onHover);
  canvas.addEventListener('click', onClick);
  const resize = () => {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    framing = computeFraming(cam.aspect, opts.compact ?? w < 640, opts.region);
    if (opts.truckFade) postal.setTruckFade(opts.truckFade[0] * canvas.width, opts.truckFade[1] * canvas.width);
    applyCamera(cam, framing, ptr.sx, ptr.sy);
    draw();
  };
  const frame = (now: number) => {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    t += dt;
    postal.update(t);
    sound.tick(postal.audio);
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
      postal.update(opts.time ?? 1.2);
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
    select: (id: string | null) => setSelected(id),
    /** Turn the soundscape on/off — call from a click/tap (browser autoplay rules). */
    setSound: (on: boolean) => sound.setEnabled(on),
    get soundOn() {
      return sound.enabled;
    },
    render(time: number) {
      postal.update(time);
      draw();
    },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      mq.removeEventListener('change', start);
      window.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointermove', onHover);
      canvas.removeEventListener('click', onClick);
      postal.dispose();
      env.dispose();
      sound.dispose();
      fade.dispose();
      renderer.dispose();
    },
  };
}

(window as any).PostalTruckHero = { mount };
