import type { LeadReference } from 'bascule-auswertung';
import type { Sport } from '../sensor/protocol.ts';

export interface Horse { id: string; name: string; leadReference?: LeadReference }

/** Kennzahlen eines Ritts, klein genug für den Vergleich über viele Ritte */
export type Metrics = Record<string, number>;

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
  version?: number;
  metrics?: Metrics;
  headline?: string;
  /** Fürs Muster in der Liste: Gangart (0 bis 3) und Stärke je Abschnitt */
  pattern?: [number, number][];
  /** Gelöscht, aber gemerkt: Der Sensor bietet ihn sonst wieder an */
  removed?: boolean;
}

export interface Library { format: 1; horses: Horse[]; rides: Ride[] }
