import type { CompositionInfo, ImportResult } from '../shared/bridge';
import type { ConnectionState } from '../core/auth/session';
import type { Identity } from '../core/auth/oidc';
import type { ExportProgress, ExportResult, FontsQuestion } from '../core/exporter/session';
import type { Finding } from '../core/findings';
import { claudeModels } from '../core/agent/run';
import { History } from '../core/history';
import type { Project, Render, Variation, Version } from '../core/blitframe/types';
import { ApiError } from '../core/blitframe/api';
import type { ProjectCheck } from '../core/project/reader';
import { memoryStore } from '../core/store';
import { copyText } from './clipboard';
import { MANY_IDENTITY, MANY_PROJECT, manyCheck, manyComps, manyFindings, manyProjects, manyRecent } from './mockMany';
import type { ConnectionApi, Services } from '../panel/services';

// A stand-in for After Effects, the panel's Node and Blitframe, so every screen can be seen and tested in a plain browser
// (npm run dev, then /panel/index.html?state=<name>). Development builds only.
//
// state: export (default), empty, save-notice, never-saved, export-failed, blitframe, connecting, connect-error, import, recent, fonts; tab=blitframe|export|import opens that tab; linked=1 links 11 to an ad one version behind; agents=ready|none; plan=Free|Trial
// ad=1 opens Summer Sale 16x9 in the Blitframe tab, ad=2 Spring launch; ads=none|loading|offline empties, holds or fails the ad list; cut=1 gives it a chat that After Effects closed on; turnMs=<n> makes the agent's turn last longer;
// importFails=1 makes opening a version in After Effects fail. check=problems|offline|font: Blitframe's check before a send finds a problem, can't be reached, or lacks a font this computer has.
// many=1: a big project with long names everywhere, to check how screens cope with a lot of data.
// theme: dark (default) or light. auto: export, import, browse — presses that button once the screen is up.

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const COMPS: CompositionInfo[] = [
  { id: 11, name: 'Summer Sale 16x9', width: 1920, height: 1080, frameRate: 30, duration: 15, layers: 24, folder: '' },
  { id: 12, name: 'Summer Sale 9x16', width: 1080, height: 1920, frameRate: 30, duration: 15, layers: 22, folder: 'Variants' },
  { id: 13, name: 'Logo sting', width: 1080, height: 1080, frameRate: 25, duration: 4, layers: 7, folder: 'Precomps', nested: true },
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
    width: 1920,
    height: 1080,
  },
  {
    id: 'p-2',
    name: 'Spring launch',
    createdAt: new Date(Date.now() - 9 * 86400000).toISOString(),
    headVersionId: 'v-21',
    renderable: true,
    copiedFromVersionId: null,
    width: 1080,
    height: 1920,
  },
  {
    id: 'p-3',
    name: 'Brand sting',
    createdAt: new Date(Date.now() - 40 * 86400000).toISOString(),
    headVersionId: 'v-31',
    renderable: false,
    copiedFromVersionId: null,
    width: 1080,
    height: 1080,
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
    message:
      (
        { 14: 'Headline set to Winter Edition', 13: 'Price changed to $149', 12: 'Exported from After Effects', 11: 'Slower intro' } as Record<
          number,
          string
        >
      )[number] ?? 'Update',
    createdAt: new Date(Date.now() - ageDays * 86400000).toISOString(),
    composition: { width: 1920, height: 1080, frameRate: 30, durationSeconds: 15, frameCount: 450 },
    renderable: number !== 11,
    problems: number === 11 ? ['Font Gotham Bold is missing'] : [],
    warnings: [],
    name: null,
  };
}

const hueOf = (n: number) => (200 + n * 70) % 360;

const posterOf = (n: number, w = 480, h = 270) =>
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      w +
      '" height="' +
      h +
      '"><defs><linearGradient id="g" x2="1" y2="1">' +
      '<stop offset="0" stop-color="hsl(' +
      hueOf(n) +
      ' 45% 38%)"/><stop offset="1" stop-color="hsl(' +
      ((hueOf(n) + 50) % 360) +
      ' 50% 16%)"/>' +
      '</linearGradient></defs><rect width="' +
      w +
      '" height="' +
      h +
      '" fill="url(#g)"/>' +
      '<text x="36" y="' +
      (h / 2 + 25) +
      '" fill="#fff" font-family="sans-serif" font-weight="700" font-size="56">Version ' +
      n +
      '</text></svg>',
  );

// A two-second WebM drawn on a canvas, so the player has something to play.
const clips = new Map<number, Promise<string | null>>();
function clipOf(n: number): Promise<string | null> {
  const known = clips.get(n);
  if (known) return known;
  const made = new Promise<string | null>((resolve) => {
    if (typeof MediaRecorder === 'undefined') return resolve(null);
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 270;
    const g = canvas.getContext('2d')!;
    const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: 'video/webm' });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = () => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.readAsDataURL(new Blob(chunks, { type: 'video/webm' }));
    };
    const start = performance.now();
    const draw = () => {
      const t = Math.min(1, (performance.now() - start) / 2000);
      const fill = g.createLinearGradient(0, 0, 480, 270);
      fill.addColorStop(0, 'hsl(' + hueOf(n) + ' 45% 38%)');
      fill.addColorStop(1, 'hsl(' + ((hueOf(n) + 50) % 360) + ' 50% 16%)');
      g.fillStyle = fill;
      g.fillRect(0, 0, 480, 270);
      g.fillStyle = '#fff';
      g.font = 'bold 56px sans-serif';
      g.fillText('Version ' + n, 36 + t * 60, 160);
      if (t < 1) requestAnimationFrame(draw);
      else recorder.stop();
    };
    recorder.start();
    draw();
  });
  clips.set(n, made);
  return made;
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
  const comps = [...(many ? manyComps() : COMPS)];
  const projects = (many ? manyProjects() : PROJECTS).map((p) =>
    p.renderable
      ? { ...p, thumbnailUrl: posterOf(Number(p.headVersionId?.slice(2)), 480, Math.round((480 * (p.height ?? 270)) / (p.width ?? 480))) }
      : { ...p },
  );
  const store = memoryStore({
    tab: params.get('tab') ?? ({ import: 'import', recent: 'import' } as Record<string, string>)[state] ?? 'export',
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
    links:
      params.get('linked') === '1'
        ? {
            ['C:/Work/Summer campaign/' + (many ? MANY_PROJECT : 'Summer campaign.aep') + '#11']: {
              projectId: 'p-1',
              projectName: 'Summer Sale 16x9',
              variation: 'main',
              versionId: 'v-12',
              workspaceId: 'w-1',
              at: now,
            },
          }
        : {},
    'blitframe.openAd': params.get('ad')
      ? params.get('ad') === '2'
        ? { projectId: 'p-2', name: 'Spring launch', variation: 'main', workspaceId: 'w-1' }
        : { projectId: 'p-1', name: 'Summer Sale 16x9', variation: 'main', workspaceId: 'w-1' }
      : null,
    ...(params.get('cut') === '1'
      ? {
          'chats.w-1/p-1/main': [{ id: 'c1', title: 'Make it winter', at: now }],
          'chat.w-1/p-1/main/c1': { messages: [{ role: 'user', text: 'Make it winter' }], sessions: {}, running: true },
        }
      : {}),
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
  const agentMade = new Set<string>();
  const restoredVersions = new Map<string, Version[]>();
  const baseVersions = (projectId: string): Version[] => {
    if (!['p-1', 'p-2', 'p-3'].includes(projectId) && !many) return agentMade.has(projectId) ? [version('v-1', projectId, 1, 0)] : [];
    if (many) return Array.from({ length: 30 }, (_, i) => version('v-' + (30 - i), projectId, 30 - i, i * 2));
    const made = agentMade.has(projectId) ? [version('v-14', projectId, 14, 0)] : [];
    return [...made, version('v-13', projectId, 13, 0.1), version('v-12', projectId, 12, 1), version('v-11', projectId, 11, 6)];
  };
  const madeRenders: Render[] = [];
  const renderOf = (versionId: string, status: Render['status']): Render => ({
    id: 'r-' + versionId + '-' + madeRenders.length,
    versionId,
    format: 'mp4',
    status,
    error: null,
    createdAt: new Date().toISOString(),
    output: null,
  });
  const seededRenders = many
    ? [30, 29, 28, 26, 25, 23].map((n) => renderOf('v-' + n, 'succeeded'))
    : [renderOf('v-13', 'succeeded'), renderOf('v-12', 'succeeded')];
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
  let activeId: number | null = state === 'empty' ? null : 11;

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
        fonts: [],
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
        activeId,
        items: state === 'empty' ? [] : comps,
      }),
      openComposition: async (id) => {
        activeId = id;
        return true;
      },
      previewFrame: async (id) => {
        const c = comps.find((x) => x.id === id);
        if (!c) return null;
        const svg =
          `<svg xmlns="http://www.w3.org/2000/svg" width="${c.width}" height="${c.height}" viewBox="0 0 ${c.width} ${c.height}">` +
          `<rect width="100%" height="100%" fill="#12324a"/><text x="6%" y="22%" font-family="sans-serif" font-weight="700" font-size="${c.height / 7}" fill="#fff">${c.name}</text>` +
          `<rect x="72%" y="18%" width="10%" height="58%" rx="12" fill="#d7263d"/></svg>`;
        return 'data:image/svg+xml;base64,' + btoa(svg);
      },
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
      replaceComposition: async (oldId, newId) => {
        const old = comps.findIndex((c) => c.id === oldId);
        const next = comps.find((c) => c.id === newId);
        if (old < 0 || !next) return false;
        next.name = comps[old].name;
        comps.splice(old, 1);
        activeId = newId;
        return true;
      },
      selectedProperties: async () => [],
      importProject: async (): Promise<ImportResult> => {
        for (let done = 4; done <= 32; done += 7) {
          await sleep(state === 'importing' ? 60000 : 120);
          progress.forEach((fn) => fn({ done, total: 32, layer: 'Price tag' }));
        }
        if (params.get('importFails') === '1')
          return {
            ok: false,
            cancelled: false,
            compId: null,
            compName: null,
            folderId: null,
            layers: 0,
            errors: 1,
            outcome: 'The project could not be read.',
          };
        if (!comps.some((c) => c.id === 99)) comps.push({ ...comps[0], id: 99 });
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
        if (params.get('ads') === 'loading') await new Promise(() => undefined);
        if (params.get('ads') === 'none') return { items: [], next: null };
        if (params.get('ads') === 'offline') throw new Error('Blitframe could not be reached. Check your connection and try again.');
        const q = (query.q ?? '').toLowerCase();
        if (query.before)
          return {
            items: [
              { id: 'p-old', name: 'Older ad', createdAt: '2026-01-05T10:00:00Z', headVersionId: null, renderable: null, copiedFromVersionId: null },
            ],
            next: null,
          };
        return { items: projects.filter((p) => !q || p.name.toLowerCase().includes(q)), next: many && !q ? 'more' : null };
      },
      createProject: async (name) => {
        await sleep(300);
        const p: Project = {
          id: 'p-' + (projects.length + 1),
          name,
          createdAt: new Date().toISOString(),
          headVersionId: null,
          renderable: null,
          copiedFromVersionId: null,
        };
        projects.unshift(p);
        return p;
      },
      getProject: async (projectId) => {
        await sleep(100);
        return { ...projects.find((x) => x.id === projectId)! };
      },
      renameProject: async (projectId, name) => {
        await sleep(200);
        const p = projects.find((x) => x.id === projectId)!;
        p.name = name;
        return { ...p };
      },
      copyProject: async (name, fromVersionId) => {
        await sleep(300);
        const p: Project = {
          id: 'p-' + (projects.length + 1),
          name,
          createdAt: new Date().toISOString(),
          headVersionId: fromVersionId,
          renderable: true,
          copiedFromVersionId: fromVersionId,
        };
        projects.unshift(p);
        agentMade.add(p.id);
        return p;
      },
      deleteProject: async (projectId) => {
        await sleep(300);
        if (params.get('rendering') === '1')
          throw new ApiError(409, 'renders_active', "Cancel this project's queued and running renders before deleting it.");
        projects.splice(
          projects.findIndex((p) => p.id === projectId),
          1,
        );
      },
      restoreVersion: async (projectId, _variation, versionId, message) => {
        await sleep(300);
        const list = await services.blitframe.listVersions(projectId, 'main');
        const restored = {
          ...list.find((v) => v.id === versionId)!,
          id: 'v-r' + versionId,
          number: list[0].number + 1,
          message,
          createdAt: new Date().toISOString(),
        };
        restoredVersions.set(projectId, [restored, ...(restoredVersions.get(projectId) ?? [])]);
        return restored;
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
        return [...(restoredVersions.get(projectId) ?? []), ...baseVersions(projectId)];
      },
      usage: async () => {
        await sleep(100);
        const plan = params.get('plan') ?? 'Studio';
        return { plan, unlimited: false, limits: { maxProjectBytes: plan === 'Trial' ? 1_000_000 : 2_000_000_000 } };
      },
      check: async () => {
        await sleep(150);
        if (params.get('check') === 'offline') throw new Error('Blitframe could not be reached.');
        const check =
          params.get('check') === 'problems'
            ? { renderable: false, problems: ['The frame rate is 240; it must be 1 to 120.'], warnings: [], missingFonts: [] }
            : { renderable: true, problems: [], warnings: [], missingFonts: [] };
        const fonts =
          params.get('check') === 'font'
            ? [
                {
                  name: 'TimesNewRomanPSMT',
                  label: 'Times New Roman Regular',
                  full: 'C:/Windows/Fonts/times.ttf',
                  rel: 'fonts/TimesNewRoman-Regular.ttf',
                  size: 1_200_000,
                },
              ]
            : [];
        return { check, fonts };
      },
      uploadFile: async (path) => {
        await sleep(300);
        return 'upload-' + path.split('/').pop();
      },
      publish: async (_jsonPath, target, options) => {
        if (options.fonts?.length && !options.fontLicenseAccepted)
          throw Object.assign(new Error('This package has font files.'), { name: 'FontLicenseRequired' });
        options.onProgress?.({ step: 'zipping', fraction: null });
        await sleep(400);
        if (sendFailures-- > 0) throw Object.assign(new Error('Blitframe could not be reached.'), { name: 'NetworkError' });
        for (let f = 0; f <= 1; f += 0.25) {
          options.onProgress?.({ step: 'uploading', fraction: f });
          await sleep(200);
        }
        options.onProgress?.({ step: 'importing', fraction: null });
        await sleep(500);
        const projectId = target.kind === 'new' ? 'p-' + (projects.length + 1) : target.projectId;
        if (target.kind === 'new')
          projects.unshift({
            id: projectId,
            name: target.name,
            createdAt: new Date().toISOString(),
            headVersionId: 'v-1',
            renderable: true,
            copiedFromVersionId: null,
          });
        agentMade.add(projectId);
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
      listRenders: async () => {
        await sleep(150);
        return Promise.all(
          [...madeRenders, ...seededRenders].map(async (r) => {
            if (r.status !== 'succeeded') return { ...r };
            const n = Number(r.versionId?.slice(2)) || 1;
            return { ...r, output: { mp4Url: await clipOf(n), posterUrl: posterOf(n), expiresAt: new Date(Date.now() + 3600000).toISOString() } };
          }),
        );
      },
      render: async (versionId) => {
        await sleep(200);
        const r = renderOf(versionId, 'rendering');
        madeRenders.unshift(r);
        setTimeout(() => (r.status = 'succeeded'), 3000);
        return { ...r };
      },
      waitRender: async (renderId) => {
        await sleep(1000);
        return { ...(madeRenders.find((r) => r.id === renderId) ?? renderOf('', 'succeeded')) };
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
      packageFiles: (jsonPath) => [{ full: jsonPath, rel: 'data.json', size: 2_950_000 }],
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
    chooseFiles: () => ['C:/Projects/brand/logo.png'],
    chooseSaveFile: (_title, folder, name) => folder.replace(/[\\/]+$/, '') + '/' + name,
    openFolder: () => undefined,
    openUrl: (url) => window.open(url, '_blank', 'noopener'),
    copyText,
    theme: () => (light ? { background: 'rgb(232,232,232)', light: true } : { background: 'rgb(35,35,35)', light: false }),
    onThemeChange: () => undefined,
    siteUrl: 'https://codeartworks.com',
    helpUrl: 'https://codeartworks.com/docs/blitframe/after-effects',
    agentSignIn: () => undefined,
    agents: async () => {
      await sleep(150);
      const ready = params.get('agents') === 'ready';
      const none = params.get('agents') === 'none';
      return [
        {
          id: 'claude',
          name: 'Claude',
          plan: 'uses your Claude plan',
          found: ready,
          signedIn: ready,
          installUrl: 'https://claude.ai/download',
          command: ready ? 'claude' : null,
          login: ['auth', 'login'],
        },
        {
          id: 'codex',
          name: 'ChatGPT',
          plan: 'uses your ChatGPT plan',
          found: !none,
          signedIn: ready,
          installUrl: 'https://chatgpt.com/download',
          command: none ? null : 'codex',
          login: ['login'],
        },
        {
          id: 'gemini',
          name: 'Gemini',
          plan: 'uses your Google plan',
          found: false,
          signedIn: false,
          installUrl: 'https://github.com/google-gemini/gemini-cli',
          command: null,
          login: [],
        },
      ];
    },
    agentModels: async (agent) =>
      agent.id === 'claude' ? claudeModels() : [{ id: '', name: 'Default', note: 'your Codex setting', efforts: ['low', 'medium', 'high', 'xhigh'] }],
    // A chat turn through Blitframe's MCP tools: read the version, make a new one, answer.
    runAgent: (request, report) => {
      let cancelled = false;
      let ended = false;
      // Like the real agent: nothing after Stop, and no message taken once the turn is over.
      const onEvent = (e: Parameters<typeof report>[0]) => {
        if (!cancelled) report(e);
      };
      const projectId = /project (\S+),/.exec(request.instructions)?.[1] ?? 'p-1';
      const empty = !['p-1', 'p-2', 'p-3'].includes(projectId) && !agentMade.has(projectId);
      const number = empty ? 1 : 14;
      const call = async (id: string, name: string, input: Record<string, unknown>, text: string) => {
        onEvent({ kind: 'tool', id, name, input });
        await sleep(300);
        onEvent({ kind: 'toolDone', id, ok: true, text });
      };
      let stop = () => {};
      const stopped = new Promise<void>((r) => (stop = r));
      const work = (async () => {
        await sleep(200);
        onEvent({ kind: 'session', id: 'mock-session' });
        if (params.get('chat') === 'fails')
          return onEvent({ kind: 'error', message: "The 'gpt-x' model is not supported when using Codex with a ChatGPT account." });
        await call('t1', 'blitframe_inspect_layers', {}, '3 layers');
        if (cancelled) return;
        await sleep(Number(params.get('turnMs') ?? 0));
        if (cancelled) return;
        agentMade.add(projectId);
        await call(
          't2',
          'blitframe_edit_project',
          { message: 'Headline set to Winter Edition' },
          JSON.stringify({ id: 'v-' + number, number, message: 'Headline set to Winter Edition' }),
        );
        onEvent({ kind: 'text', text: 'Done. **Version ' + number + '** has:\n\n- the headline **WINTER EDITION**\n- a red can (`#D7263D`)' });
      })();
      const done = Promise.race([work, stopped]).finally(() => (ended = true));
      return {
        done,
        cancel: () => {
          cancelled = true;
          stop();
        },
        steer:
          request.agent === 'claude'
            ? (text: string) => {
                if (ended) return false;
                onEvent({ kind: 'text', text: 'Noted: ' + text });
                return true;
              }
            : undefined,
      };
    },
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
