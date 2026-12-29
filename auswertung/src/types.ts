export type Gait = 'stand' | 'walk' | 'trot' | 'canter';
export type Hand = 'left' | 'right' | 'straight';

/** Rohdaten eines Ritts. Proben sind nummeriert, Lücken bleiben Lücken. */
export interface RawRide {
  /** Proben je Sekunde */
  rate: number;
  index: ArrayLike<number>;
  /** g, Achsen des Sensors, je Probe x, y, z hintereinander */
  acc: ArrayLike<number>;
  /** Grad je Sekunde */
  gyro: ArrayLike<number>;
  /** ±80-g-Kanal um Stöße, falls vorhanden */
  high?: { index: number; g: ArrayLike<number> }[];
  /** Tempo aus dem GPS in m/s, t in Sekunden ab der ersten Probe */
  speed?: { t: number; v: number }[];
  /** Früher gelernte Seite des Pferds, siehe Analysis.leadReference */
  leadReference?: LeadReference;
}

/** Wie sich Linksgalopp bei diesem Pferd und diesem Sitz des Sensors zeigt. */
export interface LeadReference { re: number; im: number }

export interface Jump {
  /** Absprung und Landung in Sekunden */
  takeoff: number;
  landing: number;
  airTime: number;
  /** Weg des Sensors über seine mittlere Höhe im Galopp, Meter. null = nicht bestimmbar */
  height: number | null;
  /** Meter, nur mit GPS */
  width: number | null;
  landingG: number;
  /** Dauer der letzten Galoppsprünge davor, der letzte zuletzt */
  approach: number[];
  /** Galoppsprünge seit dem vorigen Hindernis, null = keine Folge */
  stridesSinceLast: number | null;
}

export interface Movement {
  strides: number;
  /** Auf und Ab je Stoß in Metern */
  rise: number;
  /** Sekunden je Stoß, in denen der Rumpf fast schwerelos ist. Näherung für die Schwebephase */
  light: number;
  /** Nur Trab: 1 = beide Hälften gleich. Leichttraben senkt den Wert */
  symmetry: number | null;
  /** Nur Galopp: Nicken in Grad, von ganz oben bis ganz unten */
  nod: number | null;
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
  movement: Partial<Record<Gait, Movement>>;
  jumps: Jump[];
  /** Galopp auf welchem Fuß */
  leads: Span<'left' | 'right'>[];
  /** Sekunden, in denen Fuß und Hand nicht zusammenpassen: Außen- oder falscher Galopp */
  counterCanter: number;
  leadReference: LeadReference | null;
  /** Stärke des Auf und Ab in g, ein Wert je LEVEL_S Sekunden. null = keine Daten */
  level: (number | null)[];
}
