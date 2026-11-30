import type { HostEvents } from '../shared/bridge';
import { extensionId } from '../shared/ids';

// An event to the panel, named under the extension's id so another copy of the panel never receives it.
export function dispatch<K extends keyof HostEvents>(event: K, data: HostEvents[K]): void {
  try {
    if (new ExternalObject('lib:PlugPlugExternalObject')) {
      var csEvent = new CSXSEvent();
      csEvent.type = extensionId + '.' + event;
      csEvent.data = JSON.stringify(data);
      csEvent.dispatch();
    }
  } catch (e) {
    // progress is informational: an import goes on without it
  }
}
