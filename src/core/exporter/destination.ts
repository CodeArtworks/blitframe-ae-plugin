import { safeName } from '../format';

// Bodymovin's Project Settings that decide where an export goes and what happens after it.
export interface ProjectSettings {
  useCompName: boolean;
  compNameAsFolder: boolean;
  useAeLocation: boolean;
  useCustomLocation: boolean;
  customLocation: string | null;
  skipDoneView: boolean;
}

export const PROJECT_DEFAULTS: ProjectSettings = {
  useCompName: false,
  compNameAsFolder: false,
  useAeLocation: false,
  useCustomLocation: false,
  customLocation: null,
  skipDoneView: false,
};

function split(path: string): { folder: string; file: string } {
  const i = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return { folder: path.slice(0, i), file: path.slice(i + 1) };
}

export function jsonName(settings: ProjectSettings, compName: string): string {
  return settings.useCompName ? safeName(compName) + '.json' : 'data.json';
}

// Where the Save dialog opens for a composition that has no destination yet: the project's folder or the custom folder when those
// settings are on, else the last folder anything was saved to.
export function dialogFolder(settings: ProjectSettings, projectFolder: string | null, lastFolder: string | null): string | null {
  if (settings.useAeLocation && projectFolder) return projectFolder;
  if (settings.useCustomLocation && settings.customLocation) return settings.customLocation;
  return lastFolder;
}

// "Include comp name as folder" puts a folder named after the composition between the chosen folder and the file, when it exports.
export function exportPath(settings: ProjectSettings, chosen: string, compName: string): string {
  if (!settings.compNameAsFolder) return chosen;
  const { folder, file } = split(chosen);
  const sep = chosen.includes('\\') ? '\\' : '/';
  return folder + sep + safeName(compName) + sep + file;
}

export function folderOf(path: string): string {
  return split(path).folder;
}

export function fileOf(path: string): string {
  return split(path).file;
}
