export type Gait = 'stand' | 'walk' | 'trot' | 'canter';
export type Hand = 'left' | 'right' | 'straight';

/** Rohdaten eines Ritts. Proben sind nummeriert, Lücken bleiben Lücken. */
export interface RawRide {
  /** Proben je Sekunde */
  rate: number;
  index: ArrayLike<number>;
  /** g, Achsen des Sensors, je Probe [x, y, z] */
  acc: ArrayLike<ArrayLike<number>>;
  /** Grad je Sekunde */
  gyro: ArrayLike<ArrayLike<number>>;
}

export interface Span<T> { from: number; to: number; value: T } // Sekunden ab Beginn

export interface Stride {
  t: number;
  duration: number;
  gait: Gait;
  /** Abweichung vom eigenen Takt der Nachbarn, 0.05 = 5 % zu langsam. null = zu wenig Nachbarn */
  deviation: number | null;
}

export interface Rhythm {
  strides: number;
  /** Ganze Bewegungsabläufe je Minute: jedes Bein einmal. Ein Trab mit 156 Tritten hat 78. */
  perMinute: number;
  /** Anteil im Takt, 0..1 */
  steady: number;
  /** Stellen, an denen der Takt verloren ging, in Sekunden */
  losses: number[];
}

export interface Analysis {
  duration: number;
  /** Sekunden ohne brauchbare Daten */
  missing: number;
  gaits: Span<Gait>[];
  hands: Span<Hand>[];
  handChanges: number;
  /** Sekunden je Gangart und Hand, ohne Stehen */
  table: Record<Exclude<Gait, 'stand'>, Record<Hand, number>>;
  strides: Stride[];
  rhythm: Partial<Record<Gait, Rhythm>>;
}
