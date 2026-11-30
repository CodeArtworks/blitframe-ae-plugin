/* eslint-disable @typescript-eslint/no-explicit-any */
import CSInterface, { SystemPath } from './cep/csinterface';
import type { CompositionList, ExportCheck, ImportPayload, ImportResult, InstalledFonts, SelectedProperty } from '../shared/bridge';
import { extensionId } from '../shared/ids';
import { LOCAL, PRODUCTION, projectUrl, type ServiceConfig } from '../core/auth/config';
import { chooseSecretStore } from '../core/auth/secretStore';
import { Connection } from '../core/auth/session';
import { BlitframeApi } from '../core/blitframe/api';
import { fetchVersion, importFolder } from '../core/blitframe/fetch';
import { publish } from '../core/blitframe/publish';
import { processImage } from '../core/exporter/images';
import { ExporterSession, type ExporterHost } from '../core/exporter/session';
import { restoreAll } from '../core/expressions/native';
import { createZip, packageFiles, unzip } from '../core/files/package';
import { History } from '../core/history';
import { createHttp } from '../core/net/http';
import { checkForUpdate } from '../core/update';
import type { NodeApis, ZipModules } from '../core/node';
import { readProject } from '../core/project/reader';
import { localStore } from '../core/store';
import { writeEmbeddedImages } from '../core/files/embedded';
import type { HostApi, Services } from '../panel/services';
import { copyText } from './clipboard';

const SITE_URL = 'https://codeartworks.com';
const HELP_URL = 'https://codeartworks.com/docs/blitframe/after-effects';

// U+2028 and U+2029 are valid in JSON strings but end a string literal in ExtendScript's ES3 parser.
function scriptLiteral(value: unknown): string {
  return JSON.stringify(value === undefined ? null : value)
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function createHostCaller(cs: CSInterface) {
  return function call<T>(name: string, ...args: unknown[]): Promise<T> {
    const script =
      'try{var __bf=$[' +
      scriptLiteral(extensionId) +
      '].' +
      name +
      '(' +
      args.map(scriptLiteral).join(',') +
      ');JSON.stringify(__bf===undefined?null:__bf)}catch(e){JSON.stringify({__error:String(e)+(e.line?" (line "+e.line+")":"")})}';
    return new Promise((resolve, reject) => {
      cs.evalScript(script, (res: string) => {
        if (res === 'EvalScript error.') {
          reject(new Error('After Effects could not run ' + name + '.'));
          return;
        }
        try {
          const parsed = JSON.parse(res);
          if (parsed && typeof parsed === 'object' && '__error' in parsed) reject(new Error(String(parsed.__error)));
          else resolve(parsed as T);
        } catch {
          reject(new Error('After Effects answered ' + name + ' with something unreadable.'));
        }
      });
    });
  };
}

function evalFile(cs: CSInterface, path: string): Promise<string> {
  return new Promise((resolve) => cs.evalScript('$.evalFile(' + scriptLiteral(path) + ')', resolve));
}

export async function createCepServices(): Promise<Services> {
  const cs = new CSInterface();
  const root = cs.getSystemPath(SystemPath.EXTENSION).replace(/\\/g, '/');
  const nodeRequire: (id: string) => any = (window as any).cep_node?.require ?? (window as any).require;
  const node: NodeApis = {
    fs: nodeRequire('fs'),
    path: nodeRequire('path'),
    os: nodeRequire('os'),
    crypto: nodeRequire('crypto'),
    http: nodeRequire('http'),
    https: nodeRequire('https'),
    childProcess: nodeRequire('child_process'),
  };
  const modules = (name: string) => nodeRequire(root + '/node_modules/' + name);
  const zip: ZipModules = { yazl: modules('yazl'), yauzl: modules('yauzl') };

  // The panel's own functions first, then the exporter, which recreates its namespace on every load.
  await evalFile(cs, root + '/jsx/index.js');
  const call = createHostCaller(cs);
  if (!(await call<boolean>('loadExporter', root))) throw new Error('The exporter did not load.');

  const host: HostApi & ExporterHost = {
    compositions: () => call<CompositionList>('compositions'),
    openComposition: (id) => call<boolean>('openComposition', id),
    selectLayer: (comp, layer) => call<boolean>('selectLayer', comp, layer),
    installedFonts: () => call<InstalledFonts>('installedFonts'),
    exportCheck: (id) => call<ExportCheck>('exportCheck', id),
    saveProject: () => call<boolean>('saveProject'),
    removeImport: (folderId) => call<boolean>('removeImport', folderId),
    importProject: (payload: ImportPayload) => call<ImportResult>('importProject', payload),
    selectedProperties: () => call<SelectedProperty[]>('selectedProperties'),
    exporterRender: (comp) => call<void>('exporterRender', comp),
    exporterCancel: () => call<void>('exporterCancel'),
    exporterSetFonts: (list) => call<void>('exporterSetFonts', list),
    exporterAssetProcessed: (isAudio, jpg, encoded) => call<void>('exporterAssetProcessed', isAudio, jpg, encoded),
    exporterExpressionProcessed: (processed, id) => call<void>('exporterExpressionProcessed', processed, id),
    exporterTemporaryFolder: () => call<string>('exporterTemporaryFolder'),
  };

  const release = __BLITFRAME_RELEASE__;
  const service: ServiceConfig = release ? PRODUCTION : LOCAL;
  const hostVersion = await call<string>('hostVersion').catch(() => 'unknown');
  const version = String(cs.getExtensions?.([extensionId])?.[0]?.version ?? '') || readVersion(node, root);
  const http = createHttp(node, 'BlitframeAfterEffects/' + version + ' (After Effects ' + hostVersion + '; ' + node.os.platform() + ')');
  const appData = process.env.APPDATA ?? node.path.join(node.os.homedir(), 'AppData', 'Roaming');
  const stateFolder = node.path.join(appData, 'CodeArtworks', 'Blitframe for After Effects');
  const tokenFile = node.path.join(stateFolder, release ? 'connection.dat' : 'connection.dev.dat');
  const connection = new Connection({
    node,
    http,
    config: service,
    secrets: await chooseSecretStore(node, tokenFile),
    lockPath: tokenFile + '.lock',
    openBrowser: (url) => cs.openURLInDefaultBrowser(url),
  });
  await connection.restore();
  const api = new BlitframeApi(http, service.apiBase, connection);

  const exporter = new ExporterSession({
    host,
    on: (type, handler) => cs.addEventListener(type, (ev: { data: unknown }) => handler(ev.data)),
    images: async (request) => processImage(node.fs, request),
    node,
  });

  const store = localStore(window.localStorage);

  return {
    kind: 'cep',
    version,
    development: !release,
    host,
    onImportProgress: (fn) =>
      cs.addEventListener(extensionId + '.importProgress', (ev: { data: unknown }) => {
        try {
          fn(typeof ev.data === 'string' ? JSON.parse(ev.data) : (ev.data as never));
        } catch {
          // a progress event that cannot be read is skipped
        }
      }),
    exporter,
    connection,
    blitframe: {
      listProjects: (query, signal) => api.listProjects({ q: query.q, before: query.before, limit: 50 }, signal),
      listVariations: async (projectId, signal) => (await api.listVariations(projectId, signal)).items,
      listVersions: async (projectId, variation, signal) => (await api.listVersions(projectId, variation, null, signal)).items,
      publish: (jsonPath, target, options) => publish({ node, zip, http, api }, jsonPath, target, options),
      fetch: (versionId, target, options) => fetchVersion({ node, zip, api }, versionId, target, options),
      projectUrl: (projectId) => projectUrl(service, projectId),
      consoleUrl: service.consoleBase,
    },
    files: {
      exists: (p) => node.fs.existsSync(p),
      join: (...parts) => node.path.join(...parts),
      dirname: (p) => node.path.dirname(p),
      desktop: node.path.join(node.os.homedir(), 'Desktop'),
      tmp: node.os.tmpdir(),
      readProject: (folder) => readProject(node, folder),
      packageFiles: (jsonPath) => packageFiles(node, jsonPath),
      createZip: (jsonPath, zipPath) => createZip(node, zip, packageFiles(node, jsonPath), zipPath),
      unzip: (zipPath, target) => unzip(node, zip, zipPath, target),
      removeFolder: (p) => node.fs.rmSync(p, { recursive: true, force: true }),
      importFolder: (projectFolder, name) => importFolder(node, projectFolder, name),
      isDirectory: (p) => node.fs.statSync(p).isDirectory(),
      readText: (p) => node.fs.readFileSync(p, 'utf8'),
      writeEmbedded: (data) => writeEmbeddedImages(node, data),
      restoreExpressions: (data) => {
        restoreAll(data);
      },
      cancelFile: () => {
        const path = node.path.join(node.os.tmpdir(), 'blitframe-import-cancel-' + Date.now());
        return {
          path: path.replace(/\\/g, '/'),
          trigger: () => node.fs.writeFileSync(path, 'cancel'),
          remove: () => node.fs.rmSync(path, { force: true }),
        };
      },
      seedPath: root + '/host/importer/templates/gradient-seed-26.3.json',
    },
    history: new History(store),
    store,
    chooseFolder: (title, start) => dialog(true, title, start),
    chooseFile: (title, start, types) => dialog(false, title, start, types),
    chooseSaveFile: (title, folder, name) => {
      const result = (window as any).cep.fs.showSaveDialogEx(title, folder, ['json'], name);
      return result.err === 0 && result.data ? decodeURIComponent(String(result.data).replace(/^file:\/\//, '')) : null;
    },
    openFolder: (folder) => {
      if (node.os.platform() === 'win32') {
        node.childProcess.spawn('explorer', [folder.replace(/\//g, '\\')], { detached: true, stdio: 'ignore' }).unref();
      } else {
        node.childProcess.spawn('open', [folder], { detached: true, stdio: 'ignore' }).unref();
      }
    },
    openUrl: (url) => cs.openURLInDefaultBrowser(url),
    copyText,
    theme: () => {
      const c = cs.getHostEnvironment().appSkinInfo.panelBackgroundColor.color;
      return {
        background: 'rgb(' + Math.round(c.red) + ',' + Math.round(c.green) + ',' + Math.round(c.blue) + ')',
        light: (c.red * 299 + c.green * 587 + c.blue * 114) / 1000 > 128,
      };
    },
    onThemeChange: (fn) => cs.addEventListener('com.adobe.csxs.events.ThemeColorChanged', fn),
    siteUrl: SITE_URL,
    helpUrl: HELP_URL,
    checkUpdate: () => (release ? checkForUpdate(http, store, version) : Promise.resolve(null)),
    devEval: release ? undefined : (script: string) => new Promise<string>((resolve) => cs.evalScript(script, resolve)),
  };
}

function readVersion(node: NodeApis, root: string): string {
  try {
    const xml = node.fs.readFileSync(root + '/CSXS/manifest.xml', 'utf8');
    return (xml.match(/ExtensionBundleVersion="([^"]+)"/) || [])[1] || '';
  } catch {
    return '';
  }
}

function dialog(chooseFolder: boolean, title: string, initial?: string, types?: string[]): string | null {
  const result = (window as any).cep.fs.showOpenDialogEx(false, chooseFolder, title, initial ?? '', types ?? []);
  return result.err === 0 && result.data && result.data.length ? decodeURIComponent(String(result.data[0]).replace(/^file:\/\//, '')) : null;
}
