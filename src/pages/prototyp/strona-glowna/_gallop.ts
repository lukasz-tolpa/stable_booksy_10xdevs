// PROTOTYP — do wyrzucenia. Smugi galopu ze znaku marki jako osobne kształty, żeby w kulminacji („11:00 Jazda.”)
// każda mogła dorysować się od piersi konia w tył. Geometria i gradienty jak `#goh-bands-light` w `_brand.svg`;
// koń i jasne partie przychodzą z arkusza (`#goh-body`, `#goh-hi`). To kształt znaku, nie treść.

export interface GallopBand {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Gradient z arkusza: `#goh-fade-<fade>-light`. */
  fade: string;
  /** Kolejność dorysowania: grzywa od góry, potem nogi. */
  order: number;
}

/** Kolejność rysowania jak w arkuszu (nakładanie się smug), kolejność ruchu w `order`. */
export const GALLOP_BANDS: readonly GallopBand[] = [
  { x: 988, y: 229.12, width: 125.6, height: 19.26, fade: "mane-a", order: 0 },
  { x: 858, y: 273.6, width: 225.5, height: 16.1, fade: "mane-c", order: 2 },
  { x: 958, y: 260.38, width: 111.9, height: 13.5, fade: "mane-b", order: 1 },
  { x: 860, y: 292.12, width: 121.6, height: 26.5, fade: "mane-d", order: 3 },
  { x: 746, y: 464.38, width: 92, height: 20.5, fade: "hind", order: 6 },
  { x: 974, y: 474.38, width: 126.2, height: 18, fade: "front", order: 4 },
  { x: 1028, y: 486.12, width: 34, height: 6.26, fade: "accent", order: 5 },
];
