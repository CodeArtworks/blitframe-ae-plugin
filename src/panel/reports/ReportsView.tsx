import { useMemo, useState, type JSX } from 'react';
import {
  DEFAULT_FILTER,
  filterReport,
  isDefaultFilter,
  parseReport,
  reportCategories,
  sanitizeFilter,
  type MessageCounts,
  type Report,
  type ReportFilter,
} from '../../core/reports/report';
import { useServices, type FileService } from '../services';
import { ReportFilterPanel } from './ReportFilterPanel';
import { ReportLayers, ReportMessages } from './ReportLayers';
import './reports.css';

type Doc = { kind: 'error'; path: string; message: string } | { kind: 'open'; path: string; report: Report };

const FILTER_KEY = 'reportFilter';

function load(files: FileService, path: string): Doc {
  let text: string;
  try {
    text = files.readText(path);
  } catch {
    return { kind: 'error', path, message: 'The file could not be read. Check that it still exists.' };
  }
  const parsed = parseReport(text);
  return parsed.ok ? { kind: 'open', path, report: parsed.report } : { kind: 'error', path, message: parsed.error };
}

function plural(n: number, word: string): string {
  return n + ' ' + word + (n === 1 ? '' : 's');
}

// A report saved by the Report export mode, opened from a composition's Report link; Close goes back to where it was opened from.
export function ReportsView({ openPath, onClose }: { openPath: string; onClose: () => void }): JSX.Element {
  const services = useServices();
  const { files, store } = services;
  const [doc, setDoc] = useState<Doc>(() => load(files, openPath));
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [filter, setFilterState] = useState<ReportFilter>(() => sanitizeFilter(store.get<unknown>(FILTER_KEY, null)));

  const open = (path: string) => {
    setDoc(load(files, path));
    setQuery('');
    setCollapsed(new Set());
  };

  const setFilter = (next: ReportFilter) => {
    setFilterState(next);
    store.set(FILTER_KEY, next);
  };

  const openAnother = () => {
    const path = services.chooseFile('Choose a report', files.dirname(doc.path), ['json']);
    if (path) open(path);
  };

  const toggle = (key: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  const report = doc.kind === 'open' ? doc.report : null;
  const categories = useMemo(() => (report ? reportCategories(report) : null), [report]);
  const shown = useMemo(() => (report ? filterReport(report, filter, query) : null), [report, filter, query]);

  const showEverything = () => {
    setFilter(DEFAULT_FILTER);
    setQuery('');
  };

  return (
    <div className="rp-root">
      <div className="screen-head">
        <h2>Report</h2>
        <span className="muted ellipsis" title={doc.path}>
          {doc.kind === 'open' ? doc.report.name || 'Untitled composition' : doc.path}
        </span>
        <span className="links">
          <button className="link" onClick={openAnother} data-report-open-another>
            Open another report
          </button>
        </span>
      </div>
      <div className="rp-toolbar">
        <button className={settingsOpen ? 'rp-pressed' : undefined} aria-pressed={settingsOpen} onClick={() => setSettingsOpen((v) => !v)}>
          Settings
        </button>
        {report && (
          <input
            type="search"
            className="rp-search"
            placeholder="Search layers and messages"
            aria-label="Search the report"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setQuery('');
            }}
          />
        )}
      </div>
      {settingsOpen && <ReportFilterPanel filter={filter} categories={categories} onChange={setFilter} />}
      <div className="rp-panel">
        {doc.kind === 'error' && (
          <div className="rp-state rp-state-error">
            <strong>This report could not be opened</strong>
            <span>{doc.message}</span>
            <span className="rp-path">{doc.path}</span>
          </div>
        )}
        {doc.kind === 'open' && shown && (
          <>
            <div className="rp-summary">
              <span className="rp-comp" title={doc.path}>
                {doc.report.name || 'Untitled composition'}
              </span>
              <Summary counts={shown.counts} hidden={shown.total - shown.counts.error - shown.counts.warning} />
            </div>
            {shown.total === 0 ? (
              <div className="rp-state">
                <strong>No problems found</strong>
                <span>Nothing in this composition was flagged for any renderer.</span>
              </div>
            ) : shown.layers.length === 0 && shown.messages.length === 0 ? (
              <div className="rp-state">
                <strong>Nothing matches</strong>
                <span>
                  {isDefaultFilter(filter) ? 'No layer or message matches the search.' : 'No message matches the search and the filters in Settings.'}
                </span>
                <button className="rp-link" onClick={showEverything}>
                  Show everything
                </button>
              </div>
            ) : (
              <div className="rp-scroll">
                <div className="rp-cols" aria-hidden="true">
                  <span>Type</span>
                  <span>Where</span>
                  <span>Message</span>
                  <span>Renderers</span>
                </div>
                {shown.messages.length > 0 && (
                  <div className="rp-comp-messages">
                    <div className="rp-group-title">Composition</div>
                    <ReportMessages messages={shown.messages} depth={0} />
                  </div>
                )}
                <ReportLayers layers={shown.layers} depth={0} collapsed={collapsed} onToggle={toggle} />
              </div>
            )}
          </>
        )}
      </div>
      <div className="footer">
        <span className="spacer" />
        <button className="primary" onClick={onClose} data-report-close>
          Close
        </button>
      </div>
    </div>
  );
}

function Summary({ counts, hidden }: { counts: MessageCounts; hidden: number }) {
  return (
    <span className="rp-totals">
      <span className={counts.error ? 'rp-c-error' : undefined}>{plural(counts.error, 'error')}</span>
      <span className={counts.warning ? 'rp-c-warning' : undefined}>{plural(counts.warning, 'warning')}</span>
      {hidden > 0 && <span>{hidden} hidden</span>}
    </span>
  );
}
