/**
 * Small RTL tracking card shown above a clicked parcel. Positioned every frame by the
 * scene (via the forwarded ref), so it follows moving parcels without React re-renders.
 * The data is generated SAMPLE data for the demo (see parcelInfo in postalScene.ts).
 */
import { forwardRef, type CSSProperties } from 'react';
import type { ParcelInfo } from './postalScene';

const toFa = (s: string) => s.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d]);

const ParcelCard = forwardRef<HTMLDivElement, { info: ParcelInfo | null; onClose: () => void; fontFamily?: string; blue?: string; accent?: string }>(
  function ParcelCard({ info, onClose, fontFamily = 'Vazirmatn, Tahoma, sans-serif', blue = '#1553B0', accent = '#FFB800' }, ref) {
    const wrap: CSSProperties = {
      position: 'absolute',
      left: 0,
      top: 0,
      width: 264,
      pointerEvents: info ? 'auto' : 'none',
      opacity: info ? 1 : 0,
      transition: 'opacity 160ms ease',
      zIndex: 2,
      willChange: 'transform',
    };
    return (
      <div ref={ref} style={wrap} dir="rtl" aria-live="polite">
        {info && (
          <div
            role="dialog"
            aria-label="اطلاعات مرسوله"
            style={{
              fontFamily,
              background: '#FFFFFF',
              borderRadius: 14,
              boxShadow: '0 12px 32px rgba(14,40,90,0.18), 0 2px 6px rgba(14,40,90,0.08)',
              overflow: 'hidden',
              color: '#14223A',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '10px 14px', background: blue, color: '#FFFFFF' }}>
              <strong style={{ fontSize: 14, fontWeight: 700 }}>پیگیری مرسوله</strong>
              <button
                type="button"
                onClick={onClose}
                aria-label="بستن"
                style={{ width: 28, height: 28, border: 0, borderRadius: 8, background: 'rgba(255,255,255,0.16)', color: '#FFFFFF', cursor: 'pointer', fontSize: 16, lineHeight: '28px' }}
              >
                ×
              </button>
            </div>
            <div style={{ padding: '12px 14px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <div style={{ fontSize: 11, color: '#5A6880' }}>کد رهگیری</div>
                <div dir="ltr" style={{ fontSize: 13, fontWeight: 600, letterSpacing: 0.5, fontVariantNumeric: 'tabular-nums', textAlign: 'right' }}>
                  {info.tracking.replace(/(\d{4})(?=\d)/g, '$1 ')}
                </div>
              </div>
              <span style={{ alignSelf: 'flex-start', fontSize: 12, fontWeight: 600, padding: '3px 10px', borderRadius: 999, background: accent, color: '#3A2A00' }}>
                {info.status}
              </span>
              <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 10, rowGap: 4, fontSize: 12.5 }}>
                <span style={{ color: '#5A6880' }}>مسیر</span>
                <span>
                  {info.from} ← {info.to}
                </span>
                <span style={{ color: '#5A6880' }}>خدمت</span>
                <span>{info.service}</span>
                <span style={{ color: '#5A6880' }}>وزن</span>
                <span>{info.weight}</span>
              </div>
              <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gridTemplateColumns: `repeat(${info.steps.length}, minmax(0, 1fr))`, gap: 4 }}>
                {info.steps.map((s, i) => (
                  <li key={s} style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 10.5, color: i <= info.step ? blue : '#8A96AA', fontWeight: i === info.step ? 700 : 400 }}>
                    <span style={{ height: 4, borderRadius: 2, background: i <= info.step ? blue : '#DDE3EC' }} />
                    {s}
                  </li>
                ))}
              </ol>
              <div style={{ fontSize: 10, color: '#8A96AA' }}>{toFa('داده‌ی نمونه — برای نمایش')}</div>
            </div>
          </div>
        )}
      </div>
    );
  },
);

export default ParcelCard;
