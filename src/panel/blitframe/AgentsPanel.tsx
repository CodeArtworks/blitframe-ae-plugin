import type { AgentInfo } from '../../core/agent/detect';
import { useServices } from '../services';

// The chat runs on the Claude or ChatGPT app on this computer (or their command lines), on the person's own plan; until one is ready this asks for one.
export function AgentsPanel({ agents, checking, onCheck }: { agents: AgentInfo[] | null; checking: boolean; onCheck: () => void }) {
  const services = useServices();

  if (!agents)
    return (
      <div className="agents" data-agents>
        <p className="faint">Looking for AI agents on this computer…</p>
      </div>
    );

  return (
    <div className="agents" data-agents>
      <div className="agents-card">
        <h2>Chat needs an AI agent on this computer</h2>
        <p>Install the Claude or ChatGPT app and sign in. The chat runs on your own plan. Export and Import work without one.</p>
        <ul className="agent-list">
          {agents
            .filter((a) => a.id !== 'gemini')
            .map((a) => (
              <li key={a.id} data-agent={a.id}>
                <span className={'agent-dot ' + a.id} />
                <span className="agent-text">
                  {a.name}
                  <span className="muted"> · {statusOf(a)}</span>
                </span>
                {statusOf(a) !== 'ready' && (
                  <button
                    className={a.command ? 'outline' : undefined}
                    onClick={() => (a.command ? services.agentSignIn(a) : services.openUrl(a.installUrl))}
                    data-agent-action
                  >
                    {a.command ? 'Sign in' : 'Get the app'}
                  </button>
                )}
              </li>
            ))}
        </ul>
        <p className="faint">Signing in opens a window; come back and check again when it is done.</p>
        <button className="link" disabled={checking} onClick={onCheck} data-agents-check>
          {checking ? 'Checking…' : 'Check again'}
        </button>
      </div>
    </div>
  );
}

const statusOf = (a: AgentInfo) =>
  !a.found ? 'not installed' : !a.command ? "installed, but After Effects can't start it" : a.signedIn ? 'ready' : 'not signed in';
