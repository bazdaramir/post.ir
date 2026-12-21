/**
 * Static, ~2 KB isometric illustration shown while the 3D chunk loads and on devices
 * without WebGL. Same palette and composition as the 3D scene.
 */
import { DEFAULT_COLORS, type PostalBrandColors } from './postalScene';

export default function PostalTruckFallback({ colors }: { colors?: Partial<PostalBrandColors> }) {
  const c = { ...DEFAULT_COLORS, ...colors };
  return (
    <svg viewBox="0 0 640 400" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" aria-hidden="true" style={{ display: 'block' }}>
      {/* island */}
      <path d="M40 250 L330 105 L610 245 L320 390 Z" fill={c.ground} />
      <path d="M40 250 L320 390 L320 400 L40 260 Z" fill="#D3DBE6" />
      <path d="M320 390 L610 245 L610 255 L320 400 Z" fill="#C5CFDC" />
      {/* soft truck shadow */}
      <ellipse cx="360" cy="285" rx="150" ry="48" fill="#0D1B33" opacity="0.12" />
      {/* cargo box */}
      <path d="M230 245 L230 140 L400 225 L400 330 Z" fill={c.body} />
      <path d="M230 140 L300 105 L470 190 L400 225 Z" fill="#FFFFFF" />
      <path d="M230 245 L400 330 L400 310 L230 225 Z" fill={c.blue} />
      <path d="M230 222 L400 307 L400 300 L230 215 Z" fill={c.accent} />
      <circle cx="350" cy="250" r="22" fill={c.blue} />
      <path d="M339 244 h22 v14 h-22 z" fill="#FFF" />
      {/* cab */}
      <path d="M400 330 L400 225 L470 190 L470 295 Z" fill="#E7ECF3" />
      <path d="M400 230 L470 195 L510 215 L440 250 Z" fill="#FFFFFF" />
      <path d="M440 250 L510 215 L510 300 L440 335 Z" fill="#EEF2F7" />
      <path d="M446 258 L504 229 L504 255 L446 284 Z" fill="#22324A" />
      <path d="M440 315 L510 280 L510 300 L440 335 Z" fill={c.blue} />
      {/* wheels */}
      <ellipse cx="270" cy="282" rx="16" ry="20" fill="#23272E" />
      <ellipse cx="420" cy="352" rx="16" ry="20" fill="#23272E" />
      {/* parcels */}
      <path d="M120 250 l30 -15 l30 15 l-30 15 z" fill="#D9B27F" />
      <path d="M120 250 v28 l30 15 v-28 z" fill={c.cardboard} />
      <path d="M150 265 v28 l30 -15 v-28 z" fill="#B48651" />
      <path d="M520 300 l24 -12 l24 12 l-24 12 z" fill="#D9B27F" />
      <path d="M520 300 v22 l24 12 v-22 z" fill={c.cardboard} />
      <path d="M544 312 v22 l24 -12 v-22 z" fill="#B48651" />
    </svg>
  );
}
