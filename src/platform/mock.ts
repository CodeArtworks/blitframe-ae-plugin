import type { CompositionInfo, ImportResult } from '../shared/bridge';
import type { ConnectionState } from '../core/auth/session';
import type { Identity } from '../core/auth/oidc';
import type { ExportProgress, ExportResult, FontsQuestion } from '../core/exporter/session';
import type { Finding } from '../core/findings';
import { History } from '../core/history';
import type { Project, Variation, Version } from '../core/blitframe/types';
import type { ProjectCheck } from '../core/project/reader';
import { memoryStore } from '../core/store';
import { copyText } from './clipboard';
import { MANY_IDENTITY, MANY_PROJECT, manyCheck, manyComps, manyFindings, manyProjects, manyRecent } from './mockMany';
import type { ConnectionApi, Services } from '../panel/services';

// A stand-in for After Effects, the panel's Node and Blitframe, so every screen can be seen and tested in a plain browser
// (npm run dev, then /panel/index.html?state=<name>). Development builds only.
//
// state: export (default), empty, save-notice, never-saved, export-failed, blitframe, connecting, connect-error, import, recent, features, fonts
// many=1: a big project with long names everywhere, to check how screens cope with a lot of data.
// theme: dark (default) or light. auto: export, import, browse — presses that button once the screen is up.

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const COMPS: CompositionInfo[] = [
  { id: 11, name: 'Summer Sale 16x9', width: 1920, height: 1080, frameRate: 30, duration: 15, layers: 24, folder: '' },
  { id: 12, name: 'Summer Sale 9x16', width: 1080, height: 1920, frameRate: 30, duration: 15, layers: 22, folder: 'Variants' },
  { id: 13, name: 'Logo sting', width: 1080, height: 1080, frameRate: 25, duration: 4, layers: 7, folder: 'Precomps' },
  { id: 14, name: 'Lower third', width: 1920, height: 1080, frameRate: 29.97, duration: 8.5, layers: 11, folder: 'Precomps' },
  { id: 15, name: 'Price tag', width: 1080, height: 1080, frameRate: 30, duration: 6, layers: 5, folder: 'Precomps' },
];

const FINDINGS: Finding[] = [
  {
    severity: 'error',
    message: 'The Scatter effect is not in the supported effect list. (Effects/Scatter)',
    comp: 'Summer Sale 16x9',
    layer: 'Headline',
    layerIndex: 3,
  },
  {
    severity: 'warning',
    message: 'This property has an expression; it renders as exported. (Transform/Position)',
    comp: 'Summer Sale 16x9',
    layer: 'Price tag',
    layerIndex: 5,
  },
  { severity: 'warning', message: 'Motion blur is not rendered.', comp: 'Summer Sale 16x9', layer: 'Headline', layerIndex: 3 },
];

const REPORT = {
  name: 'Logo sting',
  version: '5.12.1',
  messages: [],
  layers: [
    {
      name: 'Headline',
      index: 2,
      type: 5,
      messages: [],
      effects: [{ type: 'error', renderers: ['ios', 'android'], builder: 'effects', payload: { effects: ['Gaussian Blur'] } }],
    },
    { name: 'Bg', index: 6, type: 2, messages: [{ type: 'warning', renderers: ['browser', 'ios', 'android'], builder: 'large image' }] },
  ],
};

const IDENTITY: Identity = { email: 'dana@studio.example', workspaceId: 'w-1', workspaceName: 'Northwind Studio', role: 'owner' };

const PROJECTS: Project[] = [
  {
    id: 'p-1',
    name: 'Summer Sale 16x9',
    createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
    headVersionId: 'v-13',
    renderable: true,
    copiedFromVersionId: null,
  },
  {
    id: 'p-2',
    name: 'Spring launch',
    createdAt: new Date(Date.now() - 9 * 86400000).toISOString(),
    headVersionId: 'v-21',
    renderable: true,
    copiedFromVersionId: null,
  },
  {
    id: 'p-3',
    name: 'Brand sting',
    createdAt: new Date(Date.now() - 40 * 86400000).toISOString(),
    headVersionId: 'v-31',
    renderable: false,
    copiedFromVersionId: null,
  },
  {
    id: 'p-4',
    name: 'Empty draft',
    createdAt: new Date(Date.now() - 3 * 3600000).toISOString(),
    headVersionId: null,
    renderable: null,
    copiedFromVersionId: null,
  },
];

function version(id: string, projectId: string, number: number, ageDays: number): Version {
  return {
    id,
    projectId,
    parentVersionId: null,
    number,
    message: '',
    createdAt: new Date(Date.now() - ageDays * 86400000).toISOString(),
    composition: { width: 1920, height: 1080, frameRate: 30, durationSeconds: 15, frameCount: 450 },
    renderable: true,
    problems: [],
    warnings: [],
    name: null,
  };
}

const CHECK: ProjectCheck = {
  ok: true,
  folder: 'C:/Projects/summer-sale',
  jsonPath: 'C:/Projects/summer-sale/data.json',
  data: { layers: [], assets: [] },
  name: 'Summer Sale 16x9',
  width: 1920,
  height: 1080,
  frameRate: 30,
  duration: 15,
  layers: { total: 32, byKind: { shape: 14, text: 9, image: 5, precomp: 3, null: 1 } },
  precomps: 3,
  files: [
    { id: 'a', name: 'images/hero.png', found: true },
    { id: 'b', name: 'images/model.png', found: false },
  ],
  missingFiles: [{ id: 'b', name: 'images/model.png', found: false }],
  fonts: [{ name: 'Inter-Bold' }, { name: 'Recoleta-Black' }],
  fontsFolder: 'C:/Projects/summer-sale/fonts',
  hasFontFiles: true,
};

class MockConnection implements ConnectionApi {
  private listeners = new Set<(s: ConnectionState) => void>();
  constructor(
    public current: ConnectionState,
    private identity: Identity,
  ) {}
  subscribe(fn: (s: ConnectionState) => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private set(s: ConnectionState) {
    this.current = s;
    this.listeners.forEach((fn) => fn(s));
  }
  async connect(options: { chooseWorkspace?: boolean } = {}) {
    this.set({ status: 'connecting', chooseWorkspace: !!options.chooseWorkspace });
    await sleep(900);
    if (this.current.status === 'connecting') {
      this.set({
        status: 'signedIn',
        identity: options.chooseWorkspace ? { ...this.identity, workspaceId: 'w-2', workspaceName: 'Client work' } : this.identity,
        persistent: true,
      });
    }
  }
  cancelConnect() {
    this.set({ status: 'signedOut' });
  }
  async disconnect() {
    this.set({ status: 'signedOut' });
    return { revoked: true };
  }
}

export function createMockServices(params: URLSearchParams): Services {
  const state = params.get('state') ?? 'export';
  const light = params.get('theme') === 'light';
  const now = Date.now();
  const many = params.get('many') === '1';
  const identity = many ? MANY_IDENTITY : IDENTITY;
  const comps = many ? manyComps() : COMPS;
  const projects = many ? manyProjects() : PROJECTS;
  const store = memoryStore({
    tab: ({ import: 'import', recent: 'import', features: 'features', studio: 'studio' } as Record<string, string>)[state] ?? 'export',
    dest: {
      'C:/Work/Summer campaign/Summer campaign.aep#11': 'C:/Work/Summer campaign/Summer Sale 16x9/data.json',
      'C:/Work/Summer campaign/Summer campaign.aep#12': 'D:/Clients/Juno/Vertical/Summer Sale 9x16/data.json',
      'C:/Work/Summer campaign/Summer campaign.aep#13': 'C:/Work/Summer campaign/Logo sting/data.json',
    },
    recent:
      state === 'recent' || state === 'import'
        ? many
          ? manyRecent(now)
          : [
              { name: 'Summer Sale 16x9', path: 'C:/Projects/summer-sale', at: now - 3 * 60000 },
              { name: 'Logo sting', path: 'C:/Downloads/logo-sting.zip', at: now - 26 * 3600000 },
              { name: 'Spring promo', path: 'C:/Projects/old-campaign/spring', at: now - 9 * 86400000 },
            ]
        : [],
    exports: {
      'C:/Work/Summer campaign/Summer campaign.aep#13': {
        path: 'C:/Work/Summer campaign/Logo sting/data.json',
        at: now - 2 * 3600000,
        reportPath: 'C:/Work/Summer campaign/Logo sting/report.json',
      },
    },
  });
  const signedIn =
    params.get('signedIn') === '0' ? false : ['blitframe', 'send-fails', 'import', 'recent'].includes(state) || params.get('signedIn') === '1';
  let sendFailures = state === 'send-fails' ? 1 : 0;
  const connection = new MockConnection(
    state === 'connecting'
      ? { status: 'connecting', chooseWorkspace: false }
      : state === 'connect-error'
        ? { status: 'error', message: 'You declined the connection.' }
        : signedIn
          ? { status: 'signedIn', identity, persistent: true }
          : { status: 'signedOut' },
    identity,
  );
  const progress: ((p: { done: number; total: number; layer: string }) => void)[] = [];
  let exportCancelled = false;
  let projectSaved = false;

  const exporter = {
    busy: false,
    async start(
      comp: CompositionInfo,
      jsonPath: string,
      _settings: unknown,
      onProgress: (p: ExportProgress) => void,
      onFonts?: FontsQuestion,
    ): Promise<ExportResult> {
      this.busy = true;
      exportCancelled = false;
      if (state === 'fonts' && onFonts) {
        const fonts = await onFonts(
          ['Inter-Bold', 'Recoleta-Black'].map((name) => ({
            origin: 0,
            fPath: '',
            fClass: '',
            fFamily: name.split('-')[0],
            fWeight: '',
            fStyle: name.split('-')[1],
            fName: name,
          })),
        );
        if (fonts) console.info('mock fonts', JSON.stringify(fonts));
      }
      const step = state === 'exporting' ? 60000 : 140;
      for (let p = 0.2; p <= 1.001; p += 0.2) {
        for (let t = 0; t < step && !exportCancelled; t += 100) await sleep(Math.min(100, step - t));
        if (exportCancelled) break;
        onProgress({ fraction: p, message: p < 0.6 ? 'Reading layers' : 'Exporting images' });
      }
      this.busy = false;
      const failed = state === 'export-failed';
      return {
        comp,
        jsonPath,
        cancelled: exportCancelled,
        ok: !exportCancelled && !failed,
        seconds: 0.7,
        findings: failed
          ? [
              { severity: 'error', message: 'The composition could not be read.' },
              { severity: 'error', message: 'Layer 4 has no source.' },
            ]
          : many
            ? manyFindings(comp.name)
            : comp.id === 11
              ? FINDINGS
              : comp.id === 12
                ? FINDINGS.slice(1, 2).map((f) => ({ ...f, comp: comp.name }))
                : [],
        files: [
          { full: jsonPath, rel: 'data.json', size: 412000 },
          { full: '', rel: 'images/img_0.jpg', size: 1800000 },
          { full: '', rel: 'images/img_1.png', size: 920000 },
        ],
        reportPath: null,
      };
    },
    async cancel() {
      exportCancelled = true;
    },
  };

  const services: Services = {
    kind: 'mock',
    version: '1.0.0',
    development: true,
    host: {
      compositions: async () => ({
        project: many ? MANY_PROJECT : 'Summer campaign.aep',
        projectFolder: 'C:/Work/Summer campaign',
        activeId: state === 'empty' ? null : 11,
        items: state === 'empty' ? [] : comps,
      }),
      openComposition: async () => true,
      selectLayer: async () => true,
      installedFonts: async () => ({ known: true, names: ['Inter-Bold', 'Inter-Regular'] }),
      exportCheck: async () => ({
        saved: state !== 'never-saved' || projectSaved,
        dirty: state === 'save-notice',
        gradients: state === 'save-notice' ? 3 : 0,
      }),
      saveProject: async () => {
        projectSaved = true;
        return true;
      },
      removeImport: async () => true,
      selectedProperties: async () =>
        state === 'features'
          ? [
              { matchName: 'ADBE Gaussian Blur 2', name: 'Gaussian Blur', layer: 'Headline' },
              { matchName: 'ADBE Drop Shadow', name: 'Drop Shadow', layer: 'Headline' },
              { matchName: 'ADBE Vector Graphic - G-Fill', name: 'Gradient Fill 1', layer: 'Shape Layer 1' },
            ]
          : [],
      importProject: async (): Promise<ImportResult> => {
        for (let done = 4; done <= 32; done += 7) {
          await sleep(state === 'importing' ? 60000 : 120);
          progress.forEach((fn) => fn({ done, total: 32, layer: 'Price tag' }));
        }
        return {
          ok: true,
          cancelled: false,
          compId: 99,
          compName: 'Summer Sale 16x9',
          folderId: 98,
          layers: 32,
          seconds: 2.4,
          errors: 0,
          warnings: 2,
          logPath: 'C:/Temp/blitframe-import.log',
          notes: many
            ? manyFindings('Summer Sale 16x9').map((f) => ({
                severity: f.severity === 'error' ? ('error' as const) : ('warning' as const),
                comp: f.comp!,
                layer: f.layer!,
                message: f.message,
              }))
            : [
                {
                  severity: 'warning',
                  comp: 'Summer Sale 16x9',
                  layer: 'Background',
                  message: 'Gradient animation imported static from its first key',
                },
                { severity: 'warning', comp: 'Card', layer: 'Shine', message: 'Effect "CC Light Sweep" has no After Effects match; skipped' },
              ],
        };
      },
    },
    onImportProgress: (fn) => progress.push(fn),
    exporter,
    connection,
    blitframe: {
      listProjects: async (query) => {
        await sleep(250);
        const q = (query.q ?? '').toLowerCase();
        return { items: projects.filter((p) => !q || p.name.toLowerCase().includes(q)), next: many && !q ? 'more' : null };
      },
      listVariations: async (projectId): Promise<Variation[]> => {
        await sleep(200);
        const base = { headVersionId: 'v', createdAt: new Date().toISOString() };
        return projectId === 'p-1'
          ? [
              { name: 'main', ...base },
              { name: 'vertical', ...base },
            ]
          : [{ name: 'main', ...base }];
      },
      listVersions: async (projectId) => {
        await sleep(200);
        if (projectId === 'p-4') return [];
        if (many) return Array.from({ length: 30 }, (_, i) => version('v-' + (30 - i), projectId, 30 - i, i * 2));
        return [version('v-13', projectId, 13, 0.1), version('v-12', projectId, 12, 1), version('v-11', projectId, 11, 6)];
      },
      publish: async (_jsonPath, target, options) => {
        options.onProgress?.({ step: 'zipping', fraction: null });
        await sleep(400);
        if (sendFailures-- > 0) throw Object.assign(new Error('Blitframe could not be reached.'), { name: 'NetworkError' });
        for (let f = 0; f <= 1; f += 0.25) {
          options.onProgress?.({ step: 'uploading', fraction: f });
          await sleep(200);
        }
        options.onProgress?.({ step: 'importing', fraction: null });
        await sleep(500);
        const projectId = target.kind === 'new' ? 'p-new' : target.projectId;
        return {
          projectId,
          version: {
            ...version('v-new', projectId, target.kind === 'new' ? 1 : 14, 0),
            warnings: ['Font "Recoleta-Black" is not in the font library; text using it renders with a substitute.'],
          },
        };
      },
      fetch: async (_versionId, target, options) => {
        options.onProgress?.({ step: 'preparing', fraction: null });
        await sleep(600);
        for (let f = 0; f <= 1; f += 0.2) {
          options.onProgress?.({ step: 'downloading', fraction: f });
          await sleep(150);
        }
        options.onProgress?.({ step: 'unpacking', fraction: null });
        await sleep(300);
        return target;
      },
      projectUrl: (projectId) => 'http://localhost:5250/blitframe/projects/' + projectId,
      consoleUrl: 'http://localhost:5250/blitframe',
    },
    files: {
      exists: (p) => !p.includes('old-campaign'),
      join: (...parts) => parts.join('/').replace(/\/+/g, '/'),
      dirname: (p) => p.replace(/[\\/][^\\/]*$/, ''),
      desktop: 'C:/Users/You/Desktop',
      tmp: 'C:/Temp',
      readProject: (folder) => (many ? manyCheck({ ...CHECK, folder } as typeof CHECK & { ok: true }) : { ...CHECK, folder }),
      packageFiles: () => [],
      createZip: async (_json, zipPath) => {
        await sleep(300);
        return { path: zipPath, size: 2950000 };
      },
      unzip: async (_zip, target) => target,
      removeFolder: () => undefined,
      importFolder: (projectFolder, name) => (projectFolder ?? 'C:/Users/You/Documents') + '/Blitframe imports/' + name,
      isDirectory: (p) => !/\.zip$/i.test(p),
      readText: (p) => (p.endsWith('report.json') ? JSON.stringify(REPORT) : 'AE Log: (mock)'),
      writeEmbedded: () => undefined,
      restoreExpressions: () => undefined,
      cancelFile: () => ({ path: 'C:/Temp/cancel', trigger: () => undefined, remove: () => undefined }),
      seedPath: '',
    },
    history: new History(store),
    store,
    chooseFolder: () => 'C:/Projects/summer-sale',
    chooseFile: () => 'C:/Projects/summer-sale.zip',
    chooseSaveFile: (_title, folder, name) => folder.replace(/[\\/]+$/, '') + '/' + name,
    openFolder: () => undefined,
    openUrl: (url) => window.open(url, '_blank', 'noopener'),
    copyText,
    theme: () => (light ? { background: 'rgb(232,232,232)', light: true } : { background: 'rgb(35,35,35)', light: false }),
    onThemeChange: () => undefined,
    siteUrl: 'https://codeartworks.com',
    helpUrl: 'https://codeartworks.com/docs/blitframe/after-effects',
    checkUpdate: async () =>
      params.get('update') ? { version: params.get('update')!, page: 'https://codeartworks.com/docs/blitframe/after-effects' } : null,
  };

  const auto = params.get('auto');
  if (auto) {
    const selector = { export: '[data-export-folder]', import: '[data-import-folder]', browse: '[data-import-blitframe]' }[auto];
    const press = (tries: number) => {
      const el = selector ? document.querySelector<HTMLButtonElement>(selector) : null;
      if (el) el.click();
      else if (tries > 0) setTimeout(() => press(tries - 1), 100);
    };
    setTimeout(() => press(30), 150);
  }
  return services;
}
