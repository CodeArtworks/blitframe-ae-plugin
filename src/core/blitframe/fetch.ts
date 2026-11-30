import type { NodeApis, ZipModules } from '../node';
import { unzip } from '../files/package';
import { download, type DownloadProgress } from '../net/http';
import { ApiError, type BlitframeApi } from './api';

// A Blitframe version down to a folder the importer can read: Blitframe zips the version, the panel downloads it to a temporary file and
// unpacks it into target, which must outlive the session: After Effects keeps reading footage from where it was imported.

export type FetchStep = 'preparing' | 'downloading' | 'unpacking';

export interface FetchProgress {
  step: FetchStep;
  fraction: number | null;
}

export async function fetchVersion(
  deps: { node: Pick<NodeApis, 'fs' | 'path' | 'os' | 'http' | 'https'>; zip: Pick<ZipModules, 'yauzl'>; api: BlitframeApi },
  versionId: string,
  target: string,
  options: { signal?: AbortSignal; onProgress?: (p: FetchProgress) => void } = {},
): Promise<string> {
  const { node, api } = deps;
  options.onProgress?.({ step: 'preparing', fraction: null });
  let exported = await api.exportVersion(versionId, options.signal);
  while (exported.status === 'queued' || exported.status === 'building') {
    exported = await api.getExport(versionId, exported.id, 50, options.signal);
  }
  if (exported.status !== 'ready' || !exported.url) {
    throw new ApiError(422, exported.error?.code ?? 'export_failed', exported.error?.message ?? 'Blitframe could not package this version.');
  }

  const temp = node.fs.mkdtempSync(node.path.join(node.os.tmpdir(), 'blitframe-download-'));
  const zipPath = node.path.join(temp, 'project.zip');
  try {
    options.onProgress?.({ step: 'downloading', fraction: 0 });
    await download(node, exported.url, zipPath, {
      signal: options.signal,
      onProgress: (p: DownloadProgress) =>
        options.onProgress?.({
          step: 'downloading',
          fraction: p.total ? p.received / p.total : exported.sizeBytes ? p.received / exported.sizeBytes : null,
        }),
    });
    options.onProgress?.({ step: 'unpacking', fraction: null });
    return await unzip(node, deps.zip, zipPath, target);
  } finally {
    node.fs.rmSync(temp, { recursive: true, force: true });
  }
}

// Where an import's files go: a folder named after the project beside the After Effects project when it is saved, else in Documents;
// never a temporary folder, since the imported footage keeps pointing at these files.
export function importFolder(node: Pick<NodeApis, 'fs' | 'path' | 'os'>, projectFolder: string | null, name: string): string {
  const base = projectFolder
    ? node.path.join(projectFolder, 'Blitframe imports')
    : node.path.join(node.os.homedir(), 'Documents', 'Blitframe imports');
  const clean =
    String(name)
      .replace(/[\\/:*?"<>|]+/g, '_')
      .trim()
      .slice(0, 80) || 'project';
  let candidate = node.path.join(base, clean);
  for (let n = 2; node.fs.existsSync(candidate); n++) candidate = node.path.join(base, clean + ' ' + n);
  return candidate;
}
