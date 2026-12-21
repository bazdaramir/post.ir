# PostalTruckHero3D

Real-time, procedural 3D hero visual for Iran Post (React + TypeScript + Three.js + React Three Fiber).

## Install

```bash
npm i three @react-three/fiber
```
Peer versions tested: three 0.170, @react-three/fiber 8, React 18 (no drei needed).
Copy the `PostalTruckHero3D/` folder into your project (for example `src/components/`).

## Use

```tsx
import PostalTruckHero3D from '@/components/PostalTruckHero3D';

<section className="hero" dir="rtl">
  <div className="hero-copy">…your headline and buttons…</div>
  <div className="hero-visual" style={{ height: 'min(70vh, 640px)' }}>
    <PostalTruckHero3D fontFamily="Vazirmatn" />
  </div>
</section>
```

The component fills its parent, has a transparent background, renders no text or UI of its own,
and never captures scroll (touch-action pan-y). Clicks on the canvas are used only for selecting parcels.

## Props

| prop | default | notes |
|---|---|---|
| `colors` | Iran Post palette | `{ blue, blueDeep, accent, body, ground, road, cardboard }`; pass exact brand-book hex values |
| `title` / `subtitle` | `پست` / `شرکت ملی پست` | lettering painted on the cargo box |
| `fontFamily` | Vazirmatn → Tahoma | any Persian-capable font your site already loads; the decal redraws once it is ready |
| `parallax` | `true` | very small camera shift with the pointer (±3°) |
| `quality` | `'auto'` | `'low'` under 640 px or on low-memory devices: lower DPR cap, fewer segments, no secondary motion |
| `framing` | `'auto'` | `'compact'` below 640 px: tighter on the truck, whole truck always in view |
| `fallback` | SVG illustration | shown without WebGL and while the 3D chunk loads |
| `onReady` | — | fires after the first framed render |
| `interactive` | `true` | click/tap parcels to select them |
| `onParcelSelect` | — | `(info \| null) => void` with the selected parcel's sample data |
| `showParcelCard` | `true` | built-in tracking card above the selected parcel |

## What it does

- One seamless 22 s loop. The truck stands at the bay while row A feeds parcels through its open
  side door, then drives off to the right and out of frame (no reversing), stays away a few seconds,
  and comes back in from the left. Row B carries parcels from a pallet into the open shed — both
  conveyors run all the time.
- People: a sorter follows passing parcels with a scanner, a loader sets parcels on row B, a courier
  walks parcels to the trolley, and a motorbike courier rides in, stops at the post box and leaves.
- Click or tap any parcel: a yellow pin marks it and a small RTL card follows it with a (sample)
  tracking code, status, route, service, weight and progress. Use `onParcelSelect` to drive your own UI
  with real tracking data, or `showParcelCard={false}` to hide the built-in card. Esc closes it.
- The truck's sliding side door closes before it drives off and opens after it parks.
- An oval edge fade (one full-screen blend pass, no render targets) keeps the hero from reading as a
  rectangle and lets the truck dissolve as it leaves the frame.
- `prefers-reduced-motion`: a single composed still, no render loop.
- Pauses completely when offscreen or when the tab is hidden; the three/R3F chunk is lazy-loaded.

## Budget

- About 55k triangles at `high`, 28k at `low` (rounded bevels and smoother wheels/trees are high-only).
  No shadow maps, no post-processing stack, no physics.
- Zero external assets: geometry is procedural; branding, labels, road markings and soft contact
  shadows are drawn to small canvases at runtime. Reflections come from three's procedural RoomEnvironment.
- Static pieces are merged per material, static parcels and conveyor rollers are instanced.
- DPR is capped at 2 (1.5 on low) and drops automatically if the frame rate declines.

## Files

- `PostalTruckHero3D.tsx`: wrapper (lazy mount, visibility, reduced motion, WebGL detection)
- `PostalTruckScene.tsx`: R3F canvas, camera rig, parallax, frame loop
- `postalScene.ts`: framework-agnostic scene builder and animation (`createPostalScene`, `createEnvironment`, `createEdgeFade`, `computeFraming`, `applyCamera`)
- `ParcelCard.tsx`: the tracking card
- `PostalTruckFallback.tsx`: static SVG
- `preview-mount.ts`: optional plain-JS mount of the same scene (for non-React pages)

## Next.js

Render it client-side: `const PostalTruckHero3D = dynamic(() => import('@/components/PostalTruckHero3D'), { ssr: false })`.
