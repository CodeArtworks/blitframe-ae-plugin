export type Renderer = 'browser' | 'skottie' | 'ios' | 'android';
export type MessageType = 'error' | 'warning';

export const RENDERERS: readonly { id: Renderer; label: string }[] = [
  { id: 'browser', label: 'Browser' },
  { id: 'skottie', label: 'Skottie' },
  { id: 'ios', label: 'iOS' },
  { id: 'android', label: 'Android' },
];

export const MESSAGE_TYPES: readonly { id: MessageType; label: string }[] = [
  { id: 'error', label: 'Errors' },
  { id: 'warning', label: 'Warnings' },
];

export interface ReportMessage {
  type: MessageType;
  renderers: Renderer[];
  category: string;
  items: string[];
  where: string[];
}

export interface ReportLayer {
  key: string;
  name: string;
  index: number | null;
  kind: string | null;
  messages: ReportMessage[];
  layers: ReportLayer[];
}

export interface Report {
  name: string;
  messages: ReportMessage[];
  layers: ReportLayer[];
}

export type ParsedReport = { ok: true; report: Report } | { ok: false; error: string };

export interface ReportFilter {
  renderers: Renderer[];
  types: MessageType[];
  hiddenCategories: string[];
}

export interface MessageCounts {
  error: number;
  warning: number;
}

export interface CategoryCount {
  id: string;
  label: string;
  count: number;
}

export interface FilteredReport {
  messages: ReportMessage[];
  layers: ReportLayer[];
  counts: MessageCounts;
  total: number;
}

export const DEFAULT_FILTER: ReportFilter = {
  renderers: RENDERERS.map((r) => r.id),
  types: MESSAGE_TYPES.map((t) => t.id),
  hiddenCategories: [],
};

const CATEGORIES: Record<string, { label: string; text: string }> = {
  expressions: { label: 'Expressions', text: 'Expressions are not supported.' },
  wiggle: { label: 'Wiggle', text: 'Wiggle expressions are not supported.' },
  separateDimensions: { label: 'Separate dimensions', text: 'Separate dimensions are not supported.' },
  orientAlongPath: { label: 'Orient along path', text: 'Orient along path is not supported.' },
  'unhandled layer': { label: 'Unchecked layers', text: 'The report does not check this type of layer yet.' },
  'failed layer': { label: 'Failed layers', text: 'This layer could not be checked while the report was being made.' },
  'disabled layer': { label: 'Hidden and guide layers', text: 'Hidden and guide layers are not supported.' },
  'three d layer': { label: '3D layers', text: '3D layers have partial or no support.' },
  'motion blur': { label: 'Motion blur', text: 'Motion blur is not supported.' },
  'preserve transparency': { label: 'Preserve transparency', text: 'Preserve underlying transparency is not supported.' },
  'camera layer': { label: 'Camera layers', text: 'Camera layers are not supported.' },
  'audio layer': { label: 'Audio layers', text: 'Audio layers are not supported.' },
  'light layer': { label: 'Light layers', text: 'Light layers are not supported.' },
  'image layer': { label: 'Image layers', text: 'Image layers are not supported.' },
  'adjustment layer': { label: 'Adjustment layers', text: 'Adjustment layers are exported as null layers.' },
  effects: { label: 'Effects', text: 'These effects are not supported:' },
  'large effects': { label: 'Large layers with effects', text: 'Large layers with effects can slow playback.' },
  'filter size': { label: 'Filter size', text: 'This effect may be clipped unless the browser renderer is given a larger filter size.' },
  'unsupported style': { label: 'Layer styles', text: 'This layer style is not supported.' },
  'unsupported property': { label: 'Unsupported properties', text: 'This property is not supported.' },
  'unsupported mask mode': { label: 'Mask modes', text: 'This mask mode is not supported.' },
  'large mask': { label: 'Large masks', text: 'Large masks can slow playback.' },
  'unhandled shape': { label: 'Shape properties', text: 'This shape property is not supported.' },
  'merge paths': { label: 'Merge paths', text: 'Merge paths are not supported.' },
  'pucker and bloat': { label: 'Pucker and bloat', text: 'Pucker and bloat is not supported.' },
  'text animators': { label: 'Text animators', text: 'Text animators are not supported.' },
  'animator properties': { label: 'Text animator properties', text: 'These text animator properties are not supported:' },
  'text selector type': { label: 'Text selector types', text: 'This text selector type is not supported.' },
  'text selector properties': { label: 'Text selector properties', text: 'These text selector properties are not supported:' },
  'large image': { label: 'Large images', text: 'This layer’s source is large and can slow playback. Consider a smaller image.' },
  'illustrator asset': {
    label: 'Illustrator assets',
    text: 'This asset comes from Illustrator. Convert it to shapes so it exports as vectors instead of an image.',
  },
};

const LAYER_KINDS: Record<number, string> = {
  0: 'Precomp',
  1: 'Solid',
  2: 'Image',
  3: 'Null',
  4: 'Shape',
  5: 'Text',
  6: 'Audio',
  7: 'Placeholder',
  8: 'Image sequence',
  9: 'Video',
  10: 'Placeholder',
  11: 'Guide',
  12: 'Adjustment',
  13: 'Camera',
  14: 'Light',
  15: 'Data',
  16: '3D model',
};
const LIGHT_LAYER = 14;

const SEGMENT_LABELS: Record<string, string> = { transform: 'Transform', styles: 'Layer styles', masks: 'Masks', effects: 'Effects', text: 'Text' };
// Wrappers the exporter adds around a property ({ position: { position: [...] } }) or a property map; they are not AE property groups.
const TRANSPARENT = new Set(['properties', 'position', 'rotation']);

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isMessage(value: unknown): value is Json {
  return isObject(value) && (typeof value.builder === 'string' || Array.isArray(value.renderers));
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

function toMessage(raw: Json, where: string[]): ReportMessage {
  const payload = isObject(raw.payload) ? raw.payload : {};
  const renderers = strings(raw.renderers);
  return {
    type: raw.type === 'error' ? 'error' : 'warning',
    renderers: RENDERERS.map((r) => r.id).filter((id) => renderers.includes(id)),
    category: typeof raw.builder === 'string' ? raw.builder : '',
    items: [...strings(payload.effects), ...strings(payload.properties)],
    where,
  };
}

function segmentLabel(key: string): string {
  if (SEGMENT_LABELS[key]) return SEGMENT_LABELS[key];
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/\s+/)
    .filter(Boolean);
  return words
    .map((w, i) => (w.length === 1 ? w.toUpperCase() : i === 0 ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase()))
    .join(' ');
}

function append(where: string[], segment: string): string[] {
  const last = where[where.length - 1];
  return last !== undefined && last.toLowerCase() === segment.toLowerCase() ? where : [...where, segment];
}

function collectArray(items: unknown[], where: string[], out: ReportMessage[]): void {
  for (const item of items) {
    if (isMessage(item)) out.push(toMessage(item, where));
    else if (isObject(item)) collectObject(item, typeof item.name === 'string' && item.name ? append(where, item.name) : where, out);
  }
}

function collectObject(node: Json, where: string[], out: ReportMessage[], skip?: Set<string>): void {
  for (const [key, child] of Object.entries(node)) {
    if (skip?.has(key)) continue;
    if (Array.isArray(child)) {
      const isProperty = key !== 'messages' && child.some(isMessage);
      collectArray(child, isProperty ? append(where, segmentLabel(key)) : where, out);
    } else if (isObject(child)) {
      collectObject(child, TRANSPARENT.has(key) ? where : append(where, segmentLabel(key)), out);
    }
  }
}

const LAYER_SKIP = new Set(['layers']);

function toLayer(raw: Json, key: string): ReportLayer {
  const messages: ReportMessage[] = [];
  collectObject(raw, [], messages, LAYER_SKIP);
  const type = typeof raw.type === 'number' ? raw.type : null;
  if (type === LIGHT_LAYER) for (const m of messages) if (!m.category) m.category = 'light layer';
  return {
    key,
    name: typeof raw.name === 'string' ? raw.name : '',
    index: typeof raw.index === 'number' ? raw.index : null,
    kind: type === null ? null : (LAYER_KINDS[type] ?? null),
    messages,
    layers: Array.isArray(raw.layers) ? raw.layers.filter(isObject).map((child, i) => toLayer(child, key + '/' + i)) : [],
  };
}

function looksLikeReport(root: unknown): root is Json & { layers: unknown[] } {
  if (!isObject(root) || !Array.isArray(root.layers)) return false;
  if (typeof root.version === 'string' || typeof root.version === 'number') return true;
  return root.layers.length > 0 && root.layers.every((l) => isObject(l) && Array.isArray(l.messages));
}

export function parseReport(text: string): ParsedReport {
  let root: unknown;
  try {
    root = JSON.parse(text.trim());
  } catch {
    return { ok: false, error: 'This file is not a report. It does not contain valid JSON.' };
  }
  if (!looksLikeReport(root)) return { ok: false, error: 'This file is not a report saved with the Report export mode.' };
  const messages: ReportMessage[] = [];
  if (Array.isArray(root.messages)) collectArray(root.messages, [], messages);
  return {
    ok: true,
    report: {
      name: typeof root.name === 'string' ? root.name : '',
      messages,
      layers: root.layers.filter(isObject).map((layer, i) => toLayer(layer, String(i))),
    },
  };
}

export function categoryLabel(category: string): string {
  if (CATEGORIES[category]) return CATEGORIES[category].label;
  return category ? segmentLabel(category) : 'Other';
}

export function describeMessage(message: ReportMessage): string {
  if (CATEGORIES[message.category]) return CATEGORIES[message.category].text;
  return message.category ? categoryLabel(message.category) + ' may not be supported.' : 'This item may not be supported.';
}

export function sanitizeFilter(value: unknown): ReportFilter {
  if (!isObject(value)) return DEFAULT_FILTER;
  const renderers = strings(value.renderers);
  const types = strings(value.types);
  return {
    renderers: Array.isArray(value.renderers) ? RENDERERS.map((r) => r.id).filter((id) => renderers.includes(id)) : DEFAULT_FILTER.renderers,
    types: Array.isArray(value.types) ? MESSAGE_TYPES.map((t) => t.id).filter((id) => types.includes(id)) : DEFAULT_FILTER.types,
    hiddenCategories: strings(value.hiddenCategories),
  };
}

export function isDefaultFilter(filter: ReportFilter): boolean {
  return filter.renderers.length === RENDERERS.length && filter.types.length === MESSAGE_TYPES.length && filter.hiddenCategories.length === 0;
}

export function messageShown(message: ReportMessage, filter: ReportFilter): boolean {
  const renderer = message.renderers.length === 0 || message.renderers.some((r) => filter.renderers.includes(r));
  return renderer && filter.types.includes(message.type) && !filter.hiddenCategories.includes(message.category);
}

function messageText(message: ReportMessage): string {
  return [describeMessage(message), categoryLabel(message.category), ...message.where, ...message.items].join('\n').toLowerCase();
}

function filterLayers(layers: ReportLayer[], keep: (m: ReportMessage) => boolean, query: string, parentMatched: boolean): ReportLayer[] {
  const out: ReportLayer[] = [];
  for (const layer of layers) {
    const matched = parentMatched || !query || layer.name.toLowerCase().includes(query);
    const messages = layer.messages.filter((m) => keep(m) && (matched || messageText(m).includes(query)));
    const children = filterLayers(layer.layers, keep, query, matched);
    if (messages.length > 0 || children.length > 0) out.push({ ...layer, messages, layers: children });
  }
  return out;
}

function addCounts(counts: MessageCounts, messages: ReportMessage[]): void {
  for (const m of messages) counts[m.type] += 1;
}

export function countLayers(layers: ReportLayer[], counts: MessageCounts = { error: 0, warning: 0 }): MessageCounts {
  for (const layer of layers) {
    addCounts(counts, layer.messages);
    countLayers(layer.layers, counts);
  }
  return counts;
}

export function countReport(report: Report): MessageCounts {
  const counts = countLayers(report.layers);
  addCounts(counts, report.messages);
  return counts;
}

export function filterReport(report: Report, filter: ReportFilter, query: string): FilteredReport {
  const q = query.trim().toLowerCase();
  const keep = (m: ReportMessage) => messageShown(m, filter);
  const messages = report.messages.filter((m) => keep(m) && (!q || messageText(m).includes(q)));
  const layers = filterLayers(report.layers, keep, q, false);
  const all = countReport(report);
  return { messages, layers, counts: countReport({ name: report.name, messages, layers }), total: all.error + all.warning };
}

export function reportCategories(report: Report): CategoryCount[] {
  const counts = new Map<string, number>();
  const visit = (messages: ReportMessage[]) => {
    for (const m of messages) counts.set(m.category, (counts.get(m.category) ?? 0) + 1);
  };
  const walk = (layers: ReportLayer[]) => {
    for (const layer of layers) {
      visit(layer.messages);
      walk(layer.layers);
    }
  };
  visit(report.messages);
  walk(report.layers);
  return [...counts.entries()].map(([id, count]) => ({ id, label: categoryLabel(id), count })).sort((a, b) => a.label.localeCompare(b.label));
}
