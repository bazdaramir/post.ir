import * as THREE from 'three';
import { CAMERA_FOV, type Framing } from '../PostalTruckHero3D/postalScene';

/** Fit the room (about 6.4 × 6.4 m, 3.4 m tall) to the viewport. */
export function counterFraming(aspect: number): Framing {
  const target = new THREE.Vector3(-0.1, 1.15, 0.35);
  const radius = 4.9;
  const vFov = THREE.MathUtils.degToRad(CAMERA_FOV);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
  const distance = radius / Math.sin(Math.min(vFov, hFov) / 2);
  return { target, distance: distance * 0.92, centerX: 0.5 };
}
