import crypto from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { startRelay } from '../../src/core/agent/relay';
import type { NodeApis } from '../../src/core/node';

const node = { http, https, crypto } as unknown as NodeApis;
const servers: http.Server[] = [];
afterEach(() => servers.splice(0).forEach((s) => s.close()));

// Blitframe's side: accepts only the token the panel holds now, and echoes what it got.
async function blitframe(valid: () => string) {
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      if (req.headers.authorization !== 'Bearer ' + valid()) res.writeHead(401).end('unauthorized');
      else res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ path: req.url, body }));
    });
  });
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/mcp';
}

describe('MCP relay', () => {
  it('signs each request with the current token and renews an expired one', async () => {
    let current = 'old';
    const target = await blitframe(() => 'new');
    let renewed = 0;
    const relay = await startRelay(
      node,
      target,
      async () => current,
      async () => {
        renewed++;
        current = 'new';
        return true;
      },
    );
    try {
      const res = await fetch(relay.url, { method: 'POST', body: '{"jsonrpc":"2.0"}', headers: { 'content-type': 'application/json' } });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ path: '/mcp', body: '{"jsonrpc":"2.0"}' });
      expect(renewed).toBe(1);
    } finally {
      relay.close();
    }
  });

  it('answers nobody who does not know its secret address', async () => {
    const target = await blitframe(() => 't');
    const relay = await startRelay(
      node,
      target,
      async () => 't',
      async () => true,
    );
    try {
      const res = await fetch(new URL('/mcp', relay.url), { method: 'POST', body: '{}' });
      expect(res.status).toBe(404);
    } finally {
      relay.close();
    }
  });
});
