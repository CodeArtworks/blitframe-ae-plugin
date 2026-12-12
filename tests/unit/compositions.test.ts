import { describe, expect, it } from 'vitest';
import { readCompositions } from '../../src/platform/compositions';
import type { CompositionList } from '../../src/shared/bridge';

function batch(first: number): CompositionList {
  return {
    project: 'Project.aep',
    projectFolder: '/work',
    activeId: 201,
    itemCount: 201,
    // The middle batch contains only footage. Its size cannot tell us when to stop.
    items: first === 101 ? [] : [{ id: first, name: 'Comp ' + first, width: 1920, height: 1080, frameRate: 24, duration: 30, layers: 1, folder: '' }],
  };
}

describe('After Effects project index', () => {
  it('requests bounded, one-based batches even across folders and footage', async () => {
    const reads: number[][] = [];
    const project = await readCompositions(async (start, count) => {
      reads.push([start, count]);
      return batch(start);
    });
    expect(reads).toEqual([
      [1, 100],
      [101, 100],
      [201, 100],
    ]);
    expect(project.items.map((c) => c.id)).toEqual([1, 201]);
    expect(project.activeId).toBe(201);
  });

  it.each([{ documentId: 'other' }, { project: 'Other.aep' }, { projectFolder: '/other' }, { itemCount: 200 }])(
    'refuses to mix project data after a change to %o',
    async (change) => {
      await expect(readCompositions(async (start) => (start === 1 ? batch(start) : { ...batch(start), ...change }))).rejects.toThrow(
        'project changed',
      );
    },
  );
});
