import type { Lottie } from './types';

// What After Effects' native gradient can represent. Anything else throws: an invalid value as a plain error, a representable-only-
// as-a-render case as "NativePreviewRequired", so the caller can fall back before creating any project items.

function fallback(message: string): never {
  var error = new Error(message);
  error.name = 'NativePreviewRequired';
  throw error;
}

function values(g: Lottie, value: Lottie): number[] {
  if (
    !g ||
    typeof g.p !== 'number' ||
    g.p < 1 ||
    g.p > 16 ||
    Math.floor(g.p) !== g.p ||
    !Array.isArray(value) ||
    value.length < g.p * 4 ||
    (value.length - g.p * 4) % 2 ||
    (value.length - g.p * 4) / 2 > 16
  ) {
    throw new Error('Invalid gradient stop count or data length');
  }
  var previous = -Infinity,
    i;
  for (i = 0; i < value.length; i++) {
    if (typeof value[i] !== 'number' || !isFinite(value[i])) {
      throw new Error('Gradient stops must be finite numbers');
    }
  }
  for (i = 0; i < g.p * 4; i += 4) {
    if (value[i] < previous) {
      throw new Error('Gradient color positions must be sorted');
    }
    previous = value[i];
  }
  previous = -Infinity;
  for (i = g.p * 4; i < value.length; i += 2) {
    if (value[i] < previous) {
      throw new Error('Gradient alpha positions must be sorted');
    }
    previous = value[i];
  }
  return value;
}

export interface GradientKey {
  t: number;
  s: number[];
  h?: Lottie;
  i?: Lottie;
  o?: Lottie;
}

export function gradientKeys(g: Lottie): GradientKey[] {
  if (!g || !g.k) {
    throw new Error('Missing gradient data');
  }
  if (g.k.x !== undefined) {
    throw new Error('Bake gradient expressions before import');
  }
  if (g.k.a !== 1) {
    return [{ t: 0, s: values(g, g.k.k) }];
  }
  var frames = g.k.k,
    result: GradientKey[] = [];
  if (!Array.isArray(frames) || !frames.length) {
    throw new Error('Invalid gradient keyframes');
  }
  for (var i = 0; i < frames.length; i++) {
    var frame = frames[i],
      value = frame.s;
    if (typeof frame.t !== 'number' || !isFinite(frame.t) || (i && frame.t <= frames[i - 1].t)) {
      throw new Error('Gradient key times must be finite and strictly increasing');
    }
    if (value === undefined && i > 0) {
      value = frames[i - 1].e === undefined ? result[i - 1].s : frames[i - 1].e;
    }
    result.push({ t: frame.t, s: values(g, value), h: frame.h, i: frame.i, o: frame.o });
    if (frame.e !== undefined) {
      values(g, frame.e);
    }
  }
  return result;
}

export interface EaseControl {
  x: number;
  y: number;
}

export function gradientControl(source: Lottie, defaultValue: EaseControl): EaseControl {
  if (!source) {
    return defaultValue;
  }
  function component(value: Lottie): Lottie {
    if (Array.isArray(value)) {
      if (!value.length) {
        throw new Error('Gradient easing has no components');
      }
      for (var i = 1; i < value.length; i++) {
        if (value[i] !== value[0]) {
          fallback('Per-component gradient easing requires a rendered preview');
        }
      }
      return value[0];
    }
    return value;
  }
  var x = component(source.x),
    y = component(source.y);
  if (typeof x !== 'number' || typeof y !== 'number' || !isFinite(x) || !isFinite(y)) {
    throw new Error('Gradient easing must be finite');
  }
  if (x < 0 || x > 1 || y < 0 || y > 1) {
    fallback('Gradient easing exceeds the native profile');
  }
  return { x: x, y: y };
}

export function gradientEase(resolved: GradientKey[], index: number): { incoming: EaseControl; outgoing: EaseControl; hold: boolean } {
  var hold = resolved[index].h === 1 || resolved[index].h === true;
  var previousHold = index > 0 && (resolved[index - 1].h === 1 || resolved[index - 1].h === true);
  var outgoing = gradientControl(hold || index === resolved.length - 1 ? null : resolved[index].o, {
    x: 1 / 3,
    y: 1 / 3,
  });
  var incoming = gradientControl(index > 0 && !previousHold ? resolved[index - 1].i : null, { x: 2 / 3, y: 2 / 3 });
  // AE's 0.1% minimum influence cannot represent these curves exactly.
  if ((outgoing.x !== outgoing.y && outgoing.x < 0.001) || (incoming.x !== incoming.y && 1 - incoming.x < 0.001 - 1e-12)) {
    fallback("Gradient easing exceeds AE's native influence precision");
  }
  return { incoming: incoming, outgoing: outgoing, hold: hold };
}

export function checkGradient(g: Lottie): GradientKey[] {
  var resolved = gradientKeys(g);
  for (var i = 0; i < resolved.length; i++) {
    gradientEase(resolved, i);
    if (i && resolved[i].s.length !== resolved[i - 1].s.length) {
      fallback('Changing gradient stop counts requires a rendered preview');
    }
    var end = g.k.a === 1 && g.k.k[i].e;
    if (i + 1 < resolved.length && end && resolved[i].h !== 1 && resolved[i].h !== true) {
      var next = resolved[i + 1].s;
      if (end.length !== next.length) {
        fallback('Discontinuous gradient endpoints require a rendered preview');
      }
      for (var c = 0; c < end.length; c++) {
        if (end[c] !== next[c]) {
          fallback('Discontinuous gradient endpoints require a rendered preview');
        }
      }
    }
  }
  return resolved;
}
