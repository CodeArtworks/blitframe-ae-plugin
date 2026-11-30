import { useCallback, useEffect, useRef, useState } from 'react';
import type { CompositionInfo, CompositionList, ExporterFont, ExporterSettings } from '../../shared/bridge';
import { ApiError } from '../../core/blitframe/api';
import type { PublishTarget, Published } from '../../core/blitframe/publish';
import { dialogFolder, fileOf, folderOf, jsonName } from '../../core/exporter/destination';
import { plural, safeName } from '../../core/format';
import { compSettings, destinationFor, exportComposition, projectSettings } from '../flows';
import { errorMessage, isCancel, useConnection, usePanelWidth, useStored } from '../hooks';
import { Icon, type IconName } from '../components/Icon';
import { useServices } from '../services';
import { useValidator, type ValidatorSent } from '../validator';
import { CompositionTable } from './CompositionTable';
import { ExportRun, itemFindings, type Run, type RunItem, type Target } from './ExportRun';
import { FontsView } from './FontsView';
import { ProjectSettingsView } from './ProjectSettingsView';
import { SettingsView } from './SettingsView';

type Screen = { kind: 'list' } | { kind: 'settings'; compId: number } | { kind: 'project' } | { kind: 'run' };

interface SaveNotice {
  target: Target;
  gradients: number;
  neverSaved: boolean;
}

interface FontsAsk {
  comp: string;
  fonts: ExporterFont[];
  answer: (fonts: ExporterFont[] | null) => void;
}

type Link = { kind: 'new'; name: string } | { kind: 'existing'; projectId: string; projectName: string; variation: string; versionId: string | null };

const STEP: Record<string, string> = { zipping: 'Packing', uploading: 'Uploading', importing: 'Blitframe is importing it' };

export function ExportView({ visible, onOpenReport }: { visible: boolean; onOpenReport: (path: string) => void }) {
  const services = useServices();
  const { host, history, files } = services;
  const connection = useConnection();
  const validator = useValidator();
  const [project, setProject] = useState<CompositionList | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [screen, setScreen] = useState<Screen>({ kind: 'list' });
  const [run, setRun] = useState<Run | null>(null);
  const [notice, setNotice] = useState<SaveNotice | null>(null);
  const [afterSave, setAfterSave] = useState<Target | null>(null);
  const [clash, setClash] = useState<string | null>(null);
  const [fontLicense, setFontLicense] = useState(false);
  const [fontsAsk, setFontsAsk] = useState<FontsAsk | null>(null);
  const fontEdits = useRef(new Map<string, ExporterFont>());
  const [remembered, setRemembered] = useStored<ExporterSettings | null>('rememberedSettings', null);
  const [, setTick] = useState(0);
  const items = useRef<RunItem[]>([]);
  const abort = useRef<AbortController | null>(null);
  const stop = useRef(false);
  const touched = useRef(false);

  // The toolbar is one row from 640px; narrower, the export buttons and the other three get a row each; below 420px the other three
  // become icon buttons beside the search.
  const width = usePanelWidth();
  const stacked = width < 640;
  const iconTools = width < 420;
  const signedIn = connection.status === 'signedIn';
  const workspaceId = signedIn ? connection.identity.workspaceId : '';
  const running = !!run && !run.finished;

  const refresh = useCallback(async () => {
    if (services.exporter.busy) return;
    try {
      const data = await host.compositions();
      setLoadError(null);
      setProject(data);
      const ids = new Set(data.items.map((c) => c.id));
      // Until a box is ticked by hand, the tick follows the composition that is active in After Effects.
      setPicked((prev) => {
        const kept = new Set([...prev].filter((id) => ids.has(id)));
        if (touched.current) return kept;
        return data.activeId !== null && ids.has(data.activeId) ? new Set([data.activeId]) : new Set();
      });
    } catch (err) {
      setLoadError(errorMessage(err));
    }
  }, [host, services.exporter]);

  useEffect(() => {
    if (!visible) return;
    void refresh();
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [visible, refresh]);

  const comps = project?.items ?? [];
  const targets = comps.filter((c) => picked.has(c.id));

  const pick = (ids: Set<number>) => {
    touched.current = true;
    setPicked(ids);
    setNotice(null);
    setClash(null);
  };

  // Two compositions with the same name get the same default folder; exporting both would leave only the second one's files.
  const findClash = (list: CompositionInfo[]): string | null => {
    const byPath = new Map<string, CompositionInfo[]>();
    for (const comp of list) {
      const dest = destinationFor(services, project, comp);
      if (!dest) continue;
      const key = dest.replace(/\\/g, '/').toLowerCase();
      byPath.set(key, [...(byPath.get(key) ?? []), comp]);
    }
    const same = [...byPath.values()].find((group) => group.length > 1);
    if (!same) return null;
    return (
      plural(same.length, 'selected composition', 'selected compositions') +
      ' named "' +
      same[0].name +
      '" would save to the same file. Choose another folder for one of them.'
    );
  };

  const linkFor = (comp: CompositionInfo): Link => {
    const link = signedIn ? history.link(project, comp.id, workspaceId) : null;
    return link
      ? { kind: 'existing', projectId: link.projectId, projectName: link.projectName, variation: link.variation, versionId: link.versionId }
      : { kind: 'new', name: comp.name };
  };

  // Bodymovin's Save dialog: it opens on the composition's own file, else on the default folder with data.json (or the composition's
  // name), and the folder chosen becomes the starting point for the next composition.
  const chooseDestination = (comp: CompositionInfo): string | null => {
    const settings = projectSettings(services);
    const chosen = history.destination(project, comp.id);
    const start = chosen
      ? folderOf(chosen)
      : (dialogFolder(settings, project?.projectFolder ?? null, services.store.get<string | null>('lastDestinationFolder', null)) ?? files.desktop);
    const picked = services.chooseSaveFile('Choose where to save ' + comp.name, start, chosen ? fileOf(chosen) : jsonName(settings, comp.name));
    if (!picked) return null;
    const path = /\.json$/i.test(picked) ? picked : picked + '.json';
    history.setDestination(project, comp.id, path);
    services.store.set('lastDestinationFolder', folderOf(path));
    setTick((t) => t + 1);
    return path;
  };

  const commit = (patch?: Partial<Run>) => setRun((r) => r && { ...r, ...patch, items: items.current.map((i) => ({ ...i })) });

  const update = (index: number, patch: Partial<RunItem>) => {
    items.current[index] = { ...items.current[index], ...patch };
    commit();
  };

  const showValidator = (target: Target) => {
    const all = items.current.flatMap(itemFindings);
    const sent = items.current.length === 1 ? items.current[0].published : null;
    const link: ValidatorSent | null = target === 'blitframe' && sent ? { projectId: sent.projectId, versionId: sent.version.id } : null;
    validator.set({ status: 'done', findings: all, sent: link });
  };

  const publish = async (index: number, signal: AbortSignal, how: 'again' | 'overwrite' | 'new' = 'again'): Promise<void> => {
    const item = items.current[index];
    const link = how === 'new' ? ({ kind: 'new', name: item.comp.name } as Link) : linkFor(item.comp);
    const target: PublishTarget =
      link.kind === 'new'
        ? { kind: 'new', name: link.name }
        : {
            kind: 'existing',
            projectId: link.projectId,
            variation: link.variation,
            expectedHeadVersionId: how === 'overwrite' ? null : link.versionId,
          };
    update(index, { state: 'running', step: 'Packing', fraction: null, error: null, fix: null });
    try {
      const published: Published = await services.blitframe.publish(item.jsonPath, target, {
        fontLicenseAccepted: fontLicense,
        signal,
        onProgress: (p) => update(index, { step: STEP[p.step] ?? item.step, fraction: p.fraction }),
      });
      history.setLink(project, item.comp.id, {
        projectId: published.projectId,
        projectName: link.kind === 'new' ? link.name : link.projectName,
        variation: link.kind === 'new' ? 'main' : link.variation,
        versionId: published.version.id,
        workspaceId,
      });
      update(index, { state: 'done', published, step: 'Done', fraction: 1 });
    } catch (err) {
      if (isCancel(err)) return update(index, { state: 'cancelled', error: null });
      const fonts = err instanceof Error && err.name === 'FontLicenseRequired';
      const head = err instanceof ApiError && err.code === 'head_moved';
      update(index, {
        state: 'failed',
        fix: fonts ? 'fonts' : head ? 'head' : null,
        error: head ? 'This project changed in Blitframe since your last export from here.' : errorMessage(err),
      });
    }
  };

  const cleanup = () => {
    for (const item of items.current) {
      if (!item.temp) continue;
      try {
        files.removeFolder(files.dirname(item.jsonPath));
      } catch {
        // a temporary folder left behind is cleared with the system's temp files
      }
    }
  };

  const runExports = async (target: Target, list: CompositionInfo[]) => {
    const started = Date.now();
    const controller = new AbortController();
    abort.current = controller;
    stop.current = false;
    fontEdits.current.clear();
    items.current = list.map((comp) => {
      const dest = destinationFor(services, project, comp);
      return {
        comp,
        jsonPath: dest ?? files.join(files.tmp, 'Blitframe export', safeName(comp.name) + '-' + comp.id + '-' + started, 'data.json'),
        temp: !dest,
        state: 'waiting',
        step: '',
        fraction: null,
        result: null,
        published: null,
        error: null,
        fix: null,
      };
    });
    setRun({ target, items: items.current.map((i) => ({ ...i })), finished: false, stopping: false, seconds: 0 });
    setScreen({ kind: 'run' });
    validator.set({ status: 'checking', findings: [], sent: null });

    for (let i = 0; i < items.current.length; i++) {
      if (stop.current) {
        update(i, { state: 'cancelled' });
        continue;
      }
      const item = items.current[i];
      update(i, { state: 'running', step: 'Reading the composition', fraction: null });
      const result = await exportComposition(
        services,
        item.comp,
        item.jsonPath,
        (p) => update(i, { fraction: p.fraction, step: p.message ?? items.current[i].step }),
        compSettings(services, project, item.comp),
        (fonts) =>
          new Promise((resolve) => {
            update(i, { step: 'Fonts', fraction: null });
            setFontsAsk({
              comp: item.comp.name,
              fonts: fonts.map((f) => fontEdits.current.get(f.fName) ?? f),
              answer: (answer) => {
                setFontsAsk(null);
                for (const f of answer ?? []) fontEdits.current.set(f.fName, f);
                resolve(answer);
              },
            });
          }),
      );
      if (result.ok && !item.temp) history.recordExport(project, item.comp.id, item.jsonPath, Date.now(), result.reportPath);
      if (result.cancelled) {
        update(i, { state: 'cancelled', result });
        continue;
      }
      if (!result.ok) {
        update(i, { state: 'failed', result, error: result.findings.find((f) => f.severity === 'error')?.message ?? 'The export failed.' });
        continue;
      }
      update(i, { result, state: target === 'folder' ? 'done' : 'running', fraction: target === 'folder' ? 1 : null });
      if (target === 'blitframe') await publish(i, controller.signal);
    }

    abort.current = null;
    const seconds = (Date.now() - started) / 1000;
    showValidator(target);
    const clean = items.current.every((i) => i.state === 'done');
    if (clean && projectSettings(services).skipDoneView) {
      cleanup();
      setRun(null);
      setScreen({ kind: 'list' });
    } else {
      commit({ finished: true, stopping: false, seconds });
    }
    void refresh();
  };

  const requestExport = async (target: Target) => {
    if (!targets.length || running) return;
    if (target === 'blitframe' && !signedIn) {
      void services.connection.connect();
      return;
    }
    let gradients = 0;
    let unsaved = false;
    let neverSaved = false;
    try {
      for (const comp of targets) {
        const check = await host.exportCheck(comp.id);
        gradients += check.gradients;
        unsaved = unsaved || !check.saved || check.dirty;
        neverSaved = neverSaved || !check.saved;
      }
    } catch {
      gradients = 0;
    }
    // The exporter names the export after the project file, so a project never saved cannot export; asked before the Save dialog, since
    // where a composition exports is remembered per project file.
    if (neverSaved) {
      setNotice({ target, gradients, neverSaved });
      return;
    }
    if (target === 'folder') {
      for (const comp of targets) {
        if (!destinationFor(services, project, comp) && !chooseDestination(comp)) return;
      }
    }
    const clashing = findClash(targets);
    setClash(clashing);
    if (clashing) return;
    // The exporter reads gradient colours from the saved project file, so a composition with gradients needs the latest changes saved.
    if (gradients && unsaved) {
      setNotice({ target, gradients, neverSaved });
      return;
    }
    await runExports(target, targets);
  };

  // The export starts again once the list has re-read the saved project, so it sees the project's file and its remembered folders.
  const saveAndExport = async (target: Target) => {
    try {
      if (!(await host.saveProject())) return;
    } catch {
      return;
    }
    setNotice(null);
    setAfterSave(target);
    await refresh();
  };

  useEffect(() => {
    if (!afterSave) return;
    setAfterSave(null);
    void requestExport(afterSave);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project]);

  const cancel = async () => {
    stop.current = true;
    commit({ stopping: true });
    fontsAsk?.answer(null);
    abort.current?.abort();
    await services.exporter.cancel();
  };

  const resend = async (index: number, how: 'again' | 'overwrite' | 'new') => {
    if (!run) return;
    const controller = new AbortController();
    abort.current = controller;
    commit({ finished: false });
    await publish(index, controller.signal, how);
    abort.current = null;
    showValidator(run.target);
    commit({ finished: true });
  };

  const finish = () => {
    cleanup();
    items.current = [];
    setRun(null);
    setScreen({ kind: 'list' });
    setFontLicense(false);
  };

  const section = (content: React.ReactNode) => (
    <section className="view" role="tabpanel" id="view-export" aria-labelledby="tab-export" hidden={!visible}>
      {content}
    </section>
  );

  if (screen.kind === 'run' && run && fontsAsk) {
    return section(
      <FontsView key={fontsAsk.comp} comp={fontsAsk.comp} fonts={fontsAsk.fonts} onContinue={fontsAsk.answer} onCancel={() => void cancel()} />,
    );
  }

  if (screen.kind === 'run' && run) {
    return section(
      <ExportRun
        run={run}
        fontLicense={fontLicense}
        onFontLicense={setFontLicense}
        onResend={(i, how) => void resend(i, how)}
        onCancel={() => void cancel()}
        onDone={finish}
        onOpenReport={onOpenReport}
      />,
    );
  }

  const settingsComp = screen.kind === 'settings' ? comps.find((c) => c.id === screen.compId) : null;
  if (settingsComp) {
    const back = () => setScreen({ kind: 'list' });
    return section(
      <SettingsView
        comp={settingsComp}
        comps={comps}
        initial={compSettings(services, project, settingsComp)}
        pickedCount={targets.length}
        onSave={(s) => {
          history.setSettings(project, [settingsComp.id], s);
          back();
        }}
        onRemember={setRemembered}
        onApplyToSelected={(s) => {
          history.setSettings(project, [...new Set([settingsComp.id, ...targets.map((c) => c.id)])], s);
          back();
        }}
        onCancel={back}
      />,
    );
  }

  if (screen.kind === 'project') {
    return section(
      <ProjectSettingsView
        project={project?.project ?? null}
        projectFolder={project?.projectFolder ?? null}
        initial={projectSettings(services)}
        onChange={(s) => services.store.set('projectSettings', s)}
        onClose={() => setScreen({ kind: 'list' })}
      />,
    );
  }

  const none = !targets.length;
  const connecting = connection.status === 'connecting';
  const tools: { label: string; icon: IconName; title: string; disabled?: boolean; onClick: () => void; data: string }[] = [
    {
      label: 'Apply Settings',
      icon: 'clipboard',
      title: remembered
        ? 'Apply Settings: use the remembered settings for the selected compositions'
        : 'Apply Settings: remember settings from a composition first',
      disabled: none || !remembered,
      onClick: () => {
        history.setSettings(
          project,
          targets.map((c) => c.id),
          remembered!,
        );
        setTick((t) => t + 1);
      },
      data: 'data-apply-settings',
    },
    { label: 'Refresh list', icon: 'refresh', title: 'Refresh list', onClick: () => void refresh(), data: 'data-refresh' },
    {
      label: 'Project Settings',
      icon: 'sliders',
      title: 'Project Settings',
      onClick: () => setScreen({ kind: 'project' }),
      data: 'data-open-project-settings',
    },
  ];
  return section(
    <>
      <div className={'toolbar' + (stacked ? ' stacked' : '')}>
        <div className="group main">
          <button
            className="primary"
            disabled={signedIn ? none : connecting}
            title={none && signedIn ? 'Tick a composition to export' : undefined}
            onClick={() => void requestExport('blitframe')}
            data-export-blitframe
          >
            {signedIn ? 'Export to Blitframe' : connecting ? 'Signing in…' : 'Connect to Blitframe'}
          </button>
          <button
            className="outline"
            disabled={none}
            title={none ? 'Tick a composition to export' : undefined}
            onClick={() => void requestExport('folder')}
            data-export-folder
          >
            Export locally
          </button>
        </div>
        <span className="spacer" />
        {!iconTools && (
          <div className="group side">
            {tools.map((t) => (
              <button key={t.label} disabled={t.disabled} title={t.title} onClick={t.onClick} {...{ [t.data]: true }}>
                {t.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {clash && (
        <div className="banner" data-clash-notice>
          <p title={clash}>{clash}</p>
          <button className="icon" aria-label="Dismiss" onClick={() => setClash(null)}>
            <Icon name="close" />
          </button>
        </div>
      )}

      {notice && (
        <div className="banner" data-save-notice>
          <p>
            {notice.neverSaved
              ? 'Save the project first: a project that has never been saved cannot be exported.'
              : 'Save the project first: the colours of its ' + plural(notice.gradients, 'gradient', 'gradients') + ' are read from the saved file.'}
          </p>
          <button onClick={() => void saveAndExport(notice.target)}>Save and export</button>
          {!notice.neverSaved && (
            <button
              onClick={() => {
                setNotice(null);
                void runExports(notice.target, targets);
              }}
            >
              Export anyway
            </button>
          )}
        </div>
      )}

      {comps.length === 0 ? (
        <div className="empty" data-export-empty>
          <strong>{loadError ? "Can't read the project" : 'No composition to export'}</strong>
          <span>{loadError ?? 'Open a project with a composition, or create one.'}</span>
        </div>
      ) : (
        <CompositionTable
          comps={comps}
          picked={picked}
          disabled={running}
          folderOf={(c) => {
            const dest = destinationFor(services, project, c);
            return dest ? files.dirname(dest) : null;
          }}
          lastOf={(c) => history.lastExport(project, c.id, files.exists)}
          onPick={(id, on) => {
            const next = new Set(picked);
            if (on) next.add(id);
            else next.delete(id);
            pick(next);
          }}
          onPickAll={(ids) => pick(new Set(ids))}
          onSettings={(c) => setScreen({ kind: 'settings', compId: c.id })}
          onChooseFolder={(c) => void chooseDestination(c)}
          onOpenReport={onOpenReport}
          onOpen={(c) => void host.openComposition(c.id)}
          tools={
            iconTools
              ? tools.map((t) => (
                  <button
                    key={t.label}
                    className="icon framed"
                    aria-label={t.label}
                    title={t.title}
                    disabled={t.disabled}
                    onClick={t.onClick}
                    {...{ [t.data]: true }}
                  >
                    <Icon name={t.icon} />
                  </button>
                ))
              : null
          }
        />
      )}
    </>,
  );
}
