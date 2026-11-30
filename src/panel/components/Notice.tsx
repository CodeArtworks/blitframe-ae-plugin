import { useEffect } from 'react';
import { Icon } from './Icon';

// A message that floats over the top of the panel instead of pushing the screen down. An info notice closes itself after a while;
// an error stays until it is dismissed or the thing it is about changes.
export function Notice({ kind, text, onDismiss }: { kind: 'error' | 'info'; text: string; onDismiss: () => void }) {
  useEffect(() => {
    if (kind !== 'info') return;
    const timer = setTimeout(onDismiss, 10_000);
    return () => clearTimeout(timer);
  }, [kind, text, onDismiss]);
  return (
    <div className={'notice ' + kind} role={kind === 'error' ? 'alert' : 'status'} data-notice={kind}>
      <Icon name={kind === 'error' ? 'error' : 'ok'} />
      <p>{text}</p>
      <button className="icon" aria-label="Dismiss" onClick={onDismiss}>
        <Icon name="close" />
      </button>
    </div>
  );
}
