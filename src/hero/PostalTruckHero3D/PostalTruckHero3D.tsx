/**
 * PostalTruckHero3D — drop-in, transparent, responsive 3D hero visual for Iran Post.
 *
 *   <section className="hero">
 *     <div className="hero-copy">…</div>
 *     <PostalTruckHero3D className="hero-visual" />
 *   </section>
 *
 * - Fills its parent (width/height 100%); give the parent a size or pass `style`.
 * - Lazy: the three/R3F chunk is only fetched when the box nears the viewport.
 * - Pauses when offscreen or the tab is hidden; honours prefers-reduced-motion.
 * - Falls back to a static SVG illustration without WebGL.
 */
import { CSSProperties, lazy, ReactNode, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_COLORS, parcelInfo, type ParcelInfo, type PostalBrandColors } from './postalScene';
import ParcelCard from './ParcelCard';
import PostalTruckFallback from './PostalTruckFallback';

const PostalTruckScene = lazy(() => import('./PostalTruckScene'));

export interface PostalTruckHero3DProps {
  className?: string;
  style?: CSSProperties;
  /** Override brand colours (e.g. exact values from the brand book). */
  colors?: Partial<PostalBrandColors>;
  /** Lettering on the cargo box. Default: «پست». */
  title?: string;
  /** Small line under the lettering. Default: «شرکت ملی پست». */
  subtitle?: string;
  /** Persian-capable font stack already loaded by the site (e.g. "Vazirmatn"). */
  fontFamily?: string;
  /** Subtle camera parallax on pointer move. Default true. */
  parallax?: boolean;
  /** 'auto' picks 'low' on narrow or low-memory devices. */
  quality?: 'auto' | 'high' | 'low';
  /** Force the composition: 'auto' switches to compact framing below 640 px wide. */
  framing?: 'auto' | 'wide' | 'compact';
  /** Replace the static non-WebGL illustration. */
  fallback?: ReactNode;
  onReady?: () => void;
  /** Click/tap parcels to show tracking info. Default true. */
  interactive?: boolean;
  /** Called with the (sample) parcel info when one is selected, or null. */
  onParcelSelect?: (info: ParcelInfo | null) => void;
  /** Set false to render your own UI from onParcelSelect instead of the built-in card. */
  showParcelCard?: boolean;
  /**
   * 'contained' (default): the scene fills its own box.
   * 'fullBleed': the canvas fills the whole hero behind your copy; the scene sits in `region`
   * and the truck dissolves across `truckFade` as it reaches the copy. On phones it falls back to contained.
   */
  variant?: 'contained' | 'fullBleed';
  /** fullBleed: horizontal band (fractions of width) for the scene. Default [0.04, 0.6] (copy on the right). */
  region?: [number, number];
  /** fullBleed: truck fully visible at [0], gone at [1] (fractions of width). Default [0.52, 0.72]. */
  truckFade?: [number, number];
  /** Show the small sound toggle (sound always starts muted). Default true. */
  soundToggle?: boolean;
  /** Master volume when sound is on, 0..1. Default 0.5 (already very quiet). */
  volume?: number;
}

function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export default function PostalTruckHero3D({
  className,
  style,
  colors,
  title,
  subtitle,
  fontFamily,
  parallax = true,
  quality = 'auto',
  framing = 'auto',
  fallback,
  onReady,
  interactive = true,
  onParcelSelect,
  showParcelCard = true,
  variant = 'contained',
  region,
  truckFade,
  soundToggle = true,
  volume,
}: PostalTruckHero3DProps) {
  const [soundOn, setSoundOn] = useState(false);
  const full = variant === 'fullBleed';
  const cardRef = useRef<HTMLDivElement>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const info = selectedId ? parcelInfo(selectedId) : null;
  const onPick = useCallback(
    (id: string | null) => {
      setSelectedId((prev) => {
        const next = id === prev ? null : id;
        if (next !== prev) onParcelSelect?.(next ? parcelInfo(next) : null);
        return next;
      });
    },
    [onParcelSelect],
  );
  useEffect(() => {
    if (!selectedId) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onPick(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedId, onPick]);
  const ref = useRef<HTMLDivElement>(null);
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const [near, setNear] = useState(false); // has come close to the viewport (lazy mount)
  const [visible, setVisible] = useState(false);
  const [pageHidden, setPageHidden] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [width, setWidth] = useState(1024);

  useEffect(() => {
    setWebgl(hasWebGL());
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMq = () => setReducedMotion(mq.matches);
    onMq();
    mq.addEventListener('change', onMq);
    const onVis = () => setPageHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      mq.removeEventListener('change', onMq);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        setVisible(e.isIntersecting);
        if (e.isIntersecting) setNear(true);
      },
      { rootMargin: '200px 0px' },
    );
    io.observe(el);
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => {
      io.disconnect();
      ro.disconnect();
    };
  }, []);

  const deviceLow =
    typeof navigator !== 'undefined' &&
    (((navigator as any).deviceMemory ?? 8) <= 3 || (navigator.hardwareConcurrency ?? 8) <= 4);
  const q: 'high' | 'low' = quality === 'auto' ? (width < 640 || deviceLow ? 'low' : 'high') : quality;
  const compact = framing === 'auto' ? width < 640 : framing === 'compact';

  const poster = fallback ?? <PostalTruckFallback colors={colors} />;

  return (
    <div
      ref={ref}
      className={className}
      style={{ position: 'relative', width: '100%', height: '100%', minHeight: 240, background: 'transparent', ...style }}
      role="group"
      aria-label="Iran Post delivery scene — select a parcel to see sample tracking details"
    >
      {webgl === false && poster}
      {webgl && near && (
        <Suspense fallback={poster}>
          <PostalTruckScene
            colors={colors}
            title={title}
            subtitle={subtitle}
            fontFamily={fontFamily}
            quality={q}
            compact={compact}
            parallax={parallax}
            reducedMotion={reducedMotion}
            paused={!visible || pageHidden}
            onReady={onReady}
            interactive={interactive}
            selectedId={selectedId}
            onPick={onPick}
            cardRef={cardRef}
            region={full ? region ?? [0.04, 0.6] : undefined}
            truckFade={full ? truckFade ?? [0.52, 0.72] : undefined}
            edge={full ? { center: [((region ?? [0.04, 0.6])[0] + (region ?? [0.04, 0.6])[1]) / 2, 0.5], radius: [0.44, 0.7], inner: 0.4 } : undefined}
            soundOn={soundOn}
            volume={volume}
          />
        </Suspense>
      )}
      {webgl && near && soundToggle && !reducedMotion && (
        <button
          type="button"
          onClick={() => setSoundOn((v) => !v)}
          aria-pressed={soundOn}
          aria-label={soundOn ? 'قطع صدا' : 'پخش صدا'}
          title={soundOn ? 'قطع صدا' : 'پخش صدا'}
          style={{
            position: 'absolute',
            left: 16,
            bottom: 16,
            width: 44,
            height: 44,
            borderRadius: 22,
            border: 0,
            background: 'rgba(255,255,255,0.9)',
            boxShadow: '0 4px 14px rgba(14,40,90,0.14)',
            color: colors?.blue ?? DEFAULT_COLORS.blue,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 2,
          }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M11 5 6 9H3v6h3l5 4V5z" />
            {soundOn ? <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" /> : <path d="m16 9 6 6M22 9l-6 6" />}
          </svg>
        </button>
      )}
      {webgl && showParcelCard && (
        <ParcelCard
          ref={cardRef}
          info={info}
          onClose={() => onPick(null)}
          fontFamily={fontFamily ? `${fontFamily}, Tahoma, sans-serif` : undefined}
          blue={colors?.blue ?? DEFAULT_COLORS.blue}
          accent={colors?.accent ?? DEFAULT_COLORS.accent}
        />
      )}
    </div>
  );
}
