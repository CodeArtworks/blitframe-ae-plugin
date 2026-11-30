import type { UpdateInfo } from '../core/update';
import { createContext, useContext } from 'react';
import type {
  CompositionInfo,
  CompositionList,
  ExportCheck,
  ExporterSettings,
  ImportPayload,
  ImportResult,
  InstalledFonts,
  SelectedProperty,
} from '../shared/bridge';
import type { ConnectionState } from '../core/auth/session';
import type { ExportProgress, ExportResult, FontsQuestion } from '../core/exporter/session';
import type { PackageFile } from '../core/files/package';
import type { History } from '../core/history';
import type { ProjectCheck, ProjectCheckFailure } from '../core/project/reader';
import type { FetchProgress } from '../core/blitframe/fetch';
import type { PublishProgress, PublishTarget, Published } from '../core/blitframe/publish';
import type { Page, Project, Variation, Version } from '../core/blitframe/types';
import type { KeyValueStore } from '../core/store';

// Everything the screens use, behind one object: in After Effects it is built from CEP and the panel's Node (platform/cep.ts), in a
// plain browser from fakes (platform/mock.ts), so every screen can be seen and tested without After Effects.

export interface HostApi {
  compositions(): Promise<CompositionList>;
  openComposition(id: number): Promise<boolean>;
  selectLayer(compName: string, layer: number | string): Promise<boolean>;
  installedFonts(): Promise<InstalledFonts>;
  exportCheck(id: number): Promise<ExportCheck>;
  saveProject(): Promise<boolean>;
  removeImport(folderId: number): Promise<boolean>;
  importProject(payload: ImportPayload): Promise<ImportResult>;
  selectedProperties(): Promise<SelectedProperty[]>;
}

export interface ExporterApi {
  readonly busy: boolean;
  start(
    comp: CompositionInfo,
    jsonPath: string,
    settings: ExporterSettings,
    onProgress: (p: ExportProgress) => void,
    onFonts?: FontsQuestion,
  ): Promise<ExportResult>;
  cancel(): Promise<void>;
}

export interface ConnectionApi {
  readonly current: ConnectionState;
  subscribe(fn: (state: ConnectionState) => void): () => void;
  connect(options?: { chooseWorkspace?: boolean }): Promise<void>;
  cancelConnect(): void;
  disconnect(): Promise<{ revoked: boolean }>;
}

export interface BlitframeService {
  listProjects(query: { q?: string; before?: string | null }, signal?: AbortSignal): Promise<Page<Project>>;
  listVariations(projectId: string, signal?: AbortSignal): Promise<Variation[]>;
  listVersions(projectId: string, variation: string, signal?: AbortSignal): Promise<Version[]>;
  publish(
    jsonPath: string,
    target: PublishTarget,
    options: { fontLicenseAccepted: boolean; signal?: AbortSignal; onProgress?: (p: PublishProgress) => void },
  ): Promise<Published>;
  fetch(versionId: string, target: string, options: { signal?: AbortSignal; onProgress?: (p: FetchProgress) => void }): Promise<string>;
  projectUrl(projectId: string): string;
  consoleUrl: string;
}

export interface FileService {
  exists(path: string): boolean;
  join(...parts: string[]): string;
  dirname(path: string): string;
  desktop: string;
  tmp: string;
  readProject(folder: string): ProjectCheck | ProjectCheckFailure;
  packageFiles(jsonPath: string): PackageFile[];
  createZip(jsonPath: string, zipPath: string): Promise<{ path: string; size: number }>;
  unzip(zipPath: string, target: string): Promise<string>;
  removeFolder(path: string): void;
  importFolder(projectFolder: string | null, name: string): string;
  isDirectory(path: string): boolean;
  readText(path: string): string;
  writeEmbedded(data: unknown): void;
  restoreExpressions(data: unknown): void;
  cancelFile(): { path: string; trigger(): void; remove(): void };
  seedPath: string;
}

export interface Services {
  kind: 'cep' | 'mock';
  version: string;
  development: boolean;
  host: HostApi;
  onImportProgress(fn: (p: { done: number; total: number; layer: string }) => void): void;
  exporter: ExporterApi;
  connection: ConnectionApi;
  blitframe: BlitframeService;
  files: FileService;
  history: History;
  store: KeyValueStore;
  chooseFolder(title: string, start?: string): string | null;
  chooseFile(title: string, start?: string, types?: string[]): string | null;
  chooseSaveFile(title: string, folder: string, name: string): string | null;
  openFolder(path: string): void;
  openUrl(url: string): void;
  copyText(text: string): void;
  theme(): { background: string; light: boolean };
  onThemeChange(fn: () => void): void;
  siteUrl: string;
  helpUrl: string;
  checkUpdate(): Promise<UpdateInfo | null>;
  // Development builds only: raw ExtendScript for the corpus runner (devJobs.ts).
  devEval?: (script: string) => Promise<string>;
}

export const ServicesContext = createContext<Services | null>(null);

export function useServices(): Services {
  const services = useContext(ServicesContext);
  if (!services) throw new Error('Services are not provided.');
  return services;
}
