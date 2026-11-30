import { countLayers, describeMessage, RENDERERS, type ReportLayer, type ReportMessage } from '../../core/reports/report';

const INDENT = 16;

function TypeIcon({ type }: { type: ReportMessage['type'] }) {
  return (
    <svg className="rp-ico" viewBox="0 0 14 14" aria-hidden="true">
      <path d={type === 'error' ? 'M12.5 7a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0M5 5l4 4M9 5l-4 4' : 'M7 1.8 12.6 11.8H1.4zM7 5.8v3M7 10.4v.1'} />
    </svg>
  );
}

function MessageRow({ message, depth }: { message: ReportMessage; depth: number }) {
  return (
    <li className={'rp-msg rp-' + message.type} style={{ paddingLeft: 26 + depth * INDENT }}>
      <span className="rp-type">
        <TypeIcon type={message.type} />
        {message.type === 'error' ? 'Error' : 'Warning'}
      </span>
      <span className={'rp-where' + (message.where.length ? '' : ' rp-quiet')}>{message.where.length ? message.where.join(' › ') : 'Layer'}</span>
      <span className="rp-text">
        {describeMessage(message)}
        {message.items.length > 0 && <span className="rp-items">{message.items.join(', ')}</span>}
      </span>
      <span className="rp-renderers">
        {message.renderers.length === 0 ? (
          <span className="rp-quiet">All</span>
        ) : (
          RENDERERS.filter((r) => message.renderers.includes(r.id)).map((r) => (
            <span key={r.id} className="rp-chip">
              {r.label}
            </span>
          ))
        )}
      </span>
    </li>
  );
}

export function ReportMessages({ messages, depth }: { messages: ReportMessage[]; depth: number }) {
  return (
    <ul className="rp-msgs">
      {messages.map((m, i) => (
        <MessageRow key={i} message={m} depth={depth} />
      ))}
    </ul>
  );
}

function LayerGroup({
  layer,
  depth,
  collapsed,
  onToggle,
}: {
  layer: ReportLayer;
  depth: number;
  collapsed: ReadonlySet<string>;
  onToggle: (key: string) => void;
}) {
  const open = !collapsed.has(layer.key);
  const counts = countLayers([layer]);
  return (
    <li className="rp-layer">
      <button className="rp-layer-head" style={{ paddingLeft: 8 + depth * INDENT }} aria-expanded={open} onClick={() => onToggle(layer.key)}>
        <svg className={'rp-ico rp-chevron' + (open ? ' rp-open' : '')} viewBox="0 0 14 14" aria-hidden="true">
          <path d="M5.5 3.5 9 7l-3.5 3.5" />
        </svg>
        {layer.index !== null && <span className="rp-index">{layer.index}</span>}
        <span className="rp-name">{layer.name || 'Unnamed layer'}</span>
        {layer.kind && <span className="rp-kind">{layer.kind}</span>}
        <span className="rp-layer-counts">
          {counts.error > 0 && (
            <span className="rp-c-error" title={counts.error + (counts.error === 1 ? ' error' : ' errors')}>
              <TypeIcon type="error" />
              {counts.error}
            </span>
          )}
          {counts.warning > 0 && (
            <span className="rp-c-warning" title={counts.warning + (counts.warning === 1 ? ' warning' : ' warnings')}>
              <TypeIcon type="warning" />
              {counts.warning}
            </span>
          )}
        </span>
      </button>
      {open && layer.messages.length > 0 && <ReportMessages messages={layer.messages} depth={depth} />}
      {open && layer.layers.length > 0 && <ReportLayers layers={layer.layers} depth={depth + 1} collapsed={collapsed} onToggle={onToggle} />}
    </li>
  );
}

export function ReportLayers({
  layers,
  depth,
  collapsed,
  onToggle,
}: {
  layers: ReportLayer[];
  depth: number;
  collapsed: ReadonlySet<string>;
  onToggle: (key: string) => void;
}) {
  return (
    <ul className="rp-layers">
      {layers.map((layer) => (
        <LayerGroup key={layer.key} layer={layer} depth={depth} collapsed={collapsed} onToggle={onToggle} />
      ))}
    </ul>
  );
}
