import * as fs from 'node:fs';
import * as path from 'node:path';
import yazl from 'yazl';
import { describe, expect, it } from 'vitest';
import { createZip, findProjectRoot, hasFontFiles, packageFiles, totalSize, unzip, UnsafeZipError } from '../../src/core/files/package';
import { readProject } from '../../src/core/project/reader';
import { writeEmbeddedImages } from '../../src/core/files/embedded';
import { importFolder } from '../../src/core/blitframe/fetch';
import { node, tempDir, zip } from './support';

function exportFolder(): string {
  const dir = tempDir();
  fs.writeFileSync(
    path.join(dir, 'data.json'),
    JSON.stringify({ nm: 'Sale', w: 1920, h: 1080, fr: 30, ip: 0, op: 450, layers: [{ ty: 4 }, { ty: 5 }], assets: [] }),
  );
  fs.mkdirSync(path.join(dir, 'images'));
  fs.writeFileSync(path.join(dir, 'images', 'img_0.png'), Buffer.alloc(1000, 7));
  fs.writeFileSync(path.join(dir, 'notes.txt'), 'not part of the package');
  return dir;
}

async function writeZip(target: string, entries: Record<string, string>): Promise<void> {
  const archive = new yazl.ZipFile();
  for (const [name, content] of Object.entries(entries)) archive.addBuffer(Buffer.from(content), name);
  archive.end();
  await new Promise<void>((resolve, reject) => {
    const out = fs.createWriteStream(target);
    out.on('close', () => resolve());
    out.on('error', reject);
    archive.outputStream.pipe(out);
  });
}

describe('project packages', () => {
  it('packs data.json and its folders, and nothing else', () => {
    const dir = exportFolder();
    const files = packageFiles(node, path.join(dir, 'data.json'));
    expect(files.map((f) => f.rel).sort()).toEqual(['data.json', 'images/img_0.png']);
    expect(totalSize(files)).toBe(fs.statSync(path.join(dir, 'data.json')).size + 1000);
    expect(hasFontFiles(files)).toBe(false);
  });

  it('round-trips through a ZIP', async () => {
    const dir = exportFolder();
    const zipPath = path.join(tempDir(), 'p.zip');
    const made = await createZip(node, zip, packageFiles(node, path.join(dir, 'data.json')), zipPath);
    expect(made.size).toBeGreaterThan(0);
    const target = path.join(tempDir(), 'out');
    const root = await unzip(node, zip, zipPath, target);
    expect(root).toBe(path.resolve(target));
    expect(fs.readFileSync(path.join(root, 'images', 'img_0.png'))).toEqual(Buffer.alloc(1000, 7));
    expect(fs.existsSync(path.join(root, 'notes.txt'))).toBe(false);
  });

  it('finds the project one folder down, as when a folder was zipped', async () => {
    const zipPath = path.join(tempDir(), 'p.zip');
    await writeZip(zipPath, { 'sale/data.json': '{"layers":[]}', '__MACOSX/sale/._data.json': 'x' });
    const root = await unzip(node, zip, zipPath, path.join(tempDir(), 'out'));
    expect(path.basename(root)).toBe('sale');
    expect(findProjectRoot(node, root)).toBe(root);
  });

  it('refuses a ZIP entry that climbs out of its folder', async () => {
    const zipPath = path.join(tempDir(), 'evil.zip');
    // yazl refuses such names itself, so the entry name is patched into the archive after it is written.
    await writeZip(zipPath, { 'aa/evil.txt': 'x' });
    const bytes = fs.readFileSync(zipPath);
    const patched = Buffer.from(bytes.toString('latin1').split('aa/evil.txt').join('../evil.txt'), 'latin1');
    fs.writeFileSync(zipPath, patched);
    const target = path.join(tempDir(), 'out');
    await expect(unzip(node, zip, zipPath, target)).rejects.toBeInstanceOf(UnsafeZipError);
    expect(fs.existsSync(path.join(path.dirname(target), 'evil.txt'))).toBe(false);
  });
});

describe('reading a project', () => {
  it('says what the project holds and what is missing', () => {
    const dir = tempDir();
    fs.mkdirSync(path.join(dir, 'images'));
    fs.writeFileSync(path.join(dir, 'images', 'a.png'), 'x');
    fs.mkdirSync(path.join(dir, 'fonts'));
    fs.writeFileSync(path.join(dir, 'fonts', 'Inter-Bold.ttf'), 'x');
    fs.writeFileSync(
      path.join(dir, 'data.json'),
      '﻿' +
        JSON.stringify({
          nm: 'Sale',
          w: 1080,
          h: 1920,
          fr: 25,
          ip: 0,
          op: 100,
          layers: [{ ty: 0 }, { ty: 2 }],
          assets: [
            { id: 'comp_0', layers: [{ ty: 4 }] },
            { id: 'a', u: 'images/', p: 'a.png' },
            { id: 'b', u: 'images/', p: 'b.png' },
          ],
          fonts: { list: [{ fName: 'Inter-Bold', fFamily: 'Inter', fStyle: 'Bold' }] },
        }),
    );
    const check = readProject(node, dir);
    if (!check.ok) throw new Error(check.error);
    expect(check.name).toBe('Sale');
    expect(check.duration).toBe(4);
    expect(check.layers).toEqual({ total: 3, byKind: { precomp: 1, image: 1, shape: 1 } });
    expect(check.missingFiles.map((f) => f.id)).toEqual(['b']);
    expect(check.fonts).toEqual([{ name: 'Inter-Bold', family: 'Inter', style: 'Bold' }]);
    expect(check.fontsFolder).toBe(path.join(dir, 'fonts'));
  });

  it('explains what is wrong with a folder that is not a project', () => {
    const dir = tempDir();
    expect(readProject(node, dir)).toMatchObject({ ok: false, error: 'There is no data.json in this folder.' });
    fs.writeFileSync(path.join(dir, 'data.json'), '{nope');
    expect(readProject(node, dir)).toMatchObject({ ok: false });
    fs.writeFileSync(path.join(dir, 'data.json'), '{"assets":[]}');
    expect(readProject(node, dir)).toMatchObject({ ok: false, error: 'data.json is not a composition: it has no layers.' });
  });

  it('writes embedded images to files the importer can use', () => {
    const data = { assets: [{ id: 'img 1', p: 'data:image/jpeg;base64,' + Buffer.from('jpeg').toString('base64'), u: '', e: 1 }] };
    const folder = tempDir();
    expect(writeEmbeddedImages(node, data, folder)).toBe(1);
    const asset = data.assets[0];
    expect(asset.e).toBe(0);
    expect(asset.p.endsWith('/embedded/img_1.jpg')).toBe(true);
    expect(fs.readFileSync(asset.p, 'utf8')).toBe('jpeg');
  });

  it('picks an import folder that is new and outside temp', () => {
    const base = tempDir();
    const first = importFolder(node, base, 'Sale: v2');
    expect(first).toBe(path.join(base, 'Blitframe imports', 'Sale_ v2'));
    fs.mkdirSync(first, { recursive: true });
    expect(importFolder(node, base, 'Sale: v2')).toBe(path.join(base, 'Blitframe imports', 'Sale_ v2 2'));
  });
});
