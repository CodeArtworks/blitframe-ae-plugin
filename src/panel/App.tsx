import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import type { SelectedProperty } from '../shared/bridge';
import type { UpdateInfo } from '../core/update';
import { Account } from './components/Account';
import { Icon, type IconName } from './components/Icon';
import { Mark } from './components/Mark';
import { Notice } from './components/Notice';
import { ValidatorBar } from './components/ValidatorBar';
import { ExportView } from './export/ExportView';
import { FeaturesView } from './features/FeaturesView';
import { useConnection, usePanelWidth, usePoll, useStored } from './hooks';
import { ImportView } from './import/ImportView';
import { ReportsView } from './reports/ReportsView';
import { useServices } from './services';
import { StudioView } from './studio/StudioView';
import { VALIDATOR_IDLE, ValidatorContext, type ValidatorApi, type ValidatorState } from './validator';

type Tab = 'export' | 'import' | 'features' | 'studio';

const TABS: { id: Tab; label: string; short: string; icon: IconName }[] = [
  { id: 'export', label: 'Compositions', short: 'Comps', icon: 'film' },
  { id: 'import', label: 'Import', short: 'Import', icon: 'download' },
  { id: 'features', label: 'Supported Features', short: 'Features', icon: 'checklist' },
  { id: 'studio', label: 'Blitframe Studio', short: 'Studio', icon: 'studio' },
];

// The tab bar keeps all its tabs at every width: full names, then short ones, then icons with their names as tooltips.
const FULL_TABS = 520;
const SHORT_TABS = 380;

function applyTheme(theme: { background: string; light: boolean }) {
  const root = document.documentElement;
  root.style.setProperty('--bg', theme.background);
  root.classList.toggle('light', theme.light);
}

export function App() {
  const services = useServices();
  const connection = useConnection();
  const width = usePanelWidth();
  const tabs = width >= FULL_TABS ? 'full' : width >= SHORT_TABS ? 'short' : 'icons';
  const [stored, setTab] = useStored<Tab>('tab', 'export');
  const tab = TABS.some((t) => t.id === stored) ? stored : 'export';
  const [, setThemeTick] = useState(0);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<unknown>(null);
  const [validator, setValidator] = useState<ValidatorState>(VALIDATOR_IDLE);
  const [validatorOpen, setValidatorOpen] = useState(false);
  const [report, setReport] = useState<{ path: string; n: number } | null>(null);
  const [properties, setProperties] = useState<SelectedProperty[] | null>(null);

  const validatorApi = useMemo<ValidatorApi>(() => ({ state: validator, set: setValidator, open: () => setValidatorOpen(true) }), [validator]);

  // One notice at a time: a connection error first, then a note from the account menu, then the one about an unsafe store. Each is
  // dismissed for what it came from, so the same error after another try shows again.
  const unsafe = connection.status === 'signedIn' && !connection.persistent;
  const notice: { kind: 'error' | 'info'; text: string; from: unknown } | null =
    connection.status === 'error'
      ? { kind: 'error', text: connection.message, from: connection }
      : note
        ? { kind: 'info', text: note, from: note }
        : unsafe
          ? { kind: 'info', text: "This computer can't keep the connection safely, so you'll connect again next time.", from: connection }
          : null;
  const shown = notice && notice.from !== dismissed ? notice : null;
  const dismiss = useCallback(() => {
    setNote(null);
    setDismissed(notice?.from ?? null);
  }, [notice?.from]);

  useEffect(() => {
    void services.checkUpdate().then(setUpdate);
  }, [services]);

  useEffect(() => {
    const update = () => {
      try {
        applyTheme(services.theme());
      } catch {
        // the default dark colours stand
      }
      setThemeTick((t) => t + 1);
    };
    update();
    services.onThemeChange(update);
  }, [services]);

  usePoll(tab === 'features', () => {
    services.host
      .selectedProperties()
      .then(setProperties)
      .catch(() => setProperties(null));
  });

  const onTabKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const i = TABS.findIndex((t) => t.id === tab);
    const next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length].id;
    setTab(next);
    document.getElementById('tab-' + next)?.focus();
  };

  return (
    <ValidatorContext.Provider value={validatorApi}>
      <header className="topbar">
        <Mark />
        <nav className={'tabs ' + tabs} role="tablist" onKeyDown={onTabKey}>
          {TABS.map((t) => (
            <button
              key={t.id}
              className="tab"
              role="tab"
              id={'tab-' + t.id}
              aria-controls={'view-' + t.id}
              aria-selected={tab === t.id}
              aria-label={tabs === 'full' ? undefined : t.label}
              title={tabs === 'full' ? undefined : t.label}
              tabIndex={tab === t.id ? 0 : -1}
              onClick={() => setTab(t.id)}
            >
              {tabs === 'icons' ? <Icon name={t.icon} /> : tabs === 'short' ? t.short : t.label}
            </button>
          ))}
        </nav>
        <Account onNote={setNote} update={update} compact={tabs !== 'full'} />
      </header>

      <main>
        {shown && <Notice kind={shown.kind} text={shown.text} onDismiss={dismiss} />}
        <ExportView visible={tab === 'export' && !report} onOpenReport={(path) => setReport((r) => ({ path, n: (r?.n ?? 0) + 1 }))} />
        {tab === 'export' && report && (
          <section className="view" role="tabpanel" id="view-report" aria-labelledby="tab-export">
            <ReportsView key={report.n} openPath={report.path} onClose={() => setReport(null)} />
          </section>
        )}
        <ImportView visible={tab === 'import'} />
        <section className="view" role="tabpanel" id="view-features" aria-labelledby="tab-features" hidden={tab !== 'features'}>
          <FeaturesView properties={properties} />
        </section>
        <section className="view" role="tabpanel" id="view-studio" aria-labelledby="tab-studio" hidden={tab !== 'studio'}>
          <StudioView visible={tab === 'studio'} />
        </section>
      </main>

      <ValidatorBar state={validator} open={validatorOpen} onToggle={() => setValidatorOpen(!validatorOpen)} />
    </ValidatorContext.Provider>
  );
}
