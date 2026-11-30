import type { Readable } from 'stream';
import type { NodeApis } from '../node';

// HTTPS from the panel's Node: After Effects 2024 runs Node 15, which has no fetch, and the panel's own page may not call Blitframe from
// the browser side (its origin is a file). Certificates are always checked; nothing here turns that off.

export interface HttpRequest {
  method: string;
  url: string;
  headers?: Record<string, string>;
  body?: string | Buffer;
  // A stream body needs its exact length: storage refuses a chunked upload.
  stream?: () => Readable;
  length?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface HttpResponse {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: Buffer;
}

export class HttpCancelled extends Error {
  constructor() {
    super('Cancelled.');
    this.name = 'HttpCancelled';
  }
}

export class NetworkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NetworkError';
  }
}

export type HttpClient = (request: HttpRequest) => Promise<HttpResponse>;

export function header(response: HttpResponse, name: string): string | undefined {
  const value = response.headers[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
}

export function createHttp(node: Pick<NodeApis, 'http' | 'https'>, userAgent: string): HttpClient {
  return (request) =>
    new Promise<HttpResponse>((resolve, reject) => {
      if (request.signal?.aborted) {
        reject(new HttpCancelled());
        return;
      }
      const url = new URL(request.url);
      const transport = url.protocol === 'https:' ? node.https : url.protocol === 'http:' && isLocal(url) ? node.http : null;
      if (!transport) {
        reject(new NetworkError('Refusing to send to ' + url.origin + ': only HTTPS, or HTTP on this computer.'));
        return;
      }
      const headers: Record<string, string> = { 'User-Agent': userAgent, ...(request.headers ?? {}) };
      if (request.body !== undefined) headers['Content-Length'] = String(Buffer.byteLength(request.body));
      if (request.stream && request.length !== undefined) headers['Content-Length'] = String(request.length);
      // A string, not the URL: the panel's URL is the browser's, and Node 17 takes that for the options and the options for the callback.
      const req = transport.request(url.href, { method: request.method, headers, ...ipv4ForLocalhost(url) }, (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('error', (err) => reject(new NetworkError(err.message)));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }));
      });
      const onAbort = () => req.destroy(new HttpCancelled());
      request.signal?.addEventListener('abort', onAbort, { once: true });
      req.setTimeout(request.timeoutMs ?? 120_000, () => req.destroy(new NetworkError('The server did not answer in time.')));
      req.on('error', (err) => {
        request.signal?.removeEventListener('abort', onAbort);
        reject(err instanceof HttpCancelled || err instanceof NetworkError ? err : new NetworkError(err.message));
      });
      req.on('close', () => request.signal?.removeEventListener('abort', onAbort));
      if (request.stream) {
        const body = request.stream();
        body.on('error', (err) => req.destroy(new NetworkError(err.message)));
        // A server can answer before reading the whole body; the file stays open, and so undeletable on Windows, until this.
        req.on('close', () => body.destroy());
        body.pipe(req);
      } else {
        req.end(request.body);
      }
    });
}

// Plain HTTP only to this computer: the local development stack and the sign-in's own loopback address.
export function isLocal(url: URL): boolean {
  return url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]';
}

// Node 17 (After Effects' CEP) tries ::1 first for localhost, and the local stack's storage listens on IPv4 only.
function ipv4ForLocalhost(url: URL): { family?: 4 } {
  return url.hostname === 'localhost' ? { family: 4 } : {};
}

export interface DownloadProgress {
  received: number;
  total: number | null;
}

// Streams a GET to a file, following redirects to HTTPS addresses only, and reports progress.
export function download(
  node: Pick<NodeApis, 'http' | 'https' | 'fs'>,
  url: string,
  target: string,
  options: { signal?: AbortSignal; onProgress?: (p: DownloadProgress) => void; redirects?: number } = {},
): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(new HttpCancelled());
      return;
    }
    const parsed = new URL(url);
    const transport = parsed.protocol === 'https:' ? node.https : parsed.protocol === 'http:' && isLocal(parsed) ? node.http : null;
    if (!transport) {
      reject(new NetworkError('Refusing to download from ' + parsed.origin + '.'));
      return;
    }
    const req = transport.get(parsed.href, ipv4ForLocalhost(parsed), (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.resume();
        if ((options.redirects ?? 0) >= 5) {
          reject(new NetworkError('Too many redirects.'));
          return;
        }
        download(node, new URL(res.headers.location, parsed).toString(), target, { ...options, redirects: (options.redirects ?? 0) + 1 }).then(
          resolve,
          reject,
        );
        return;
      }
      if (status !== 200) {
        res.resume();
        reject(new NetworkError('The download failed with status ' + status + '.'));
        return;
      }
      const total = Number(res.headers['content-length']) || null;
      let received = 0;
      const out = node.fs.createWriteStream(target);
      res.on('data', (chunk: Buffer) => {
        received += chunk.length;
        options.onProgress?.({ received, total });
      });
      res.on('error', (err) => reject(new NetworkError(err.message)));
      out.on('error', (err) => reject(err));
      out.on('close', () => {
        if (total !== null && received !== total) {
          reject(new NetworkError('The download was cut off.'));
        } else {
          resolve(received);
        }
      });
      res.pipe(out);
    });
    const onAbort = () => req.destroy(new HttpCancelled());
    options.signal?.addEventListener('abort', onAbort, { once: true });
    req.setTimeout(120_000, () => req.destroy(new NetworkError('The download stalled.')));
    req.on('error', (err) => reject(err instanceof HttpCancelled || err instanceof NetworkError ? err : new NetworkError(err.message)));
  });
}
