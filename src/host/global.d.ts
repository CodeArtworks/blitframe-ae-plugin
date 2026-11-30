// ExtendScript has JSON only through the json2.js include at the top of the bundle.
declare var JSON: {
  stringify(value: unknown): string;
  parse(text: string): unknown;
};

// ES5 additions the build supplies: Array.isArray is replaced by a ponyfill (vite-cep-plugin's jsxPonyfill).
interface ArrayConstructor {
  isArray(value: unknown): value is any[];
}

interface Error {
  name: string;
}

// Present in After Effects but missing from the typings.
interface Project {
  readonly dirty: boolean;
}

// Added in later After Effects versions than the typings cover; checked with typeof before use.
declare const ParagraphDirection: { DIRECTION_LEFT_TO_RIGHT: number; DIRECTION_RIGHT_TO_LEFT: number };
declare const FontCapsOption: { FONT_NORMAL_CAPS: number; FONT_SMALL_CAPS: number; FONT_ALL_CAPS: number };
