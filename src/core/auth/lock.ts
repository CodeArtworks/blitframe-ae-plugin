import type { NodeApis } from '../node';

// One refresh at a time across every After Effects open on this computer: the server rotates the refresh token on every use and treats
// a second use of an old one as theft, ending the connection for all of them. A lock older than staleMs belongs to a process that died.

export async function withFileLock<T>(
  node: Pick<NodeApis, 'fs' | 'path'>,
  lockPath: string,
  work: () => Promise<T>,
  options: { waitMs?: number; staleMs?: number; sleep?: (ms: number) => Promise<void> } = {},
): Promise<T> {
  const waitMs = options.waitMs ?? 20_000;
  const staleMs = options.staleMs ?? 30_000;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const started = Date.now();
  node.fs.mkdirSync(node.path.dirname(lockPath), { recursive: true });
  for (;;) {
    try {
      const fd = node.fs.openSync(lockPath, 'wx');
      node.fs.writeSync(fd, String(process.pid));
      node.fs.closeSync(fd);
      break;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
      try {
        if (Date.now() - node.fs.statSync(lockPath).mtimeMs > staleMs) {
          node.fs.rmSync(lockPath, { force: true });
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() - started > waitMs) throw new Error('Another After Effects is still refreshing the Blitframe connection.');
      await sleep(50);
    }
  }
  try {
    return await work();
  } finally {
    node.fs.rmSync(lockPath, { force: true });
  }
}
