import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Project } from '../../core/blitframe/types';
import { ago } from '../../core/format';
import { Icon } from '../components/Icon';
import { errorMessage, useMenu } from '../hooks';
import { useServices } from '../services';

const COLUMN = 180;
const GAP = 12;
// Height over width of an ad's card picture: the composition's own shape, kept between a wide banner and a 9:16 story.
const shapeOf = (p: { width?: number | null; height?: number | null }) =>
  p.width && p.height ? Math.min(16 / 9, Math.max(0.3, p.height / p.width)) : 9 / 16;

export interface AdState {
  working: boolean;
  ready: number | null;
  uploading: string | null;
}

// The workspace's ads, newest first, with what is going on in each: an agent working, a version that finished while the person was
// elsewhere, an upload.
export function AdsHome({
  tick,
  stateOf,
  inAfterEffects,
  newUpload,
  creating,
  onOpen,
  onNew,
  onUpload,
  onRename,
  onDuplicate,
  onDelete,
}: {
  tick: number;
  stateOf: (projectId: string) => AdState;
  inAfterEffects: Set<string>;
  newUpload: { name: string; text: string } | null;
  creating: boolean;
  onOpen: (p: Project) => void;
  onNew: () => void;
  onUpload: () => void;
  onRename: (p: Project, name: string) => Promise<void>;
  onDuplicate: (p: Project) => void;
  onDelete: (p: Project) => void;
}) {
  const { blitframe } = useServices();
  const [query, setQuery] = useState('');
  const [ads, setAds] = useState<{ q: string; list: Project[]; next: string | null } | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [menuOpen, setMenuOpen, menuRoot] = useMenu<HTMLDivElement>();
  const [renaming, setRenaming] = useState<string | null>(null);
  const shownMenu = menuOpen ? menuFor : null;
  const pick = (then: () => void) => () => {
    setMenuOpen(false);
    then();
  };

  useEffect(() => {
    const controller = new AbortController();
    const q = query.trim();
    const timer = setTimeout(() => {
      blitframe
        .listProjects({ q: q || undefined }, controller.signal)
        .then((page) => {
          setAds({ q, list: page.items, next: page.next });
          setError(null);
        })
        .catch((err) => !controller.signal.aborted && setError(errorMessage(err)));
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, tick, blitframe]);

  const list = ads?.list ?? null;

  const loadMore = async () => {
    if (!ads?.next) return;
    const from = ads;
    setMore(true);
    try {
      const page = await blitframe.listProjects({ q: from.q || undefined, before: from.next });
      setAds((now) => (now === from ? { ...from, list: [...from.list, ...page.items], next: page.next } : now));
    } catch (err) {
      setError(errorMessage(err));
    }
    setMore(false);
  };
  const grid = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(1);
  useEffect(() => {
    const el = grid.current;
    if (!el) return;
    const observer = new ResizeObserver(([e]) => setColumns(Math.max(1, Math.floor((e.contentRect.width + GAP) / (COLUMN + GAP)))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const card = (p: Project) => {
    const s = stateOf(p.id);
    const sub = s.uploading
      ? s.uploading
      : s.working
        ? 'Working…'
        : s.ready
          ? 'Version ' + s.ready + ' ready'
          : p.headVersionId
            ? 'Made ' + ago(Date.parse(p.createdAt))
            : 'No versions yet';
    return (
      <div
        key={p.id}
        className="ad-card"
        onClick={() => renaming !== p.id && onOpen(p)}
        ref={shownMenu === p.id ? menuRoot : undefined}
        data-ad-card={p.id}
      >
        <span className="ad-thumb" style={{ aspectRatio: String(1 / shapeOf(p)) }}>
          {p.thumbnailUrl ? (
            <img src={p.thumbnailUrl} alt="" />
          ) : (
            <span className="no-thumb" data-no-thumb>
              <Icon name="film" />
              No thumbnail
            </span>
          )}
          {inAfterEffects.has(p.id) && <span className="v-tag here">In After Effects</span>}
        </span>
        <div className="ad-row">
          {renaming === p.id ? (
            <input
              className="ad-card-input"
              defaultValue={p.name}
              aria-label="Ad name"
              autoFocus
              onClick={(e) => e.stopPropagation()}
              onFocus={(e) => e.target.select()}
              onBlur={(e) => {
                setRenaming(null);
                const name = e.target.value.trim();
                if (name && name !== p.name) void onRename(p, name);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
                if (e.key === 'Escape') {
                  e.currentTarget.value = p.name;
                  e.currentTarget.blur();
                }
              }}
              data-ad-card-input
            />
          ) : (
            <button className="ad-text" title={p.name} data-ad-card-open>
              <strong className="ellipsis">{p.name}</strong>
              <span className={'ad-sub ellipsis' + (s.ready && !s.working ? ' accent' : ' muted')}>
                {(s.working || s.uploading) && <Icon name="spinner" className="spin" />}
                {s.ready && !s.working && !s.uploading && <span className="dot" />}
                {sub}
              </span>
            </button>
          )}
          <button
            className="icon ad-card-more"
            aria-label={'More for ' + p.name}
            title="Rename, duplicate or delete"
            aria-expanded={shownMenu === p.id}
            onClick={(e) => {
              e.stopPropagation();
              setMenuFor(p.id);
              setMenuOpen(shownMenu !== p.id);
            }}
            data-ad-card-more
          >
            <Icon name="more" />
          </button>
          {shownMenu === p.id && (
            <div className="menu up ad-card-menu" role="menu" onClick={(e) => e.stopPropagation()} data-ad-card-menu>
              <button role="menuitem" onClick={pick(() => setRenaming(p.id))} data-ad-card-rename>
                Rename
              </button>
              {p.headVersionId && (
                <button role="menuitem" onClick={pick(() => onDuplicate(p))} data-ad-card-duplicate>
                  Duplicate
                </button>
              )}
              <hr />
              <button role="menuitem" className="danger-text" onClick={pick(() => onDelete(p))} data-ad-card-delete>
                Delete ad…
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  const cards: { shape: number; node: ReactNode }[] = [];
  if (newUpload)
    cards.push({
      shape: 9 / 16,
      node: (
        <div key="uploading" className="ad-card uploading" data-ad-uploading>
          <span className="ad-thumb">
            <Icon name="spinner" className="spin" />
          </span>
          <span className="ad-text">
            <strong className="ellipsis">{newUpload.name}</strong>
            <span className="muted ellipsis">{newUpload.text}</span>
          </span>
        </div>
      ),
    });
  if (!list && !error)
    for (const i of [0, 1, 2])
      cards.push({
        shape: 9 / 16,
        node: (
          <div key={i} className="ad-card">
            <span className="ad-thumb skeleton" />
            <span className="skeleton ad-card-line" style={{ width: '60%' }} />
          </div>
        ),
      });
  for (const p of list ?? []) cards.push({ shape: shapeOf(p), node: card(p) });

  // Newest first across the top: each card goes to the column that is shortest so far.
  const stacks = Array.from({ length: columns }, () => ({ height: 0, nodes: [] as ReactNode[] }));
  for (const c of cards) {
    const shortest = stacks.reduce((a, b) => (b.height < a.height ? b : a));
    shortest.nodes.push(c.node);
    shortest.height += c.shape + 0.35;
  }

  const none = !!list && list.length === 0 && !newUpload && !ads?.q && !query.trim();
  const actions = (
    <>
      <button onClick={onUpload} data-home-upload>
        <Icon name="arrowUp" />
        <span>Upload from After Effects</span>
      </button>
      <button className="primary" disabled={creating} onClick={onNew} data-home-new>
        <Icon name="plus" />
        <span>{creating ? 'Creating…' : 'New ad'}</span>
      </button>
    </>
  );

  return (
    <div className="home" data-home>
      <div className="home-head">
        <h1>Ads</h1>
        {!none && (
          <>
            <label className="home-search">
              <Icon name="search" />
              <input type="search" placeholder="Search ads" aria-label="Search ads" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
            <div className="home-actions">{actions}</div>
          </>
        )}
      </div>
      {error && <p className="error-text home-note">{error}</p>}
      <div className="home-grid" ref={grid} style={{ gridTemplateColumns: 'repeat(' + columns + ', minmax(0, 1fr))' }} aria-busy={!list}>
        {stacks.map((s, i) => (
          <div key={i} className="home-column">
            {s.nodes}
          </div>
        ))}
      </div>
      {ads?.next && (
        <button className="home-more" disabled={more} onClick={() => void loadMore()} data-home-more>
          {more ? 'Loading…' : 'Show older ads'}
        </button>
      )}
      {none && (
        <div className="home-empty" data-home-empty>
          <span className="home-empty-icon">
            <Icon name="film" />
          </span>
          <h2>No ads yet</h2>
          <p>Upload a composition from After Effects, or describe a new ad to your AI agent.</p>
          <div className="home-actions">{actions}</div>
        </div>
      )}
      {list && list.length === 0 && !newUpload && !none && (
        <div className="home-empty" data-home-empty>
          <span className="home-empty-icon">
            <Icon name="search" />
          </span>
          <h2>No ad matches "{ads?.q || query.trim()}"</h2>
          <button onClick={() => setQuery('')} data-home-clear>
            Clear search
          </button>
        </div>
      )}
    </div>
  );
}
