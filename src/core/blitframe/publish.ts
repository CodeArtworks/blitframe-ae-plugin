import type { NodeApis, ZipModules } from '../node';
import { createZip, hasFontFiles, packageFiles } from '../files/package';
import { HttpCancelled, type HttpClient } from '../net/http';
import { ApiError, type BlitframeApi } from './api';
import { uploadFile } from './transfer';
import type { CompositionCheck, Project, Version, ZipImport } from './types';

// An exported composition into Blitframe: its package zipped, uploaded, then imported as a new project or as a new version of one.

export type PublishTarget =
  { kind: 'new'; name: string } | { kind: 'existing'; projectId: string; variation: string; expectedHeadVersionId: string | null };

export type PublishStep = 'zipping' | 'uploading' | 'importing';

export interface PublishProgress {
  step: PublishStep;
  fraction: number | null;
}

export interface Published {
  projectId: string;
  version: Version;
}

export class FontLicenseRequired extends Error {
  constructor() {
    super('This package has font files. Confirm you may upload them before sending it to Blitframe.');
    this.name = 'FontLicenseRequired';
  }
}

// Blitframe's checks on data.json and the names of the files beside it, before anything is packed or uploaded.
export async function checkComposition(
  deps: { node: Pick<NodeApis, 'fs' | 'path'>; api: BlitframeApi },
  jsonPath: string,
  signal?: AbortSignal,
): Promise<CompositionCheck> {
  const paths = packageFiles(deps.node, jsonPath)
    .slice(1)
    .map((f) => f.rel);
  return deps.api.checkComposition(await deps.node.fs.promises.readFile(jsonPath, 'utf8'), paths, signal);
}

export async function publish(
  deps: { node: Pick<NodeApis, 'fs' | 'path' | 'os' | 'crypto'>; zip: Pick<ZipModules, 'yazl'>; http: HttpClient; api: BlitframeApi },
  jsonPath: string,
  target: PublishTarget,
  options: { fontLicenseAccepted: boolean; signal?: AbortSignal; onProgress?: (p: PublishProgress) => void },
): Promise<Published> {
  const { node, api } = deps;
  const files = packageFiles(node, jsonPath);
  if (hasFontFiles(files) && !options.fontLicenseAccepted) throw new FontLicenseRequired();

  options.onProgress?.({ step: 'zipping', fraction: null });
  const folder = node.fs.mkdtempSync(node.path.join(node.os.tmpdir(), 'blitframe-upload-'));
  const zipPath = node.path.join(folder, 'project.zip');
  try {
    await createZip(node, deps.zip, files, zipPath, [{ rel: 'version.blitframe', text: JSON.stringify({ message: 'Uploaded from After Effects' }) }]);
    if (options.signal?.aborted) throw new HttpCancelled();

    const zipSize = node.fs.statSync(zipPath).size;
    options.onProgress?.({ step: 'uploading', fraction: 0 });
    const upload = await uploadFile({ node, http: deps.http, api }, zipPath, 'project.zip', {
      signal: options.signal,
      onProgress: (p) => options.onProgress?.({ step: 'uploading', fraction: p.sent / Math.max(1, zipSize) }),
    });
    if (upload.status === 'failed') throw new ApiError(422, upload.error?.code ?? 'upload_failed', upload.error?.message ?? 'The upload failed.');

    options.onProgress?.({ step: 'importing', fraction: null });
    // One key per publish: a retry after a dropped connection gets the same project or version instead of a second one.
    const key = node.crypto.randomBytes(16).toString('hex');
    if (target.kind === 'new') {
      const created = await api.createProject(target.name, upload.id, options.fontLicenseAccepted, key, options.signal);
      if (created.project) {
        if (!created.project.headVersionId) throw new ApiError(500, 'no_version', 'Blitframe made the project without a version.');
        return { projectId: created.project.id, version: await api.getVersion(created.project.headVersionId, options.signal) };
      }
      return waitForImport(api, created.import!, options.signal);
    }
    const imported = await api.importPackage(
      target.projectId,
      {
        zipUploadId: upload.id,
        expectedHeadVersionId: target.expectedHeadVersionId,
        fontLicenseAccepted: options.fontLicenseAccepted,
        variation: target.variation,
      },
      key,
      options.signal,
    );
    if (imported.version) return { projectId: target.projectId, version: imported.version };
    return waitForImport(api, imported.import!, options.signal);
  } finally {
    // A temp folder left behind is harmless; failing to remove it must not hide how the publish went.
    try {
      node.fs.rmSync(folder, { recursive: true, force: true });
    } catch {
      /* left for the system's temp cleanup */
    }
  }
}

async function waitForImport(api: BlitframeApi, started: ZipImport, signal?: AbortSignal): Promise<Published> {
  let current = started;
  while (current.status === 'queued' || current.status === 'importing') {
    current = await api.getImport(current.projectId, current.id, 50, signal);
  }
  if (current.status === 'failed' || !current.versionId) {
    throw new ApiError(422, current.error?.code ?? 'import_failed', current.error?.message ?? 'Blitframe could not import the package.');
  }
  return { projectId: current.projectId, version: await api.getVersion(current.versionId, signal) };
}

export type { Project };
