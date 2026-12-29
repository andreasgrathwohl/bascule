// Boden: eingetragen, nicht gemessen. Vergleicht den Galopp auf verschiedenem Boden innerhalb eines Ritts.
import type { Analysis } from 'bascule-auswertung';
import type { Going, Ground, Ride, Surface } from '../data/types.ts';
import { COMPARE } from './insight.ts';

export const GOING: Record<Going, string> = { firm: 'hart', good: 'gut', soft: 'tief' };
export const SURFACE: Record<Surface, string> = { grass: 'Gras', sand: 'Sand', path: 'Weg' };
export const GOINGS = Object.keys(GOING) as Going[], SURFACES = Object.keys(SURFACE) as Surface[];

export const groundText = (g?: Ground) => [g?.surface && SURFACE[g.surface], g?.going && GOING[g.going]].filter(Boolean).join(', ');
/** Ob sich das Übliche gerade nur auf gleichen Boden bezieht */
export const sameGround = (ride: Ride, before: Ride[]) => !!ride.ground?.going && before.length >= COMPARE.least && before.every((r) => r.ground?.going === ride.ground!.going);

export interface GroundRow { going: Going; seconds: number; stride: number; speed: number; perMinute: number }
/** Galopp je Boden, erst wenn zwei verschiedene eingetragen sind. Unter 30 Sekunden keine Aussage. */
export function byGround(a: Analysis, g?: Ground): GroundRow[] {
  if (!a.course || !g) return [];
  const rows = GOINGS.flatMap((going): GroundRow[] => {
    const own = a.course!.stretches.filter((s) => (g.at?.[Math.round(s.from)] ?? g.going) === going), seconds = own.reduce((t, s) => t + s.to - s.from - s.missing, 0);
    const strides = a.strides.filter((q) => q.gait === 'canter' && own.some((s) => q.t >= s.from && q.t < s.to));
    if (seconds < 30 || strides.length < 20) return [];
    const speed = own.reduce((t, s) => t + s.distance, 0) / (seconds / 60), each = strides.reduce((t, q) => t + q.duration, 0) / strides.length;
    return [{ going, seconds, speed, stride: (speed / 60) * each, perMinute: 60 / each }];
  });
  return rows.length > 1 ? rows : [];
}
