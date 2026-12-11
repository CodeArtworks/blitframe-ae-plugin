import { useCallback, useEffect, useRef, useState } from 'react';
import type { CompositionList, ExporterSettings } from '../../shared/bridge';
import { compSettings, destinationFor, projectSettings } from '../flows';
import { errorMessage, usePanelWidth, useStored } from '../hooks';
import { Icon, type IconName } from '../components/Icon';
import { useServices } from '../services';
import { CompositionTable } from './CompositionTable';
import { ProjectSettingsView } from './ProjectSettingsView';
import { SettingsView } from './SettingsView';
import { useExports } from './useExports';

type Screen = { kind: 'list' } | { kind: 'settings'; compId: number } | { kind: 'project' };

export function ExportView({ visible, onOpenReport }: { visible: boolean; onOpenReport: (path: string) => void }) {
  const services = useServices();
  const { host, history, files } = services;
  const [project, setProject] = useState<CompositionList | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [screen, setScreen] = useState<Screen>({ kind: 'list' });
  const [remembered, setRemembered] = useStored<ExporterSettings | null>('rememberedSettings', null);
  const [, setTick] = useState(0);
  const touched = useRef(false);

  // The toolbar is one row from 640px; narrower, the export buttons and the other three get a row each; below 420px the other three
  // become icon buttons beside the search.
  const width = usePanelWidth();
  const stacked = width < 640;
  const iconTools = width < 420;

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

  const exports = useExports(project, refresh, onOpenReport);
  const running = exports.running;
  const comps = project?.items ?? [];
  const targets = comps.filter((c) => picked.has(c.id));

  const pick = (ids: Set<number>) => {
    touched.current = true;
    setPicked(ids);
    exports.dismiss();
  };

  const section = (content: React.ReactNode) => (
    <section className="view" role="tabpanel" id="view-export" aria-labelledby="tab-export" hidden={!visible}>
      {content}
    </section>
  );

  if (exports.screen) return section(exports.screen);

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
            disabled={none || running}
            title={none ? 'Tick a composition to export' : undefined}
            onClick={() => void exports.requestExport('folder', targets)}
            data-export-folder
          >
            Export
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

      {exports.banners}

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
          onChooseFolder={(c) => void exports.chooseDestination(c)}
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
