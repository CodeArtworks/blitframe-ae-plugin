import { describe, expect, it } from 'vitest';
import { ago, compMeta, formatSize, formatTime, listNames, plural, safeName, shortPath, someNames } from '../../src/core/format';
import { countBySeverity, groupFindings } from '../../src/core/findings';

describe('format', () => {
  it('shortens long lists and paths but keeps short ones whole', () => {
    expect(someNames(['a', 'b', 'c'])).toBe('a, b, c');
    expect(someNames(['a', 'b', 'c', 'd', 'e', 'f'])).toBe('a, b, c, d, e, f');
    expect(someNames(['a', 'b', 'c', 'd', 'e', 'f', 'g'])).toBe('a, b, c, d, e and 2 more');
    expect(shortPath('C:/Work/x', 44)).toBe('C:/Work/x');
    const long = shortPath('C:/Users/dana/OneDrive - Studio/Clients/Summer campaign 2026/Exports/Summer Sale 16x9', 34);
    expect(long).toHaveLength(34);
    expect(long.startsWith('C:/Users/')).toBe(true);
    expect(long.endsWith('Summer Sale 16x9')).toBe(true);
  });

  it('counts and times read naturally', () => {
    expect(plural(1, 'layer', 'layers')).toBe('1 layer');
    expect(plural(3, 'layer', 'layers')).toBe('3 layers');
    expect(formatTime(15)).toBe('0:15');
    expect(formatTime(8.5)).toBe('0:08.5');
    expect(formatTime(75)).toBe('1:15');
    expect(formatTime(9.9999999)).toBe('0:10');
    expect(formatTime(59.97)).toBe('1:00');
    expect(formatSize(412000)).toBe('402 KB');
    expect(formatSize(2_950_000)).toBe('2.8 MB');
    expect(formatSize(3 * 1024 ** 3)).toBe('3.00 GB');
  });

  it('describes compositions and lists', () => {
    expect(compMeta({ width: 1920, height: 1080, frameRate: 29.97, duration: 8.5 })).toBe('1920×1080 · 29.97 fps · 0:08.5');
    expect(listNames(['A'])).toBe('A');
    expect(listNames(['A', 'B', 'C'])).toBe('A, B and C');
    expect(listNames(['A', 'B', 'C', 'D', 'E'])).toBe('A, B and 3 more');
  });

  it('says how long ago', () => {
    const now = Date.UTC(2026, 10, 29, 12);
    expect(ago(now - 10_000, now)).toBe('just now');
    expect(ago(now - 5 * 60_000, now)).toBe('5 min ago');
    expect(ago(now - 3 * 3_600_000, now)).toBe('3 h ago');
    expect(ago(now - 26 * 3_600_000, now)).toBe('yesterday');
    expect(ago(now - 3 * 86_400_000, now)).toBe('3 days ago');
  });

  it('makes a composition name safe as a folder name', () => {
    expect(safeName('Sale: 50%/off?')).toBe('Sale_ 50%_off_');
    expect(safeName('   ')).toBe('composition');
  });
});

describe('findings', () => {
  it('groups by layer with the worst groups first', () => {
    const groups = groupFindings([
      { severity: 'warning', message: 'w1', comp: 'C', layer: 'A' },
      { severity: 'error', message: 'e1', comp: 'C', layer: 'B' },
      { severity: 'warning', message: 'w2', comp: 'C', layer: 'B' },
    ]);
    expect(groups.map((g) => g.layer)).toEqual(['B', 'A']);
    expect(groups[0].items).toHaveLength(2);
    expect(countBySeverity(groups.flatMap((g) => g.items))).toEqual({ error: 1, warning: 2, info: 0 });
  });
});
