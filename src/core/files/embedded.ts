/* eslint-disable @typescript-eslint/no-explicit-any */
import type { NodeApis } from '../node';

// Images stored inside data.json are written to a folder first, and the asset points at that file by its full path: After Effects imports
// files, not data URIs. They go next to the composition's other files when it has a folder of its own, else to a temporary folder.
export function writeEmbeddedImages(node: Pick<NodeApis, 'fs' | 'path' | 'os'>, data: any, folder?: string): number {
  let target: string | null = null;
  let written = 0;
  for (const asset of data?.assets ?? []) {
    const match = typeof asset.p === 'string' && asset.p.match(/^data:([a-z]+)\/([a-z0-9.+-]+);base64,(.*)$/i);
    if (!match) continue;
    if (!target) {
      target = folder ? node.path.join(folder, 'embedded') : node.fs.mkdtempSync(node.path.join(node.os.tmpdir(), 'blitframe-embedded-'));
      node.fs.mkdirSync(target, { recursive: true });
    }
    const ext = match[2].toLowerCase() === 'jpeg' ? 'jpg' : match[2].toLowerCase().replace(/[^a-z0-9]/g, '');
    const file = node.path.join(target, String(asset.id).replace(/[^a-zA-Z0-9_-]/g, '_') + '.' + ext);
    node.fs.writeFileSync(file, Buffer.from(match[3], 'base64'));
    asset.u = '';
    asset.p = file.replace(/\\/g, '/');
    asset.e = 0;
    written += 1;
  }
  return written;
}
