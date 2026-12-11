import type { ChildProcess } from 'child_process';
import type { NodeApis } from '../node';
import { agentEnv, type AgentId } from './detect';

export interface AgentModel {
  id: string;
  name: string;
  note: string;
  efforts: string[];
}

export interface RunRequest {
  command: string;
  agent: AgentId;
  prompt: string;
  instructions: string;
  session: string | null;
  model: string;
  effort: string;
  folder: string;
  mcpUrl: string;
}

export type AgentEvent =
  | { kind: 'session'; id: string }
  | { kind: 'text'; text: string }
  | { kind: 'tool'; id: string; name: string; input: Record<string, unknown> }
  | { kind: 'toolDone'; id: string; ok: boolean; text: string }
  | { kind: 'error'; message: string };

export interface RunHandle {
  done: Promise<void>;
  cancel(): void;
  // Hands the agent a message while it works, which it reads at its next step; false when this agent can't take one.
  steer?(text: string): boolean;
}

const CLAUDE_MODELS: AgentModel[] = [
  { id: '', name: 'Default', note: 'your Claude Code setting', efforts: [] },
  { id: 'fable', name: 'Fable', note: 'most capable', efforts: [] },
  { id: 'opus', name: 'Opus', note: 'very capable', efforts: [] },
  { id: 'sonnet', name: 'Sonnet', note: 'balanced', efforts: [] },
  { id: 'haiku', name: 'Haiku', note: 'fastest', efforts: [] },
];
const CLAUDE_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];

// The agent works through Blitframe's MCP server as the person signed in to the panel, by way of the panel's relay.
const SERVER = 'blitframe';

export function claudeModels(): AgentModel[] {
  return CLAUDE_MODELS.map((m) => ({ ...m, efforts: CLAUDE_EFFORTS }));
}

// Codex lists the models the signed-in account may use; the panel shows the ones Codex itself lists.
export function codexModels(node: Pick<NodeApis, 'childProcess' | 'os' | 'path'>, command: string): Promise<AgentModel[]> {
  return new Promise((resolve) => {
    const options = { timeout: 15000, windowsHide: true, maxBuffer: 32 * 1024 * 1024, env: agentEnv(node) };
    node.childProcess.execFile(command, ['debug', 'models'], options, (err, stdout) => {
      const fallback: AgentModel[] = [{ id: '', name: 'Default', note: 'your Codex setting', efforts: ['low', 'medium', 'high', 'xhigh'] }];
      if (err) return resolve(fallback);
      try {
        const parsed = JSON.parse(String(stdout));
        const list = (parsed.models ?? parsed) as {
          slug: string;
          display_name: string;
          description?: string;
          visibility?: string;
          supported_reasoning_levels?: { effort: string }[];
        }[];
        const shown = list
          .filter((m) => m.visibility === 'list')
          .map((m) => ({
            id: m.slug,
            name: m.display_name,
            note: m.description ?? '',
            efforts: (m.supported_reasoning_levels ?? []).map((l) => l.effort),
          }));
        resolve([{ ...fallback[0], efforts: shown[0]?.efforts ?? fallback[0].efforts }, ...shown]);
      } catch {
        resolve(fallback);
      }
    });
  });
}

export function agentArgs(r: RunRequest): string[] {
  if (r.agent === 'claude') {
    return [
      '-p',
      '--input-format',
      'stream-json',
      '--output-format',
      'stream-json',
      '--verbose',
      '--strict-mcp-config',
      '--mcp-config',
      JSON.stringify({ mcpServers: { [SERVER]: { type: 'http', url: r.mcpUrl } } }),
      '--permission-mode',
      'bypassPermissions',
      '--append-system-prompt',
      r.instructions,
      ...(r.model ? ['--model', r.model] : []),
      ...(r.effort ? ['--effort', r.effort] : []),
      ...(r.session ? ['--resume', r.session] : []),
    ];
  }
  const options = [
    '--json',
    '--skip-git-repo-check',
    '--ignore-user-config',
    '-c',
    `mcp_servers.${SERVER}.url="${r.mcpUrl}"`,
    '-c',
    `mcp_servers.${SERVER}.default_tools_approval_mode="approve"`,
    ...(r.model ? ['-m', r.model] : []),
    ...(r.effort ? ['-c', `model_reasoning_effort="${r.effort}"`] : []),
  ];
  const sandbox = ['--dangerously-bypass-approvals-and-sandbox', '-C', r.folder];
  // Codex takes no separate instructions in exec, so a new chat starts with them.
  return r.session
    ? ['exec', ...sandbox, 'resume', ...options, '--', r.session, r.prompt]
    : ['exec', ...sandbox, ...options, '--', r.instructions + '\n\n' + r.prompt];
}

function contentText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content))
    return content
      .map((c: { type?: string; text?: string }) => (c.type === 'text' ? (c.text ?? '') : c.type === 'image' ? '[image]' : ''))
      .join('\n');
  return '';
}

// One line of a CLI's JSON output, as zero or more chat events.
export function parseLine(agent: AgentId, line: string): AgentEvent[] {
  let m: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  try {
    m = JSON.parse(line);
  } catch {
    return [];
  }
  const out: AgentEvent[] = [];
  if (agent === 'claude') {
    if (m.type === 'system' && m.subtype === 'init' && m.session_id) out.push({ kind: 'session', id: m.session_id });
    if (m.type === 'assistant')
      for (const c of m.message?.content ?? []) {
        if (c.type === 'text' && c.text) out.push({ kind: 'text', text: c.text });
        if (c.type === 'tool_use' && c.name !== 'ToolSearch') out.push({ kind: 'tool', id: c.id, name: shortName(c.name), input: c.input ?? {} });
      }
    if (m.type === 'user')
      for (const c of m.message?.content ?? [])
        if (c.type === 'tool_result') out.push({ kind: 'toolDone', id: c.tool_use_id, ok: !c.is_error, text: contentText(c.content) });
    if (m.type === 'result' && m.is_error) out.push({ kind: 'error', message: String(m.result ?? m.subtype ?? 'The agent stopped.') });
    return out;
  }
  if (m.type === 'thread.started') out.push({ kind: 'session', id: m.thread_id });
  const item = m.item;
  if (item?.type === 'agent_message' && m.type === 'item.completed') out.push({ kind: 'text', text: item.text });
  if (item?.type === 'mcp_tool_call' && m.type === 'item.started')
    out.push({ kind: 'tool', id: item.id, name: item.tool, input: item.arguments ?? {} });
  if (item?.type === 'mcp_tool_call' && m.type === 'item.completed')
    out.push({ kind: 'toolDone', id: item.id, ok: item.status === 'completed', text: item.error?.message ?? contentText(item.result?.content) });
  if (item?.type === 'command_execution' && m.type === 'item.started')
    out.push({ kind: 'tool', id: item.id, name: 'command', input: { command: item.command } });
  if (item?.type === 'command_execution' && m.type === 'item.completed')
    out.push({ kind: 'toolDone', id: item.id, ok: item.exit_code === 0, text: String(item.aggregated_output ?? '') });
  if (item?.type === 'file_change' && m.type === 'item.completed')
    out.push(
      { kind: 'tool', id: item.id, name: 'file change', input: { changes: item.changes } },
      { kind: 'toolDone', id: item.id, ok: true, text: '' },
    );
  if (m.type === 'turn.failed') out.push({ kind: 'error', message: friendlyError(m.error?.message) });
  return out;
}

function isResult(line: string): boolean {
  try {
    return JSON.parse(line).type === 'result';
  } catch {
    return false;
  }
}

const shortName = (name: string) => (name.startsWith('mcp__' + SERVER + '__') ? name.slice(SERVER.length + 7) : name);

function friendlyError(message: unknown): string {
  const text = String(message ?? 'The agent stopped.');
  try {
    const inner = JSON.parse(text);
    return String(inner.error?.message ?? text);
  } catch {
    return text;
  }
}

// Claude reads the message, and any sent while it works, from its input rather than its command line.
export const userLine = (text: string) => JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] } }) + '\n';

// Signing in asks questions and opens the browser, so it runs where the person can answer: a terminal of its own.
export function openTerminal(node: Pick<NodeApis, 'childProcess' | 'os'>, command: string, args: string[]): void {
  const line = [command, ...args].map((a) => '"' + a + '"').join(' ');
  if (node.os.platform() === 'win32') node.childProcess.exec('start "" ' + line, { windowsHide: true });
  else
    node.childProcess.execFile('osascript', [
      '-e',
      'tell application "Terminal" to do script "' + line.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"',
      '-e',
      'tell application "Terminal" to activate',
    ]);
}

// Starts the agent's command line in the project's folder and streams what it does. Cancel ends it and anything it started.
export function runAgent(node: Pick<NodeApis, 'childProcess' | 'os' | 'path'>, request: RunRequest, onEvent: (e: AgentEvent) => void): RunHandle {
  const claude = request.agent === 'claude';
  const child: ChildProcess = node.childProcess.spawn(request.command, agentArgs(request), {
    cwd: request.folder,
    windowsHide: true,
    stdio: [claude ? 'pipe' : 'ignore', 'pipe', 'pipe'],
    env: agentEnv(node),
  });
  child.stdout?.setEncoding('utf8');
  child.stderr?.setEncoding('utf8');
  let buffer = '';
  let errors = '';
  let failed = false;
  const emit = (e: AgentEvent) => {
    if (e.kind === 'error') {
      if (failed) return;
      failed = true;
    }
    onEvent(e);
  };
  child.stdout?.on('data', (d: string) => {
    buffer += d;
    let at: number;
    while ((at = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, at).trim();
      buffer = buffer.slice(at + 1);
      if (!line) continue;
      parseLine(request.agent, line).forEach(emit);
      // Claude waits for more messages until its input closes; the turn is over once it gives its result.
      if (claude && isResult(line)) child.stdin?.end();
    }
  });
  child.stderr?.on('data', (d: string) => (errors = (errors + d).slice(-4000)));
  let cancelled = false;
  const done = new Promise<void>((resolve) => {
    child.on('error', (err) => {
      emit({ kind: 'error', message: err.message });
      resolve();
    });
    child.on('close', (code) => {
      if (code && !cancelled) {
        const last = errors
          .trim()
          .split('\n')
          .filter((l) => !/^\S+Z\s+(WARN|INFO|DEBUG)/.test(l) && !l.includes('Reading additional input'))
          .pop();
        emit({ kind: 'error', message: last || 'The agent stopped with code ' + code + '.' });
      }
      resolve();
    });
  });
  // An agent that exits before reading its message breaks the pipe; its close reports why.
  child.stdin?.on('error', () => undefined);
  if (claude) child.stdin?.write(userLine(request.prompt));
  return {
    done,
    steer: (text) => {
      if (!claude || !child.stdin || child.stdin.writableEnded || child.stdin.destroyed) return false;
      child.stdin.write(userLine(text));
      return true;
    },
    cancel: () => {
      cancelled = true;
      if (child.pid === undefined) return;
      if (node.os.platform() === 'win32')
        node.childProcess.execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => undefined);
      else child.kill('SIGTERM');
    },
  };
}
