import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { detectAgents } from '../../src/core/agent/detect';
import type { NodeApis } from '../../src/core/node';

// A Windows computer with only the Claude desktop app: no `claude` on the PATH, its own copy under %APPDATA%.
function desktopOnly(signedIn: boolean) {
  const bundled = path.win32.join('C:/Users/p/AppData/Roaming', 'Claude/claude-code/2.1.341/e781a361fa48/claude.exe');
  const folders: Record<string, string[]> = {
    [path.win32.join('C:/Users/p/AppData/Roaming', 'Claude/claude-code')]: ['2.1.341'],
    [path.win32.join('C:/Users/p/AppData/Roaming', 'Claude/claude-code/2.1.341')]: ['e781a361fa48'],
  };
  const node = {
    os: { platform: () => 'win32', homedir: () => 'C:/Users/p' },
    path: path.win32,
    fs: {
      existsSync: (f: string) => f === bundled,
      readdirSync: (d: string) => {
        if (!folders[d]) throw new Error('ENOENT');
        return folders[d];
      },
    },
    childProcess: {
      execFile: (file: string, args: string[], _o: unknown, cb: (e: Error | null, out: string) => void) => {
        if (file === bundled && args[0] === '--version') return cb(null, '2.1.341 (Claude Code)');
        if (file === bundled && args.join(' ') === 'auth status') return cb(signedIn ? null : new Error('exit 1'), '{}');
        cb(new Error('not found'), '');
      },
    },
  } as unknown as NodeApis;
  return { node, bundled };
}

describe('agent detection', () => {
  it("finds the Claude desktop app's own copy when no command line is installed", async () => {
    process.env.APPDATA = 'C:/Users/p/AppData/Roaming';
    const { node, bundled } = desktopOnly(true);
    const claude = (await detectAgents(node)).find((a) => a.id === 'claude')!;
    expect(claude).toMatchObject({ found: true, signedIn: true, command: bundled });
    const signedOut = (await detectAgents(desktopOnly(false).node)).find((a) => a.id === 'claude')!;
    expect(signedOut).toMatchObject({ found: true, signedIn: false, command: bundled, login: ['auth', 'login'] });
  });
});
