import { useEffect, useState } from 'react';
import type { BlitframeLink } from '../../core/history';
import type { CompositionInfo } from '../../shared/bridge';
import type { Link } from '../export/useExports';
import { Icon } from '../components/Icon';
import type { AdRef } from './chats';

// Which composition goes to Blitframe, and where: a new ad, or the next version of the ad it came from or of the ad open in the tab.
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
  const shown = allComps ? comps : comps.filter((c) => !c.nested || c.id === compId);
  const comp = comps.find((c) => c.id === compId) ?? null;
  const link = comp ? linkOf(comp) : null;
  const ads: AdRef[] = [];
  if (openAd) ads.push(openAd);
  if (link && !ads.some((a) => a.projectId === link.projectId && a.variation === link.variation))
    ads.push({ projectId: link.projectId, name: link.projectName, variation: link.variation });
  // A composition goes back to the ad it came from; one from nowhere goes to the open ad, or becomes a new one.
  const targetFor = (c: CompositionInfo | null) => {
    const l = c ? linkOf(c) : null;
    if (l) return l.projectId + '/' + l.variation;
    return openAd ? openAd.projectId + '/' + openAd.variation : 'new';
  };
  const [target, setTarget] = useState<string>(() => targetFor(comp));
  const picked = ads.find((a) => a.projectId + '/' + a.variation === target) ?? null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const choose = (c: CompositionInfo) => {
    setCompId(c.id);
    setTarget(targetFor(c));
  };

  const send = () => {
    if (!comp) return;
    onSend(
      comp,
      picked
        ? { kind: 'existing', projectId: picked.projectId, projectName: picked.name, variation: picked.variation }
        : { kind: 'new', name: comp.name },
    );
  };

  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="dialog upload-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Upload from After Effects"
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || (e.target as HTMLElement).closest('.dialog-head, .dialog-foot')) return;
          e.preventDefault();
          send();
        }}
        data-upload-dialog
      >
        <div className="dialog-head">
          <h2>Upload from After Effects</h2>
          <button className="icon" aria-label="Close" onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>
        <p className="colhead">Which composition</p>
        <div className="upload-comps" role="radiogroup" aria-label="Composition">
          {comps.length === 0 && <p className="faint">Open a project with a composition in After Effects.</p>}
          {shown.map((c) => {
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
          {nested > 0 && (
            <button className="link upload-nested" onClick={() => setAllComps(!allComps)} data-upload-nested>
              {allComps ? 'Hide the compositions used inside others' : 'Show ' + nested + ' more used inside others'}
            </button>
          )}
        </div>
        <p className="colhead">Where it goes</p>
        <div className="upload-targets" role="radiogroup" aria-label="Where it goes">
          {ads.map((a) => (
            <button
              key={a.projectId + '/' + a.variation}
              role="radio"
              aria-checked={target === a.projectId + '/' + a.variation}
              className={target === a.projectId + '/' + a.variation ? 'picked' : undefined}
              onClick={() => setTarget(a.projectId + '/' + a.variation)}
              data-upload-target={a.projectId}
            >
              <span className="ellipsis" title={'A new version of ' + a.name}>
                A new version of {a.name}
              </span>
            </button>
          ))}
          <button
            role="radio"
            aria-checked={target === 'new'}
            className={target === 'new' ? 'picked' : undefined}
            onClick={() => setTarget('new')}
            data-upload-target="new"
          >
            <span className="ellipsis" title={'A new ad' + (comp ? ' named ' + comp.name : '')}>
              A new ad{comp ? ' named ' + comp.name : ''}
            </span>
          </button>
        </div>
        <div className="dialog-foot">
          <button onClick={onClose}>Cancel</button>
          <button className="primary" disabled={!comp} autoFocus onClick={send} data-upload-send>
            Upload
          </button>
        </div>
      </div>
    </div>
  );
}
