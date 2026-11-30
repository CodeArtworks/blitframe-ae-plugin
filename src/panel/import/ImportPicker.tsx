import { useEffect, useRef, useState } from 'react';
import type { Project, Variation, Version } from '../../core/blitframe/types';
import { ago } from '../../core/format';
import { Highlight } from '../components/Highlight';
import { Icon } from '../components/Icon';
import { errorMessage, isCancel } from '../hooks';
import { useServices } from '../services';

export interface PickedVersion {
  project: Project;
  variation: string;
  version: Version;
}

// Import from Blitframe: the workspace's projects, newest first and searchable; the picked one offers its variations and versions.
export function ImportPicker({ workspace, onPick, onCancel }: { workspace: string; onPick: (picked: PickedVersion) => void; onCancel: () => void }) {
  const { blitframe } = useServices();
  const [query, setQuery] = useState('');
  const [projects, setProjects] = useState<Project[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [variations, setVariations] = useState<Variation[] | null>(null);
  const [variation, setVariation] = useState('main');
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [versionId, setVersionId] = useState('');
  const latest = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        setLoading(true);
        blitframe
          .listProjects({ q: query.trim() || undefined }, controller.signal)
          .then((page) => {
            setProjects(page.items);
            setNext(page.next);
            setError(null);
          })
          .catch((err) => {
            if (!isCancel(err)) setError(errorMessage(err));
          })
          .finally(() => setLoading(false));
      },
      query ? 250 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [blitframe, query]);

  const loadVersions = async (p: Project, name: string, signal: AbortSignal) => {
    setVersions(null);
    setVersionId('');
    const list = await blitframe.listVersions(p.id, name, signal);
    setVersions(list);
    setVersionId(list[0]?.id ?? '');
  };

  const choose = async (p: Project) => {
    if (project?.id === p.id) return;
    latest.current?.abort();
    const controller = new AbortController();
    latest.current = controller;
    setProject(p);
    setVariations(null);
    setVersions(null);
    setVariation('main');
    try {
      const list = await blitframe.listVariations(p.id, controller.signal);
      setVariations(list);
      const first = list.find((v) => v.name === 'main')?.name ?? list[0]?.name ?? 'main';
      setVariation(first);
      await loadVersions(p, first, controller.signal);
    } catch (err) {
      if (!isCancel(err)) setError(errorMessage(err));
    }
  };

  const changeVariation = async (name: string) => {
    if (!project) return;
    latest.current?.abort();
    const controller = new AbortController();
    latest.current = controller;
    setVariation(name);
    try {
      await loadVersions(project, name, controller.signal);
    } catch (err) {
      if (!isCancel(err)) setError(errorMessage(err));
    }
  };

  const loadMore = async () => {
    if (!next) return;
    setLoading(true);
    try {
      const page = await blitframe.listProjects({ q: query.trim() || undefined, before: next });
      setProjects((prev) => [...prev, ...page.items]);
      setNext(page.next);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const version = versions?.find((v) => v.id === versionId) ?? null;
  const label = (v: Version, i: number) => 'Version ' + v.number + (i === 0 ? ' (latest)' : '');

  return (
    <section className="view" data-import-picker>
      <div className="screen-head">
        <h2>Import from Blitframe</h2>
        <span className="muted ellipsis" title={workspace}>
          {workspace + (loading ? '' : ' · ' + projects.length + (next ? '+' : '') + ' projects')}
        </span>
      </div>
      <div className="pick-head">
        <div className="searchfield">
          <Icon name="search" />
          <input type="search" placeholder="Search projects" aria-label="Search projects" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <span className="colhead">Created</span>
        <span className="colhead">Version</span>
      </div>
      <div className="pick-list">
        {error && <p className="sev-error">{error}</p>}
        {!loading && !error && projects.length === 0 && (
          <div className="empty">
            <strong>{query.trim() ? 'No project matches "' + query.trim() + '"' : 'No projects yet'}</strong>
            <span>{query.trim() ? 'Try another name.' : 'Export a composition to Blitframe first.'}</span>
          </div>
        )}
        {projects.length > 0 && (
          <div className="box">
            {projects.map((p) => {
              const on = project?.id === p.id;
              return (
                <label className={'pick-row' + (on ? ' picked' : '')} key={p.id} data-pick-project={p.id}>
                  <input type="radio" name="import-project" checked={on} onChange={() => void choose(p)} />
                  <strong title={p.name}>
                    <Highlight text={p.name} query={query} />
                  </strong>
                  <span className="updated muted">{ago(Date.parse(p.createdAt))}</span>
                  <span className="pick-version">
                    {on && variations && variations.length > 1 && (
                      <select value={variation} aria-label="Variation" onChange={(e) => void changeVariation(e.target.value)}>
                        {variations.map((v) => (
                          <option key={v.name} value={v.name}>
                            {v.name}
                          </option>
                        ))}
                      </select>
                    )}
                    {on && versions === null && <span className="muted">Loading…</span>}
                    {on && versions !== null && versions.length === 0 && <span className="muted">No versions yet</span>}
                    {on && versions !== null && versions.length > 0 && (
                      <select value={versionId} aria-label="Version" onChange={(e) => setVersionId(e.target.value)}>
                        {versions.map((v, i) => (
                          <option key={v.id} value={v.id}>
                            {label(v, i)}
                          </option>
                        ))}
                      </select>
                    )}
                    {!on && !p.headVersionId && <span className="muted">No versions yet</span>}
                  </span>
                </label>
              );
            })}
          </div>
        )}
        {next && (
          <p className="muted">
            <button className="link" disabled={loading} onClick={() => void loadMore()}>
              Show more projects
            </button>
          </p>
        )}
      </div>
      <div className="footer">
        <span className="muted ellipsis" title={project && version ? project.name + ' · version ' + version.number : undefined}>
          {project && version ? project.name + ' · version ' + version.number : 'Pick a project and a version'}
        </span>
        <span className="spacer" />
        <button onClick={onCancel}>Cancel</button>
        <button
          className="primary"
          disabled={!project || !version}
          onClick={() => project && version && onPick({ project, variation, version })}
          data-picker-import
        >
          Import
        </button>
      </div>
    </section>
  );
}
