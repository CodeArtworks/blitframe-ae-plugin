export type Severity = 'error' | 'warning' | 'info';

export interface Finding {
  severity: Severity;
  message: string;
  comp?: string;
  layer?: string;
  layerIndex?: number;
  property?: string;
}

export interface FindingGroup {
  comp?: string;
  layer?: string;
  layerIndex?: number;
  items: Finding[];
}

const ORDER: Record<Severity, number> = { error: 0, warning: 1, info: 2 };

export function countBySeverity(items: Finding[]): Record<Severity, number> {
  const counts: Record<Severity, number> = { error: 0, warning: 0, info: 0 };
  for (const f of items) counts[f.severity] += 1;
  return counts;
}

// Grouped by layer, so a long list reads as "what is wrong with which layer"; groups with errors come first.
export function groupFindings(items: Finding[]): FindingGroup[] {
  const groups = new Map<string, FindingGroup>();
  for (const f of items) {
    const key = (f.comp ?? '') + '\u0000' + (f.layer ?? '');
    let group = groups.get(key);
    if (!group) {
      group = { comp: f.comp, layer: f.layer, layerIndex: f.layerIndex, items: [] };
      groups.set(key, group);
    }
    group.items.push(f);
  }
  const worst = (g: FindingGroup) => Math.min(...g.items.map((i) => ORDER[i.severity]));
  return [...groups.values()].sort((a, b) => worst(a) - worst(b));
}
