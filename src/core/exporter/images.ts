import type { NodeApis } from '../node';

// The exporter asks about each image it writes. Images are never compressed, so the only work is embedding one in data.json when
// "Include in json" is on; a per-image compression setting from an annotation is ignored.

export interface ImageRequest {
  path: string;
  should_encode_images: boolean | string;
  assetType?: string;
}

export interface ImageAnswer {
  jpg: boolean;
  encoded: string | null;
}

const truthy = (v: boolean | string) => v !== false && v !== 'false';

function mimeType(path: string, assetType?: string): string {
  if (assetType === 'audio') return 'audio/mp3';
  return /\.jpe?g$/i.test(path) ? 'image/jpeg' : 'image/png';
}

export function processImage(fs: NodeApis['fs'], request: ImageRequest): ImageAnswer {
  if (!truthy(request.should_encode_images)) return { jpg: false, encoded: null };
  const path = String(request.path).replace(/\\/g, '/');
  const base64 = fs.readFileSync(path).toString('base64');
  return { jpg: false, encoded: 'data:' + mimeType(path, request.assetType) + ';base64,' + base64 };
}
