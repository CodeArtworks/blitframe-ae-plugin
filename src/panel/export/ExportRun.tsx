import type { CompositionInfo } from '../../shared/bridge';
import type { Published } from '../../core/blitframe/publish';
import type { CompositionCheck } from '../../core/blitframe/types';
import type { ExportResult } from '../../core/exporter/session';
import { countBySeverity, type Finding } from '../../core/findings';
import { totalSize } from '../../core/files/package';
import { compMeta, formatSize, plural } from '../../core/format';
import { Icon } from '../components/Icon';
import { useConnection } from '../hooks';
import { useServices } from '../services';

export type Target = 'blitframe' | 'folder';

export interface RunItem {
  comp: CompositionInfo;
  jsonPath: string;
  temp: boolean;
  state: 'waiting' | 'running' | 'done' | 'failed' | 'cancelled';
  step: string;
  fraction: number | null;
  result: ExportResult | null;
  published: Published | null;
  check: CompositionCheck | null;
  error: string | null;
  fix: 'fonts' | 'check' | null;
}

export interface Run {
  target: Target;
  items: RunItem[];
  finished: boolean;
  stopping: boolean;
  seconds: number;
}

// Blitframe's own verdict, word for word: on the version it took, else from its check before the send. One that stayed on this computer
// shows the exporter's checks.
export function itemFindings(item: RunItem): Finding[] {
  const verdict = item.published?.version ?? item.check;
  const out: Finding[] = verdict
    ? [
        ...verdict.problems.map((message): Finding => ({ severity: 'error', comp: item.comp.name, message })),
        ...verdict.warnings.map((message): Finding => ({ severity: 'warning', comp: item.comp.name, message })),
      ]
    : (item.result?.findings ?? []).map((f) => ({ comp: item.comp.name, ...f }));
  if (item.error && item.fix !== 'check') out.push({ severity: 'error', comp: item.comp.name, message: item.error });
  return out;
}

function counts(item: RunItem): string {
  const c = countBySeverity(itemFindings(item).filter((f) => f.message !== item.error));
  return [c.error ? plural(c.error, 'error', 'errors') : '', c.warning ? plural(c.warning, 'warning', 'warnings') : ''].filter(Boolean).join(', ');
}

// Exporting, then Done: one row per composition with what is happening to it, and what to do when sending it needs an answer.
export function ExportRun({
  run,
  fontLicense,
  onFontLicense,
  onResend,
  onCancel,
  onDone,
  onOpenReport,
}: {
  run: Run;
  fontLicense: boolean;
  onFontLicense: (on: boolean) => void;
  onResend: (index: number, anyway?: boolean) => void;
  onCancel: () => void;
  onDone: () => void;
  onOpenReport: (path: string) => void;
}) {
  const services = useServices();
  const connection = useConnection();
  const signedIn = connection.status === 'signedIn';
  const { files } = services;
  const toBlitframe = run.target === 'blitframe';
  const total = run.items.length;
  const done = run.items.filter((i) => i.state === 'done').length;
  const current = run.items.find((i) => i.state === 'running');
  const fraction = run.finished
    ? 1
    : (run.items.filter((i) => i.state !== 'waiting' && i.state !== 'running').length + (current?.fraction ?? 0)) / total;
  const failed = run.items.filter((i) => i.state === 'failed').length;
  const cancelled = run.items.some((i) => i.state === 'cancelled');

  const title = run.finished
    ? toBlitframe
      ? done === total
        ? 'Exported to Blitframe'
        : 'Export to Blitframe ' + (cancelled ? 'stopped' : 'finished')
      : done === total
        ? 'Exported locally'
        : 'Local export ' + (cancelled ? 'stopped' : 'finished')
    : toBlitframe
      ? 'Exporting to Blitframe'
      : 'Exporting locally';
  const skipped = run.items.filter((i) => i.state === 'cancelled').length;
  const subtitle = run.finished
    ? [
        done ? plural(done, 'composition', 'compositions') + (toBlitframe ? ' sent' : ' exported') : '',
        failed ? failed + ' failed' : '',
        skipped ? skipped + ' not exported' : '',
        run.seconds.toFixed(1) + ' s',
      ]
        .filter(Boolean)
        .join(' · ')
    : current
      ? current.comp.name + ' · ' + current.step
      : run.stopping
        ? 'Cancelling'
        : '';

  return (
    <section className="view" data-run={run.finished ? 'done' : 'running'}>
      <div className="run-head">
        <h2>{title}</h2>
        <span className="muted ellipsis" title={subtitle}>
          {subtitle}
        </span>
        <span className="right">{done + ' of ' + total + ' done'}</span>
      </div>
      <div className="run-meter">
        <div className="meter" role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(fraction * 100)}>
          <span style={{ width: Math.round(fraction * 100) + '%' }} />
        </div>
      </div>
      <div className="run-list">
        <ul className="box">
          {run.items.map((item, index) => {
            const folder = files.dirname(item.jsonPath);
            const summary = counts(item);
            return (
              <li key={item.comp.id} data-run-item={item.state}>
                <div className="run-line">
                  {item.state === 'running' ? (
                    <Icon name="spinner" className="spin" />
                  ) : item.state === 'done' ? (
                    <Icon name="ok" className={countBySeverity(itemFindings(item)).error ? 'state-warn' : 'state-ok'} />
                  ) : item.state === 'failed' ? (
                    <Icon name="error" className="state-error" />
                  ) : (
                    <Icon name="circle" className="muted" />
                  )}
                  <span className="run-name">
                    <strong title={item.comp.name}>{item.comp.name}</strong>
                    {!toBlitframe && run.finished && item.state === 'done' ? (
                      <span className="path tail" title={folder}>
                        <bdi dir="ltr">{folder}</bdi>
                      </span>
                    ) : (
                      <span className="path" title={compMeta(item.comp)}>
                        {compMeta(item.comp)}
                      </span>
                    )}
                  </span>
                  <span className="run-state">
                    {item.state === 'waiting' && 'Waiting'}
                    {item.state === 'cancelled' && 'Not exported'}
                    {item.state === 'running' && (
                      <>
                        <span className="meter">
                          <span style={{ width: Math.round((item.fraction ?? 0) * 100) + '%' }} />
                        </span>
                        {item.step}
                      </>
                    )}
                    {item.state === 'failed' && (toBlitframe && item.result?.ok ? 'Exported, not sent' : 'Failed')}
                    {item.state === 'done' && (
                      <>
                        {[
                          item.published ? 'In Blitframe · version ' + item.published.version.number : '',
                          item.result?.files.length ? formatSize(totalSize(item.result.files)) : '',
                          summary,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                        {item.result?.reportPath && (
                          <button className="link" onClick={() => onOpenReport(item.result!.reportPath!)}>
                            Report
                          </button>
                        )}
                        {item.published ? (
                          <button className="link" onClick={() => services.openUrl(services.blitframe.projectUrl(item.published!.projectId))}>
                            Open in Blitframe
                          </button>
                        ) : (
                          !item.temp && (
                            <button className="link link-icon" onClick={() => services.openFolder(folder)}>
                              <Icon name="folder" />
                              Open folder
                            </button>
                          )
                        )}
                      </>
                    )}
                  </span>
                </div>
                {item.state === 'failed' && (
                  <div className="run-fix">
                    <p className="error-text">{item.error}</p>
                    {item.fix === 'fonts' && run.finished && (
                      <>
                        <label className="check">
                          <input type="checkbox" checked={fontLicense} onChange={(e) => onFontLicense(e.target.checked)} /> I may upload these fonts
                          to Blitframe
                        </label>
                        <button disabled={!fontLicense} onClick={() => onResend(index)}>
                          Send again
                        </button>
                      </>
                    )}
                    {item.fix === 'check' && run.finished && signedIn && <button onClick={() => onResend(index, true)}>Send anyway</button>}
                    {!item.fix && run.finished && toBlitframe && item.result?.ok && signedIn && (
                      <button onClick={() => onResend(index)}>Send again</button>
                    )}
                    {run.finished && toBlitframe && item.result?.ok && !signedIn && (
                      <button disabled={connection.status === 'connecting'} onClick={() => void services.connection.connect()} data-run-connect>
                        {connection.status === 'connecting' ? 'Signing in…' : 'Connect to Blitframe'}
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      <div className="footer">
        <span className="spacer" />
        {run.finished ? (
          <button className="primary" onClick={onDone} data-run-done>
            Done
          </button>
        ) : (
          <button onClick={onCancel} disabled={run.stopping} data-run-cancel>
            Cancel
          </button>
        )}
      </div>
    </section>
  );
}
