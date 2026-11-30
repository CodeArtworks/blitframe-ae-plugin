export function plural(n: number, one: string, many: string): string {
  return n + ' ' + (n === 1 ? one : many);
}

export function formatTime(seconds: number): string {
  if (!isFinite(seconds) || seconds < 0) return '';
  const tenths = Math.round(seconds * 10);
  const m = Math.floor(tenths / 600);
  const s = (tenths - m * 600) / 10;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(s % 1 ? 1 : 0);
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' KB';
  if (bytes < 1024 * 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + ' MB';
  return (bytes / 1024 / 1024 / 1024).toFixed(2) + ' GB';
}

export function ago(time: number, now: number = Date.now()): string {
  const minutes = Math.floor((now - time) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return minutes + ' min ago';
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + ' h ago';
  const days = Math.floor(hours / 24);
  if (days === 1) return 'yesterday';
  return days < 7 ? days + ' days ago' : new Date(time).toLocaleDateString();
}

export interface CompositionShape {
  width: number;
  height: number;
  frameRate: number;
  duration: number;
}

export function compMeta(c: CompositionShape): string {
  return c.width + '×' + c.height + ' · ' + Number(c.frameRate).toFixed(c.frameRate % 1 ? 2 : 0) + ' fps · ' + formatTime(c.duration);
}

export function listNames(names: string[]): string {
  if (names.length <= 3) return names.slice(0, -1).join(', ') + (names.length > 1 ? ' and ' : '') + names[names.length - 1];
  return names.slice(0, 2).join(', ') + ' and ' + (names.length - 2) + ' more';
}

// The first few of a long list, then how many more: "a, b, c, d, e and 15 more".
export function someNames(names: string[], shown = 5): string {
  if (names.length <= shown + 1) return names.join(', ');
  return names.slice(0, shown).join(', ') + ' and ' + (names.length - shown) + ' more';
}

// A composition name as a folder or file name on Windows and macOS.
export function safeName(name: string): string {
  return (
    String(name)
      .replace(/[\\/:*?"<>|]+/g, '_')
      .replace(/\s+$/, '')
      .slice(0, 80) || 'composition'
  );
}

// Long paths keep their start and their end, where the folder names that matter are.
export function shortPath(path: string, max = 44): string {
  if (path.length <= max) return path;
  const head = Math.ceil((max - 1) * 0.35);
  return path.slice(0, head) + '…' + path.slice(path.length - (max - 1 - head));
}
