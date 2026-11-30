import { useEffect, useRef, useState } from 'react';
import type { ImportResult } from '../../shared/bridge';
import { compMeta, plural, someNames } from '../../core/format';
import { checkFolder, importChecked, prepareImport, type PreparedImport } from '../flows';
import { errorMessage, isCancel, useConnection, useMenu } from '../hooks';
import { useServices } from '../services';
import { ImportPicker, type PickedVersion } from './ImportPicker';

interface Line {
  at: Date;
  text: string;
  kind: 'info' | 'warn' | 'error';
}

interface Work {
  fraction: number | null;
  cancel: () => void;
}

const time = (d: Date) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

// The old importer's screen: two buttons, a line about what is open, and a log of what the import did.
export function ImportView({ visible }: { visible: boolean }) {
  const services = useServices();
  const { history, files, host } = services;
  const connection = useConnection();
  const [picking, setPicking] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [status, setStatus] = useState<{ title: string; path?: string }>({ title: 'No project imported yet.' });
  const [work, setWork] = useState<Work | null>(null);
  const [result, setResult] = useState<(ImportResult & { name: string }) | null>(null);
  const [removed, setRemoved] = useState(false);
  const [over, setOver] = useState(false);
  const [menuOpen, setMenuOpen, menuRoot] = useMenu<HTMLDivElement>();
  const logEnd = useRef<HTMLDivElement>(null);
  const progressLine = useRef<number | null>(null);
  const building = useRef(false);

  const signedIn = connection.status === 'signedIn';

  const log = (text: string, kind: Line['kind'] = 'info') => setLines((prev) => [...prev, { at: new Date(), text, kind }]);

  useEffect(() => {
    logEnd.current?.scrollIntoView({ block: 'end' });
  }, [lines]);

  useEffect(() => {
    services.onImportProgress((p) => {
      // After Effects delivers progress events asynchronously, so the last ones can arrive after the import has returned.
      if (!building.current) return;
      setWork((w) => w && { ...w, fraction: p.done / Math.max(1, p.total) });
      const text = 'Building layer ' + p.done + ' of ' + p.total + (p.layer ? ': ' + p.layer : '');
      setLines((prev) => {
        if (progressLine.current !== null && progressLine.current === prev.length - 1) {
          return [...prev.slice(0, -1), { at: new Date(), text, kind: 'info' }];
        }
        progressLine.current = prev.length;
        return [...prev, { at: new Date(), text, kind: 'info' }];
      });
    });
  }, [services]);

  const projectFolder = async (): Promise<string | null> => {
    try {
      return (await host.compositions()).projectFolder;
    } catch {
      return null;
    }
  };

  const describe = (prepared: PreparedImport) => {
    const { check, missingFonts } = prepared;
    log('data.json · ' + compMeta(check) + ' · ' + plural(check.layers.total, 'layer', 'layers'));
    if (check.files.length) {
      log(
        check.missingFiles.length
          ? check.missingFiles.length +
              ' of ' +
              plural(check.files.length, 'file', 'files') +
              ' missing: ' +
              someNames(check.missingFiles.map((f) => f.name))
          : plural(check.files.length, 'image or video', 'images and videos') + ' found',
        check.missingFiles.length ? 'error' : 'info',
      );
    }
    for (const font of missingFonts) log('Font "' + font + '" is not installed: its text gets a substitute font', 'warn');
  };

  const build = async (prepared: PreparedImport, origin: PickedVersion | null) => {
    const cancel = files.cancelFile();
    setWork({ fraction: 0, cancel: () => cancel.trigger() });
    progressLine.current = null;
    log('Building the composition…');
    building.current = true;
    const done = await importChecked(services, prepared, cancel, !!services.store.get('verboseLog', false));
    building.current = false;
    cancel.remove();
    progressLine.current = null;
    for (const note of done.notes ?? []) log((note.layer ? note.layer + ': ' : '') + note.message, note.severity === 'error' ? 'error' : 'warn');
    if (done.cancelled) log('Import cancelled; nothing was kept.', 'warn');
    else if (done.ok)
      log('Imported ' + done.name + ' (' + plural(done.layers || 0, 'layer', 'layers') + ', ' + Number(done.seconds || 0).toFixed(1) + ' s)');
    else log(done.outcome || 'Import failed.', 'error');
    if (done.ok && done.compId !== null && origin) {
      try {
        history.setLink(await host.compositions(), done.compId, {
          projectId: origin.project.id,
          projectName: origin.project.name,
          variation: origin.variation,
          versionId: origin.version.id,
          workspaceId: connection.status === 'signedIn' ? connection.identity.workspaceId : '',
        });
        log('Linked to ' + origin.project.name + ' in Blitframe: exporting this composition updates that project.', 'info');
      } catch {
        // the link only saves picking the project again on export
      }
    }
    setResult(done);
    setWork(null);
  };

  const start = () => {
    setLines([]);
    setResult(null);
    setRemoved(false);
  };

  const openLocal = async (source: string) => {
    start();
    setStatus({ title: 'Reading', path: source });
    log((/\.zip$/i.test(source) ? 'Unpacking ' : 'Reading ') + source);
    setWork({ fraction: null, cancel: () => undefined });
    try {
      const prepared = await prepareImport(services, source, await projectFolder());
      history.remember(prepared.check.name, source);
      setStatus({ title: prepared.check.name, path: source });
      describe(prepared);
      await build(prepared, null);
    } catch (err) {
      log(errorMessage(err), 'error');
      setWork(null);
    }
  };

  const openBlitframe = async (picked: PickedVersion) => {
    setPicking(false);
    start();
    setStatus({ title: picked.project.name + ' · version ' + picked.version.number + ' · from Blitframe' });
    const controller = new AbortController();
    setWork({ fraction: null, cancel: () => controller.abort() });
    log('Downloading ' + picked.project.name + ', version ' + picked.version.number + '…');
    try {
      const target = files.importFolder(await projectFolder(), picked.project.name);
      const folder = await services.blitframe.fetch(picked.version.id, target, {
        signal: controller.signal,
        onProgress: (p) => setWork((w) => w && { ...w, fraction: p.fraction }),
      });
      const prepared = await checkFolder(services, folder, folder);
      history.remember(prepared.check.name, folder);
      describe(prepared);
      await build(prepared, picked);
    } catch (err) {
      log(isCancel(err) ? 'Cancelled.' : errorMessage(err), isCancel(err) ? 'warn' : 'error');
      setWork(null);
    }
  };

  const choose = (zip: boolean) => {
    setMenuOpen(false);
    const last = services.store.get('lastImportFolder', '');
    const picked = zip
      ? services.chooseFile('Choose a Blitframe project ZIP', last, ['zip'])
      : services.chooseFolder('Choose a Blitframe project folder', last);
    if (picked) {
      services.store.set('lastImportFolder', files.dirname(picked));
      void openLocal(picked);
    }
  };

  const remove = async () => {
    if (result?.folderId === null || result?.folderId === undefined) return;
    try {
      const gone = await host.removeImport(result.folderId);
      log(gone ? 'Removed ' + result.name + ' and everything the import added.' : 'It was already gone from the project.');
      setRemoved(true);
    } catch (err) {
      log(errorMessage(err), 'error');
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setOver(false);
    const file = e.dataTransfer.files[0] as File & { path?: string };
    // Dropped files carry their path in After Effects' browser; a plain browser gives none, so a drop there does nothing.
    if (file?.path && !work) void openLocal(file.path);
  };

  if (picking && signedIn) {
    return (
      <section className="view" role="tabpanel" id="view-import" aria-labelledby="tab-import" hidden={!visible}>
        <ImportPicker workspace={connection.identity.workspaceName} onPick={(p) => void openBlitframe(p)} onCancel={() => setPicking(false)} />
      </section>
    );
  }

  const opened = !!result?.ok && result.compId !== null && !removed;
  return (
    <section
      className="view"
      role="tabpanel"
      id="view-import"
      aria-labelledby="tab-import"
      hidden={!visible}
      onDragEnter={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false);
      }}
      onDrop={onDrop}
    >
      <div className="import-actions">
        <button
          className="primary"
          disabled={!!work || connection.status === 'connecting'}
          onClick={() => (signedIn ? setPicking(true) : void services.connection.connect())}
          data-import-blitframe
        >
          {signedIn ? 'Import from Blitframe' : connection.status === 'connecting' ? 'Signing in…' : 'Connect to Blitframe'}
        </button>
        <div className="menu-anchor" ref={menuRoot}>
          <button disabled={!!work} aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)} data-import-local>
            Import from folder or ZIP
          </button>
          {menuOpen && (
            <div className="menu down" role="menu">
              <button role="menuitem" onClick={() => choose(false)} data-import-folder>
                Project folder… <span className="version">with data.json</span>
              </button>
              <button role="menuitem" onClick={() => choose(true)} data-import-zip>
                Project ZIP… <span className="version">.zip</span>
              </button>
            </div>
          )}
        </div>
      </div>
      <p className="import-status" title={status.path ? status.title + '\n' + status.path : status.title}>
        <span className="ellipsis">{status.title}</span>
        {status.path && <span aria-hidden="true">·</span>}
        {status.path && (
          <span className="tail">
            <bdi dir="ltr">{status.path}</bdi>
          </span>
        )}
      </p>
      <div className={'log' + (over ? ' drop-over' : '')} role="log" aria-live="polite" data-import-log>
        {lines.length === 0 && <span className="faint">Pick a project above, or drop a project folder or ZIP here.</span>}
        {lines.map((l, i) => (
          <div key={i} className={l.kind === 'info' ? undefined : l.kind}>
            {'[' + time(l.at) + '] ' + l.text}
          </div>
        ))}
        <div ref={logEnd} />
      </div>
      <div className="import-foot">
        {work ? (
          <>
            <div className={'meter' + (work.fraction === null ? ' busy' : '')}>
              <span style={work.fraction === null ? undefined : { width: Math.round(work.fraction * 100) + '%' }} />
            </div>
            <button onClick={work.cancel} data-import-cancel>
              Cancel
            </button>
          </>
        ) : (
          <>
            <button disabled={!opened} onClick={() => result?.compId != null && void host.openComposition(result.compId)} data-open-composition>
              Open composition
            </button>
            <button disabled={!opened || result?.folderId == null} onClick={() => void remove()} data-remove-import>
              Remove from project
            </button>
            <span className="spacer" />
            {lines.length > 0 && (
              <button
                className="link quiet"
                onClick={() => services.copyText(lines.map((l) => '[' + time(l.at) + '] ' + l.text).join('\n'))}
                data-copy-log
              >
                Copy log
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
}
