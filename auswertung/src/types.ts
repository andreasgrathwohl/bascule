export type Gait = 'stand' | 'walk' | 'trot' | 'canter';
export type Hand = 'left' | 'right' | 'straight';

export type Place = 'saddle' | 'rider';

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
  /** Tempo aus dem GPS in m/min, t in Sekunden ab der ersten Probe */
  speed?: { t: number; v: number }[];
  /** GPS-Punkte, t wie bei speed */
  track?: TrackPoint[];
  /** Vom Handy statt vom Sensor. rider: am Körper des Reiters, misst also ihn und nicht den Rumpf des Pferds */
  phone?: Place;
  /** Nur Handy: von bis in Sekunden, als der Bildschirm gesperrt oder eine andere App offen war */
  away?: [number, number][];
  /** Früher gelernte Seite des Pferds, siehe Analysis.leadReference */
  leadReference?: LeadReference;
}

/** Meter ab dem ersten Punkt; v = Tempo in m/min; up = Steigen in m/s. hAcc und sAcc: Genauigkeit, die das GPS selbst angibt */
export interface TrackPoint { t: number; east: number; north: number; height: number; v: number; up: number; hAcc: number; sAcc: number }

export type Slope = 'up' | 'flat' | 'down';
/** Zusammenhängende Galoppstrecke. from und to in ganzen Sekunden, Meter; missing = Sekunden ohne GPS */
export interface Stretch { from: number; to: number; distance: number; missing: number; up: number; down: number; /** Länge des Galoppsprungs */ stride: number | null }
/** at: Meter ab Beginn. before: Tempo im Anritt, m/min. lost: Sekunden, null = nicht bestimmbar */
export interface CourseJump { at: number; before: number | null; lost: number | null }
/** Weg des Ritts, nur mit GPS. Listen haben einen Wert je Sekunde, null = kein Empfang */
export interface Course {
  /** Meter nach Osten und Norden ab dem ersten Punkt */
  x: (number | null)[]; y: (number | null)[];
  /** Tempo in m/min */
  v: (number | null)[];
  /** Höhe in Metern, Steigung 0.05 = 5 % */
  z: (number | null)[]; grade: (number | null)[];
  distance: number; up: number; down: number;
  missing: number;
  /** Mittleres Galopptempo, m/min */
  canterSpeed: number | null;
  stretches: Stretch[];
  /** Galopp nach Steigung, speed in m/min */
  slopes: Partial<Record<Slope, { strides: number; speed: number; stride: number; perMinute: number }>>;
  /** Länge der Galoppsprünge spät gegen früh, bei gleichem Tempo und gleicher Steigung. -0.05 = 5 % kürzer */
  tiring: { change: number; strides: number } | null;
  /** Je Sprung aus Analysis.jumps */
  jumps: CourseJump[];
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
  /** Vertikale Bewegung je Stoß in Metern */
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
  /** Nur Handy: Sekunden bei gesperrtem Bildschirm oder in einer anderen App, davon ohne Messung */
  away?: { seconds: number; missing: number };
  gaits: Span<Gait>[];
  hands: Span<Hand>[];
  handChanges: number;
  /** Sekunden je Gangart und Hand, ohne Stehen */
  table: Record<Exclude<Gait, 'stand'>, Record<Hand, number>>;
  strides: Stride[];
  rhythm: Partial<Record<Gait, Rhythm>>;
  movement: Partial<Record<Gait, Movement>>;
  jumps: Jump[];
  /** null = kein GPS, etwa in der Halle */
  course: Course | null;
  /** Galopp auf welchem Fuß */
  leads: Span<'left' | 'right'>[];
  /** Sekunden, in denen Fuß und Hand nicht zusammenpassen: Außen- oder falscher Galopp */
  counterCanter: number;
  leadReference: LeadReference | null;
  /** Stärke der vertikalen Bewegung in g, ein Wert je LEVEL_S Sekunden. null = keine Daten */
  level: (number | null)[];
}
