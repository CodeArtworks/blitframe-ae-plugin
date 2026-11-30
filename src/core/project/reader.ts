/* eslint-disable @typescript-eslint/no-explicit-any */
import type { NodeApis } from '../node';

// Reads a Blitframe project folder before anything is built in After Effects, so the panel can say what it holds and what is missing.

const LAYER_KINDS: Record<number, string> = {
  0: 'precomp',
  1: 'solid',
  2: 'image',
  3: 'null',
  4: 'shape',
  5: 'text',
  6: 'audio',
  9: 'video',
  13: 'camera',
  16: '3D model',
};

export interface ProjectFile {
  id: string;
  name: string;
  found: boolean;
  embedded?: boolean;
  path?: string | null;
}

export interface ProjectFont {
  name: string;
  family?: string;
  style?: string;
}

export interface LayerCounts {
  total: number;
  byKind: Record<string, number>;
}

export interface ProjectCheck {
  ok: true;
  folder: string;
  jsonPath: string;
  // data.json as parsed; its shape is the composition format's, read field by field.
  data: any;
  name: string;
  width: number;
  height: number;
  frameRate: number;
  duration: number;
  layers: LayerCounts;
  precomps: number;
  files: ProjectFile[];
  missingFiles: ProjectFile[];
  fonts: ProjectFont[];
  fontsFolder: string | null;
  hasFontFiles: boolean;
}

export interface ProjectCheckFailure {
  ok: false;
  folder: string;
  error: string;
}

function countLayers(layers: any[] | undefined, counts: LayerCounts): void {
  for (const layer of layers ?? []) {
    counts.total += 1;
    const kind = LAYER_KINDS[layer.ty] ?? 'other';
    counts.byKind[kind] = (counts.byKind[kind] ?? 0) + 1;
  }
}

function assetFile(node: Pick<NodeApis, 'fs' | 'path'>, folder: string, asset: any): string | null {
  const { fs, path } = node;
  if (path.isAbsolute(asset.p) && fs.existsSync(asset.p)) return asset.p;
  const candidates = [
    path.join(folder, 'images', String(asset.u ?? '').replace(/^images\/?/, ''), asset.p),
    path.join(folder, asset.u ?? '', asset.p),
    path.join(folder, 'images', asset.p),
    path.join(folder, 'assets', asset.p),
  ];
  return candidates.find((c) => fs.existsSync(c)) ?? null;
}

export function readProject(node: Pick<NodeApis, 'fs' | 'path'>, folder: string): ProjectCheck | ProjectCheckFailure {
  const { fs, path } = node;
  const jsonPath = path.join(folder, 'data.json');
  if (!fs.existsSync(jsonPath)) {
    return { ok: false, folder, error: 'There is no data.json in this folder.' };
  }
  let data: any;
  try {
    data = JSON.parse(fs.readFileSync(jsonPath, 'utf8').replace(/^\uFEFF/, ''));
  } catch (err) {
    return { ok: false, folder, error: 'data.json is not valid JSON: ' + (err as Error).message };
  }
  if (!data || typeof data !== 'object' || !Array.isArray(data.layers)) {
    return { ok: false, folder, error: 'data.json is not a composition: it has no layers.' };
  }

  const counts: LayerCounts = { total: 0, byKind: {} };
  countLayers(data.layers, counts);
  const files: ProjectFile[] = [];
  let precomps = 0;
  for (const asset of data.assets ?? []) {
    if (asset.layers) {
      precomps += 1;
      countLayers(asset.layers, counts);
    } else if (asset.p) {
      if (asset.e === 1 || String(asset.p).startsWith('data:')) {
        files.push({ id: asset.id, name: asset.id, embedded: true, found: true });
      } else {
        const found = assetFile(node, folder, asset);
        files.push({ id: asset.id, name: (asset.u ?? '') + asset.p, found: !!found, path: found });
      }
    }
  }
  const fonts: ProjectFont[] = (data.fonts?.list ?? []).map((f: any) => ({ name: f.fName, family: f.fFamily, style: f.fStyle }));
  const fontsFolder = path.join(folder, 'fonts');
  const fontFiles = fs.existsSync(fontsFolder) ? fs.readdirSync(fontsFolder).filter((n) => /\.(ttf|otf|ttc|woff2?)$/i.test(n)) : [];
  const fr = Number(data.fr) || 30;
  return {
    ok: true,
    folder,
    jsonPath,
    data,
    name: data.nm || path.basename(folder),
    width: data.w,
    height: data.h,
    frameRate: fr,
    duration: (Number(data.op) - Number(data.ip || 0)) / fr,
    layers: counts,
    precomps,
    files,
    missingFiles: files.filter((f) => !f.found),
    fonts,
    fontsFolder: fontFiles.length ? fontsFolder : null,
    hasFontFiles: fontFiles.length > 0,
  };
}
