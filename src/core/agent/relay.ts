import type { IncomingMessage, ServerResponse } from 'http';
import type { NodeApis } from '../node';

export interface Relay {
  url: string;
  close(): void;
}

const DROPPED = new Set(['host', 'authorization', 'content-length', 'connection']);

// The agent reaches Blitframe's MCP server through this, on this computer only. Each request carries the panel's current sign-in, renewed
// when Blitframe turns it down, so a turn may run longer than one access token lives and the agent never holds the token. The address
// has a random secret in its path so no other program on the computer can use the panel's sign-in through it.
export function startRelay(
  node: Pick<NodeApis, 'http' | 'https' | 'crypto'>,
  target: string,
  token: () => Promise<string>,
  rejected: () => Promise<boolean>,
): Promise<Relay> {
  const secret = '/' + node.crypto.randomBytes(24).toString('hex');
  const to = new URL(target);
  const client = to.protocol === 'https:' ? node.https : node.http;
  const outgoing = new Set<import('http').ClientRequest>();
  let closed = false;

  const forward = (req: IncomingMessage, body: Buffer, bearer: string) =>
    new Promise<IncomingMessage>((resolve, reject) => {
      if (closed) return reject(new Error('The turn ended.'));
      const headers: Record<string, string | string[]> = { authorization: 'Bearer ' + bearer, 'content-length': String(body.length) };
      for (const [k, v] of Object.entries(req.headers)) if (v !== undefined && !DROPPED.has(k)) headers[k] = v;
      const out = client.request(to.href + (req.url ?? '').slice(secret.length), { method: req.method, headers, timeout: 600_000 }, resolve);
      outgoing.add(out);
      out.on('close', () => outgoing.delete(out));
      out.on('timeout', () => out.destroy(new Error('Blitframe did not answer.')));
      out.on('error', reject);
      out.end(body);
    });

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    if (!req.url || (req.url !== secret && !req.url.startsWith(secret + '?'))) {
      res.writeHead(404).end();
      return;
    }
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = Buffer.concat(chunks);
    let answer = await forward(req, body, await token());
    if (answer.statusCode === 401 && (await rejected())) {
      answer.resume();
      answer = await forward(req, body, await token());
    }
    res.writeHead(answer.statusCode ?? 502, answer.headers);
    answer.pipe(res);
    res.on('close', () => answer.destroy());
    // pipe leaves the agent waiting when Blitframe's answer breaks off part way.
    answer.on('close', () => !answer.complete && res.destroy());
  };

  const server = node.http.createServer((req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(502);
      res.end();
    });
  });
  const sockets = new Set<import('net').Socket>();
  server.on('connection', (s) => {
    sockets.add(s);
    s.on('close', () => sockets.delete(s));
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      resolve({
        url: 'http://127.0.0.1:' + port + secret,
        close: () => {
          closed = true;
          server.close();
          for (const s of sockets) s.destroy();
          for (const r of outgoing) r.destroy();
        },
      });
    });
  });
}
