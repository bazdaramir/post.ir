/**
 * PostOfficeCounter3D — transparent, responsive 3D illustration of a post-office counter.
 * Parcels jiggle now and then; a customer walks in, stops at the counter and leaves (16 s loop).
 *
 *   <div style={{ height: 520 }}><PostOfficeCounter3D fontFamily="Vazirmatn" /></div>
 */
import { CSSProperties, lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { PostalBrandColors } from '../PostalTruckHero3D/postalScene';

const CounterCanvas = lazy(() => import('./CounterCanvas'));

export interface PostOfficeCounter3DProps {
  className?: string;
  style?: CSSProperties;
  colors?: Partial<PostalBrandColors>;
  /** Persian-capable font for the screens' lettering. */
  fontFamily?: string;
  parallax?: boolean;
  quality?: 'auto' | 'high' | 'low';
}

export default function PostOfficeCounter3D({ className, style, colors, fontFamily, parallax = true, quality = 'auto' }: PostOfficeCounter3DProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const [near, setNear] = useState(false);
  const [visible, setVisible] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [width, setWidth] = useState(1024);

  useEffect(() => {
    try {
      const c = document.createElement('canvas');
      setWebgl(!!(c.getContext('webgl2') || c.getContext('webgl')));
    } catch {
      setWebgl(false);
    }
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMq = () => setReduced(mq.matches);
    onMq();
    mq.addEventListener('change', onMq);
    const onVis = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      mq.removeEventListener('change', onMq);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      setVisible(e.isIntersecting);
      if (e.isIntersecting) setNear(true);
    }, { rootMargin: '200px 0px' });
    io.observe(el);
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => {
      io.disconnect();
      ro.disconnect();
    };
  }, []);

  const q = quality === 'auto' ? (width < 640 ? 'low' : 'high') : quality;
  return (
    <div
      ref={ref}
      className={className}
      style={{ position: 'relative', width: '100%', height: '100%', minHeight: 240, ...style }}
      role="img"
      aria-label="Post office counter with parcels; a customer walks up to the counter"
    >
      {webgl && near && (
        <Suspense fallback={null}>
          <CounterCanvas colors={colors} fontFamily={fontFamily} quality={q} parallax={parallax} reducedMotion={reduced} paused={!visible || hidden} />
        </Suspense>
      )}
    </div>
  );
}
