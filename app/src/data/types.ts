import type { LeadReference, Place } from 'bascule-auswertung';
import type { Plan, Training } from '../training/plan.ts';
import type { Sport } from '../sensor/protocol.ts';

export interface Horse { id: string; name: string; leadReference?: LeadReference; events?: HorseEvent[] }

export type EventKind = 'farrier' | 'saddle' | 'vet' | 'break' | 'other';
/** Was die Werte verändern kann. day: Mittag des Tages, Millisekunden seit 1970 */
export interface HorseEvent { id: string; kind: EventKind; day: number; note?: string }

/** Kennzahlen eines Ritts, klein genug für den Vergleich über viele Ritte */
export type Metrics = Record<string, number>;

export type Going = 'firm' | 'good' | 'soft';
export type Surface = 'grass' | 'sand' | 'path';
/** Trägt man ein, der Sensor misst ihn nicht. at: Galoppstrecke (Beginn in Sekunden) mit anderem Boden als der Ritt. */
export interface Ground { surface?: Surface; going?: Going; at?: Record<number, Going> }

export interface Ride {
  /** Kennung des Sensors und Rittnummer: derselbe Ritt kommt nie doppelt */
  id: string;
  number: number;
  pages: number;
  /** Millisekunden seit 1970, 0 = unbekannt */
  start: number;
  seconds: number;
  sport: Sport;
  horse: string | null;
  /** loading: noch nicht ganz da · raw: ganz da, nicht ausgewertet · ready · failed */
  state: 'loading' | 'raw' | 'ready' | 'failed';
  example?: boolean;
  /** Vom iPhone statt vom Sensor aufgenommen, und wo es steckte. Verglichen wird nur Gleiches mit Gleichem. */
  source?: Place;
  /** Konto auf dem eigenen Server: wer geritten ist */
  rider?: string;
  /** Vom Server gemeldet, die Aufzeichnung ist noch nicht hier. Nur bei loading */
  remote?: boolean;
  version?: number;
  metrics?: Metrics;
  headline?: string;
  /** Fürs Muster in der Liste: Gangart (0 bis 3) und Stärke je Abschnitt */
  pattern?: [number, number][];
  ground?: Ground;
  /** Weggeräumt: steht nur noch im Archiv, zählt für Verlauf und Vergleich weiter */
  archived?: boolean;
  /** Gelöscht, aber gemerkt: Der Sensor bietet ihn sonst wieder an */
  removed?: boolean;
}

export interface Library { format: 1; horses: Horse[]; rides: Ride[]; plans?: Plan[]; trainings?: Training[]; /** Gemeinsamer Stand mit dem Server */ shared?: { stable: string; since: number; base: Record<string, { rev: number; data: Record<string, unknown> | null }> } }
