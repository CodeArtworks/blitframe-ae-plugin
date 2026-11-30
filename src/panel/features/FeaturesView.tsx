import { PLATFORMS, lookupSupport, type SupportLevel, type SupportNote } from '../../core/features/support';
import './features.css';

type SelectedProperty = { matchName: string; name: string };

const LEVEL_TEXT: Record<SupportLevel, string> = {
  supported: 'Supported',
  partial: 'Partial',
  unsupported: 'Not supported',
  unknown: 'No data',
};

const LEVEL_ICON: Record<SupportLevel, string> = {
  supported: 'M4.5 7.2 6.3 9l3.2-3.6M12.5 7a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0',
  partial: 'M7 1.8 12.6 11.8H1.4zM7 5.8v3M7 10.4v.1',
  unsupported: 'M12.5 7a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0M5 5l4 4M9 5l-4 4',
  unknown: 'M4.5 7h5',
};

function uniqueByMatchName(properties: SelectedProperty[]) {
  const byMatchName = new Map<string, SelectedProperty>();
  for (const p of properties) if (!byMatchName.has(p.matchName)) byMatchName.set(p.matchName, p);
  return [...byMatchName.values()];
}

function Status({ level }: { level: SupportLevel }) {
  return (
    <span className={'ft-status ft-' + level}>
      <svg className="ft-ico" viewBox="0 0 14 14" aria-hidden="true">
        <path d={LEVEL_ICON[level]} />
      </svg>
      <span className="ft-status-text">{LEVEL_TEXT[level]}</span>
    </span>
  );
}

function noteLabel({ platforms }: SupportNote) {
  if (!platforms || platforms.length === PLATFORMS.length) return '';
  return PLATFORMS.filter((p) => platforms.includes(p.id))
    .map((p) => p.label)
    .join(', ');
}

function FeatureRow({ property }: { property: SelectedProperty }) {
  const support = lookupSupport(property.matchName);
  return (
    <li className="ft-row" data-match-name={property.matchName}>
      <span className="ft-name" title={property.matchName}>
        {property.name || property.matchName}
      </span>
      {support ? (
        PLATFORMS.map((p) => (
          <span key={p.id} className="ft-cell">
            <span className="ft-label">{p.label}</span>
            <Status level={support.levels[p.id]} />
          </span>
        ))
      ) : (
        <span className="ft-missing">No information about this property</span>
      )}
      {support && support.notes.length > 0 && (
        <span className="ft-notes">
          {support.notes.map((note) => {
            const label = noteLabel(note);
            return (
              <span key={label + note.text} className="ft-note">
                {label && <strong>{label + ': '}</strong>}
                {note.text}
              </span>
            );
          })}
        </span>
      )}
    </li>
  );
}

export function FeaturesView({ properties }: { properties: SelectedProperty[] | null }) {
  const selected = uniqueByMatchName(properties ?? []);
  if (!selected.length) {
    return (
      <div className="ft-view">
        <div className="ft-empty">
          <strong>Select one or more properties</strong>
          <span>Select properties in your composition to see whether they are supported.</span>
        </div>
      </div>
    );
  }
  return (
    <div className="ft-view">
      <div className="ft-scroll">
        <div className="ft-box">
          <div className="ft-row ft-head" aria-hidden="true">
            <span>Property</span>
            {PLATFORMS.map((p) => (
              <span key={p.id} className={p.id === 'ios' ? 'ft-keep-case' : undefined}>
                {p.label}
              </span>
            ))}
          </div>
          <ul className="ft-list" aria-label="Support for the selected properties">
            {selected.map((p) => (
              <FeatureRow key={p.matchName} property={p} />
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
