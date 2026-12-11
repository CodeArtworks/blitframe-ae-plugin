import type { NodeApis, ZipModules } from '../node';

// A project package: data.json with the folders the exporter writes beside it (images/, fonts/), as a folder or a ZIP. ZIPs are
// written and read as streams, so a package of several gigabytes never sits in memory.

export interface PackageFile {
  full: string;
  rel: string;
  size: number;
}

export const PACKAGE_FOLDERS = ['images', 'fonts'];

// What Blitframe accepts in a project ZIP; a ZIP over these is refused before anything is unpacked.
export const ZIP_LIMITS = { maxFiles: 5000, maxBytes: 8 * 1024 * 1024 * 1024 };

function walk(node: Pick<NodeApis, 'fs' | 'path'>, folder: string, base: string, out: PackageFile[]): PackageFile[] {
  for (const entry of node.fs.readdirSync(folder, { withFileTypes: true })) {
    const full = node.path.join(folder, entry.name);
    const rel = base ? base + '/' + entry.name : entry.name;
    if (entry.isDirectory()) {
      walk(node, full, rel, out);
    } else if (entry.isFile()) {
      out.push({ full, rel, size: node.fs.statSync(full).size });
    }
  }
  return out;
}

// An export folder's package is data.json and the folders the exporter writes beside it; other files the folder happens to hold, and
// any ZIP already there, are left out.
export function packageFiles(node: Pick<NodeApis, 'fs' | 'path'>, jsonPath: string, folders: string[] = PACKAGE_FOLDERS): PackageFile[] {
  const folder = node.path.dirname(jsonPath);
  const files: PackageFile[] = [{ full: jsonPath, rel: 'data.json', size: node.fs.statSync(jsonPath).size }];
  for (const name of folders) {
    const sub = node.path.join(folder, name);
    if (node.fs.existsSync(sub) && node.fs.statSync(sub).isDirectory()) {
      walk(node, sub, name, files);
    }
  }
  return files;
}

export function totalSize(files: { size: number }[]): number {
  return files.reduce((sum, f) => sum + f.size, 0);
}

export function hasFontFiles(files: PackageFile[]): boolean {
  return files.some((f) => /^fonts\/.+\.(ttf|otf|ttc|woff2?)$/i.test(f.rel));
}

export async function createZip(
  node: Pick<NodeApis, 'fs'>,
  zip: Pick<ZipModules, 'yazl'>,
  files: PackageFile[],
  zipPath: string,
  extra: { rel: string; text: string }[] = [],
): Promise<{ path: string; size: number }> {
  const archive = new zip.yazl.ZipFile();
  for (const file of files) {
    archive.addFile(file.full, file.rel, { compress: true });
  }
  for (const file of extra) {
    archive.addBuffer(Buffer.from(file.text, 'utf8'), file.rel, { compress: true });
  }
  await new Promise<void>((resolve, reject) => {
    const out = node.fs.createWriteStream(zipPath);
    out.on('error', reject);
    out.on('close', () => resolve());
    archive.outputStream.on('error', reject);
    archive.outputStream.pipe(out);
    archive.end();
  });
  return { path: zipPath, size: node.fs.statSync(zipPath).size };
}

export class UnsafeZipError extends Error {}

// Entries are written only below the target folder: a name that climbs out of it (../, an absolute path, a drive) is refused, and so is a
// ZIP over Blitframe's own limits.
export async function unzip(
  node: Pick<NodeApis, 'fs' | 'path' | 'os'>,
  zip: Pick<ZipModules, 'yauzl'>,
  zipPath: string,
  target: string,
): Promise<string> {
  const { fs, path } = node;
  const root = path.resolve(target);
  fs.mkdirSync(root, { recursive: true });
  const archive = await new Promise<import('yauzl').ZipFile>((resolve, reject) =>
    zip.yauzl.open(zipPath, { lazyEntries: true, decodeStrings: true, validateEntrySizes: true }, (err, z) => (err || !z ? reject(err) : resolve(z))),
  );
  if (archive.entryCount > ZIP_LIMITS.maxFiles) {
    archive.close();
    throw new UnsafeZipError('The ZIP holds ' + archive.entryCount + ' files; Blitframe takes at most ' + ZIP_LIMITS.maxFiles + '.');
  }
  let unpacked = 0;
  await new Promise<void>((resolve, reject) => {
    const fail = (err: Error) => {
      archive.close();
      reject(err);
    };
    // yauzl checks entry names itself; its refusal reads the same as the panel's own.
    archive.on('error', (err: Error) =>
      fail(
        /invalid relative path|absolute path|invalid characters/i.test(err.message)
          ? new UnsafeZipError('The ZIP holds a file outside its own folders.')
          : err,
      ),
    );
    archive.on('end', () => resolve());
    archive.on('entry', (entry: import('yauzl').Entry) => {
      const name = entry.fileName.replace(/\\/g, '/');
      if (name.endsWith('/')) {
        archive.readEntry();
        return;
      }
      const out = path.resolve(root, name);
      if (!out.startsWith(root + path.sep) || /^[a-zA-Z]:/.test(name) || name.startsWith('/')) {
        fail(new UnsafeZipError('The ZIP holds a file outside its own folders: ' + entry.fileName));
        return;
      }
      unpacked += entry.uncompressedSize;
      if (unpacked > ZIP_LIMITS.maxBytes) {
        fail(new UnsafeZipError('The ZIP unpacks to more than 8 GB.'));
        return;
      }
      fs.mkdirSync(path.dirname(out), { recursive: true });
      archive.openReadStream(entry, (err, stream) => {
        if (err || !stream) {
          fail(err ?? new Error('Could not read ' + entry.fileName));
          return;
        }
        const write = fs.createWriteStream(out);
        write.on('error', fail);
        write.on('close', () => archive.readEntry());
        stream.on('error', fail);
        stream.pipe(write);
      });
    });
    archive.readEntry();
  });
  return findProjectRoot(node, root);
}

// A ZIP made by zipping a folder holds that folder; the project is wherever data.json is, at most one level down.
export function findProjectRoot(node: Pick<NodeApis, 'fs' | 'path'>, folder: string): string {
  const { fs, path } = node;
  if (fs.existsSync(path.join(folder, 'data.json'))) {
    return folder;
  }
  for (const sub of fs.readdirSync(folder, { withFileTypes: true })) {
    if (sub.isDirectory() && sub.name !== '__MACOSX' && fs.existsSync(path.join(folder, sub.name, 'data.json'))) {
      return path.join(folder, sub.name);
    }
  }
  return folder;
}
