import { describe, expect, it } from 'vitest';
import { restoreAll, toNative } from '../../src/core/expressions/native';
import { rewriteExpression } from '../../src/core/expressions/rewrite';

// The exporter rewrites expressions into Bodymovin's form; the importer turns them back. Exporting the turned-back text again must give
// the text that was imported, or a round trip would change every expression.
const SAMPLES = [
  'transform.position + [10, 0]',
  'wiggle(2, 30)',
  'var a = thisComp.layer(1).transform.opacity;\na * 2 - 5',
  'if (time > 1) {\n    100;\n} else {\n    0;\n}',
  '-value',
  'loopOut("cycle")',
  'thisComp.layer("Price tag").transform.scale / 2',
];

describe('expressions', () => {
  it.each(SAMPLES)('round-trips %s', (source) => {
    const exported = rewriteExpression(source).text!;
    expect(exported).toContain('$bm_rt');
    const native = toNative(exported);
    expect(native).not.toBeNull();
    expect(rewriteExpression(native!).text).toBe(exported);
  });

  it('keeps text it cannot read back', () => {
    expect(toNative('$bm_rt = (')).toBeNull();
    expect(toNative('plain()')).toBeNull();
  });

  it('restores every expression in a composition', () => {
    const data = {
      layers: [{ ks: { p: { x: rewriteExpression('wiggle(2, 30)').text } } }, { ks: { o: { x: '$bm_rt = (' } } }],
    };
    expect(restoreAll(data)).toEqual({ restored: 1, kept: 1 });
    expect(data.layers[0].ks.p!.x).toBe('wiggle(2, 30);');
  });
});
