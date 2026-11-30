import type * as Fs from 'fs';
import type * as Path from 'path';
import type * as Os from 'os';
import type * as Crypto from 'crypto';
import type * as Http from 'http';
import type * as Https from 'https';
import type * as ChildProcess from 'child_process';
import type * as Yazl from 'yazl';
import type * as Yauzl from 'yauzl';

// Node's built-in modules, handed to core code instead of imported: in After Effects they come from the panel's own Node (CEP), in tests
// from the test runner's, and the browser mock has none.
export interface NodeApis {
  fs: typeof Fs;
  path: typeof Path;
  os: typeof Os;
  crypto: typeof Crypto;
  http: typeof Http;
  https: typeof Https;
  childProcess: typeof ChildProcess;
}

// Packages loaded at run time from the extension's node_modules (cep.config.ts installModules).
export interface ZipModules {
  yazl: typeof Yazl;
  yauzl: typeof Yauzl;
}
