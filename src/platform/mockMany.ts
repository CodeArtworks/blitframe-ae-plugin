import type { CompositionInfo } from '../shared/bridge';
import type { Identity } from '../core/auth/oidc';
import type { Finding } from '../core/findings';
import type { Project } from '../core/blitframe/types';
import type { ProjectCheck } from '../core/project/reader';

// The mock's ?many=1 data: a big, wordy project, to see how every screen copes with long lists and long names.

const FORMATS = ['16x9', '9x16', '1x1', '4x5'];
const SIZES: Record<string, [number, number]> = { '16x9': [1920, 1080], '9x16': [1080, 1920], '1x1': [1080, 1080], '4x5': [1080, 1350] };

export const MANY_IDENTITY: Identity = {
  email: 'dana.lopez-hernandez@northwind-creative-studio.example',
  workspaceId: 'w-1',
  workspaceName: 'Northwind Creative Studio International – Client Services',
  role: 'owner',
};

export const MANY_PROJECT = 'Summer campaign 2026 – master edit – final final DO NOT DELETE (Dana).aep';

export function manyComps(): CompositionInfo[] {
  const comps: CompositionInfo[] = [];
  for (let i = 0; i < 60; i++) {
    const format = FORMATS[i % FORMATS.length];
    const [width, height] = SIZES[format];
    comps.push({
      id: 11 + i,
      name:
        i % 7 === 0
          ? 'Summer Sale – Instagram Story – Variant ' + (i + 1) + ' – Spanish voiceover with legal super – approved by client ' + format
          : 'Summer Sale ' + format + ' v' + (i + 1),
      width,
      height,
      frameRate: i % 3 ? 30 : 29.97,
      duration: 6 + (i % 5) * 3.5,
      layers: 8 + i,
      folder: i % 2 ? 'Deliverables/Social/Instagram/Stories/Week ' + (1 + (i % 9)) : '',
    });
  }
  return comps;
}

export function manyFindings(comp: string): Finding[] {
  const out: Finding[] = [];
  for (let i = 1; i <= 30; i++) {
    out.push({
      severity: i % 4 === 0 ? 'error' : i % 5 === 0 ? 'info' : 'warning',
      message:
        i % 3 === 0
          ? 'This property has an expression that reads from another composition; it renders with the value it had when exported. (Transform/Position)'
          : 'Motion blur is not rendered.',
      comp,
      layer: i % 6 === 0 ? 'Very long layer name for the price tag with the legal super underneath it ' + i : 'Layer ' + i,
      layerIndex: i,
    });
  }
  return out;
}

export function manyRecent(now: number): { name: string; path: string; at: number }[] {
  const out = [];
  for (let i = 0; i < 25; i++) {
    out.push({
      name: i % 4 === 0 ? 'Summer Sale – Instagram Story – Variant ' + i + ' – Spanish voiceover with legal super' : 'Import ' + i,
      path:
        'C:/Users/dana.lopez-hernandez/OneDrive - Northwind Creative Studio/Clients/Summer campaign 2026/Blitframe imports/Summer Sale variant ' +
        i +
        (i % 3 ? '' : '.zip'),
      at: now - i * 3 * 3600000,
    });
  }
  return out;
}

export function manyProjects(): Project[] {
  const out: Project[] = [];
  for (let i = 0; i < 50; i++) {
    out.push({
      id: 'p-' + (i + 1),
      name: i % 5 === 0 ? 'Summer Sale – Instagram Story – Variant ' + i + ' – Spanish voiceover with legal super – approved' : 'Spring launch ' + i,
      createdAt: new Date(Date.now() - i * 86400000).toISOString(),
      headVersionId: i % 9 === 8 ? null : 'v-' + i,
      renderable: true,
      copiedFromVersionId: null,
    });
  }
  return out;
}

export function manyCheck(base: ProjectCheck & { ok: true }): ProjectCheck {
  const files = [];
  for (let i = 0; i < 40; i++) files.push({ id: 'f' + i, name: 'images/product_shot_' + i + '_final_retouched_v' + i + '.png', found: i % 2 === 0 });
  const fonts = [];
  for (let i = 0; i < 12; i++) fonts.push({ name: 'Recoleta-Black-Condensed-Italic-' + i });
  return {
    ...base,
    name: 'Summer Sale – Instagram Story – Variant 7 – Spanish voiceover with legal super – approved by client',
    folder: 'C:/Users/dana.lopez-hernandez/OneDrive - Northwind Creative Studio/Clients/Summer campaign 2026/Blitframe imports/Summer Sale variant 7',
    layers: { total: 412, byKind: { shape: 180, text: 96, image: 60, precomp: 44, null: 20, solid: 8, audio: 4 } },
    precomps: 44,
    files,
    missingFiles: files.filter((f) => !f.found),
    fonts,
  };
}
