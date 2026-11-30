// data.json values are polymorphic (a number, an array, a keyframe list, an object per version), and After Effects' property tree is
// reached by match names at run time, so both stay loosely typed here and every builder checks what it reads, as the ExtendScript it
// was ported from did.
export type Lottie = any;
export type AeProperty = any;
export type AeLayer = any;

export interface ImportNote {
  severity: 'error' | 'warning';
  comp: string;
  layer: string;
  message: string;
}

export interface ImportLogger {
  lines: string[];
  notes: ImportNote[];
  errors: number;
  warnings: number;
  verbose: boolean;
  context: { comp: string; layer: string };
  log(msg: string): void;
}
