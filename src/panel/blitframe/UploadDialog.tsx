import { useEffect, useState } from 'react';
import type { BlitframeLink } from '../../core/history';
import type { CompositionInfo } from '../../shared/bridge';
import type { Link } from '../export/useExports';
import { Icon } from '../components/Icon';
import { useServices } from '../services';
import { Pager, useCursorPage, useLocalPage } from '../components/Paging';
import type { AdRef } from './chats';

// Which composition goes to Blitframe, and where: a new ad, or the next version of the composition it came from or of the composition open in the tab.
export function UploadDialog({
  comps,
  activeId,
  linkOf,
  openAd,
  onSend,
  onClose,
}: {
  comps: CompositionInfo[];
  activeId: number | null;
  linkOf: (c: CompositionInfo) => BlitframeLink | null;
  openAd: AdRef | null;
  onSend: (comp: CompositionInfo, to: Link) => void;
  onClose: () => void;
}) {
  const [compId, setCompId] = useState<number | null>(() => activeId ?? comps.find((c) => !c.nested)?.id ?? comps[0]?.id ?? null);
  const [allComps, setAllComps] = useState(false);
  const nested = comps.filter((c) => c.nested && c.id !== compId).length;
  const [filter, setFilter] = useState('');
  const text = filter.trim().toLowerCase();
  const matchesFilter = (c: CompositionInfo) => c.name.toLowerCase().includes(text) || c.folder.toLowerCase().includes(text);
  const shown = text ? comps.filter(matchesFilter) : allComps ? comps : comps.filter((c) => !c.nested || c.id === compId);
  const local = useLocalPage(
    shown,
    text + '/' + allComps,
    50,
    shown.findIndex((c) => c.id === compId),
  );
  const comp = comps.find((c) => c.id === compId) ?? null;
  const link = comp ? linkOf(comp) : null;
  const { blitframe } = useServices();
  const [name, setName] = useState(comp?.name ?? '');
  const [selection, setSelection] = useState<string | null>(null);
  const query = !link && !openAd ? comp?.name.trim() : undefined;
  const lookup = useCursorPage(query || null, (before, signal) => blitframe.listProjects({ q: query, exact: true, before, limit: 20 }, signal), 120);
  const matches = lookup.page?.items.filter((p) => p.name === query) ?? [];
  // An older API may ignore exact. Never guess the upload target from a partial page.
  const ambiguous = matches.length > 1 || lookup.controls.index > 0 || !!lookup.page?.next;
  const choices: AdRef[] = matches.map((p) => ({ projectId: p.id, name: p.name, variation: 'main' }));
  if (link) choices.push({ projectId: link.projectId, name: link.projectName, variation: link.variation });
  if (openAd && (link?.projectId !== openAd.projectId || link.variation !== openAd.variation)) choices.push(openAd);
  const idOf = (choice: AdRef) => choice.projectId + '/' + choice.variation;
  const target = selection ?? (ambiguous ? '' : choices.length ? idOf(choices[0]) : 'new');
  const picked = choices.find((choice) => idOf(choice) === target);
  const valid =
    comp &&
    name.trim() &&
    name.trim().length <= 200 &&
    !/\p{Cc}/u.test(name) &&
    (picked || target === 'new') &&
    local.items.includes(comp) &&
    (!query || !!lookup.page);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const choose = (c: CompositionInfo) => {
    setCompId(c.id);
    if (c.id !== compId) {
      setName(c.name);
      setSelection(null);
    }
  };

  const send = () => {
    if (!comp || !valid) return;
    onSend(
      comp,
      picked
        ? { kind: 'existing', versionName: name.trim(), projectId: picked.projectId, projectName: picked.name, variation: picked.variation }
        : { kind: 'new', versionName: name.trim(), name: comp.name },
    );
  };

  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="dialog upload-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="From Composition"
        onKeyDown={(e) => {
          if (
            e.key !== 'Enter' ||
            e.nativeEvent.isComposing ||
            (e.target as HTMLElement).closest('.dialog-head, .dialog-foot, select, input[type=search], .pager, .upload-nested')
          )
            return;
          e.preventDefault();
          send();
        }}
        data-upload-dialog
        data-upload-target={picked?.projectId ?? 'new'}
      >
        <div className="dialog-head">
          <h2>From Composition</h2>
          <button className="icon" aria-label="Close" onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>
        {comps.length > 0 ? (
          <input type="search" placeholder="Search" aria-label="Search compositions" value={filter} onChange={(e) => setFilter(e.target.value)} />
        ) : (
          <p className="colhead">Select a composition</p>
        )}
        <div className="upload-comps" key={text + '/' + local.controls.index} role="radiogroup" aria-label="Composition">
          {comps.length === 0 && <p className="faint">Open a project with a composition in After Effects.</p>}
          {text && !shown.length && <p className="muted">No matching compositions</p>}
          {local.items.map((c) => {
            const l = linkOf(c);
            return (
              <button
                key={c.id}
                role="radio"
                aria-checked={c.id === compId}
                className={c.id === compId ? 'picked' : undefined}
                onClick={() => choose(c)}
                data-upload-comp={c.id}
              >
                <span className="ellipsis" title={c.name}>
                  {c.name}
                </span>
                <span className="muted ellipsis" title={c.width + '×' + c.height + (l ? ' · from ' + l.projectName : '')}>
                  {c.width}×{c.height}
                  {c.id === activeId ? ' · open' : ''}
                  {l ? ' · from ' + l.projectName : ''}
                </span>
              </button>
            );
          })}
          {!text && nested > 0 && (
            <button className="link upload-nested" onClick={() => setAllComps(!allComps)} data-upload-nested>
              {allComps ? 'Hide nested compositions' : 'Show nested compositions (' + nested + ')'}
            </button>
          )}
        </div>
        <Pager controls={local.controls} label="local compositions" />
        {(choices.length > 0 || ambiguous) && (
          <label className="upload-field">
            Upload to
            <select aria-label="Upload to" value={target} onChange={(e) => setSelection(e.target.value)}>
              {!target && <option value="">Choose a composition</option>}
              {choices.map((a, i) => (
                <option key={idOf(a)} value={idOf(a)}>
                  {a.name}
                  {matches[i] ? ' · ' + new Date(matches[i].createdAt).toLocaleString() + ' · ' + a.projectId.slice(0, 8) : ' · ' + a.variation}
                </option>
              ))}
              <option value="new">New composition</option>
            </select>
          </label>
        )}
        <Pager
          controls={{
            ...lookup.controls,
            move: (direction) => {
              setSelection(null);
              lookup.controls.move(direction);
            },
          }}
          label="upload destinations"
        />
        <label className="upload-field">
          Version Name
          <input
            type="text"
            autoFocus
            value={name}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setName(e.target.value)}
            maxLength={200}
            data-version-name
          />
        </label>
        {lookup.error && (
          <p className="error">
            {lookup.error}{' '}
            <button className="link" onClick={lookup.retry}>
              Retry
            </button>
          </p>
        )}
        <div className="dialog-foot">
          <button onClick={onClose}>Cancel</button>
          <button className="primary" disabled={!valid} onClick={send} data-upload-send>
            {query && !lookup.page && !lookup.error ? 'Checking…' : 'Upload'}
          </button>
        </div>
      </div>
    </div>
  );
}
