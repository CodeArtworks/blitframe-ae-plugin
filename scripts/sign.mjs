import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

// Signs the release build in dist/cep into dist/zxp/<name>-<version>.zxp with the company certificate, always with a timestamp, then
// verifies it. The certificate and its password come only from the environment; nothing here writes either anywhere.

const require = createRequire(import.meta.url);
const ID = 'com.blitframe.exporter';
const TSA = ['http://timestamp.digicert.com', 'http://timestamp.sectigo.com', 'http://timestamp.globalsign.com/tsa/r6advanced1'];

function fail(message) {
  console.error('sign: ' + message);
  process.exit(1);
}

const cert = process.env.BLITFRAME_SIGN_CERT;
const password = process.env.BLITFRAME_SIGN_PASSWORD;
if (!cert || !password) fail('set BLITFRAME_SIGN_CERT to the .p12 file and BLITFRAME_SIGN_PASSWORD to its password.');
if (!fs.existsSync(cert)) fail('no certificate at ' + cert);

const input = path.resolve('dist/cep');
const manifest = path.join(input, 'CSXS', 'manifest.xml');
if (!fs.existsSync(manifest) || !fs.readFileSync(manifest, 'utf8').includes('ExtensionBundleId="' + ID + '"')) {
  fail('dist/cep is not a release build; run npm run zxp.');
}
const bundleName = /ExtensionBundleName="([^"]*)"/.exec(fs.readFileSync(manifest, 'utf8'))?.[1] ?? '';
if (!bundleName || /[\\/:*?"<>|]/.test(bundleName))
  fail('the bundle name "' + bundleName + '" cannot be a folder name, and installers name the folder after it.');

if (!fs.existsSync('THIRD-PARTY-NOTICES.txt')) fail('THIRD-PARTY-NOTICES.txt is missing; run npm run notices.');
fs.copyFileSync('THIRD-PARTY-NOTICES.txt', path.join(input, 'THIRD-PARTY-NOTICES.txt'));

// The .debug file opens a remote-debugging port; a released panel has Node access, so it never ships one.
fs.rmSync(path.join(input, '.debug'), { force: true });

// The build links dist/cep into the user's extensions folder under the release id; left there it would shadow the installed package.
const appData = process.env.APPDATA ?? path.join(os.homedir(), os.platform() === 'darwin' ? 'Library/Application Support' : 'AppData/Roaming');
const link = path.join(appData, 'Adobe', 'CEP', 'extensions', ID);
try {
  if (fs.lstatSync(link).isSymbolicLink() && path.resolve(fs.realpathSync(link)) === fs.realpathSync(input)) fs.unlinkSync(link);
} catch {
  // no link
}

const version = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;
const out = path.resolve('dist/zxp', `Blitframe-AE-${version}.zxp`);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.rmSync(out, { force: true });

const signer =
  process.env.ZXPSIGNCMD ??
  path.join(path.dirname(require.resolve('vite-cep-plugin/package.json')), 'lib', 'bin', os.platform() === 'win32' ? 'ZXPSignCmd.exe' : 'ZXPSignCmd');

let signed = false;
for (const tsa of TSA) {
  try {
    execFileSync(signer, ['-sign', input, out, cert, password, '-tsa', tsa], { stdio: ['ignore', 'pipe', 'pipe'] });
    signed = true;
    break;
  } catch {
    console.warn('sign: timestamp server ' + tsa + ' failed, trying the next');
    fs.rmSync(out, { force: true });
  }
}
// A package without a timestamp stops installing when the certificate expires, so none is written.
if (!signed) fail('signing failed with every timestamp server.');

execFileSync(signer, ['-verify', out, '-certInfo'], { stdio: 'inherit' });

const sha256 = createHash('sha256').update(fs.readFileSync(out)).digest('hex');
fs.writeFileSync(out + '.sha256', sha256 + '  ' + path.basename(out) + '\n');
console.log(`sign: ${path.relative(process.cwd(), out)} (${(fs.statSync(out).size / 1048576).toFixed(1)} MB) sha256 ${sha256}`);
