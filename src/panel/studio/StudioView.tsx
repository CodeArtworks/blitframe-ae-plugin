import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { CompositionInfo } from '../../shared/bridge';
import { compMeta, formatTime } from '../../core/format';
import { Icon } from '../components/Icon';
import { useMenu } from '../hooks';
import { useServices } from '../services';
import './studio.css';

interface Message {
  id: number;
  role: 'user' | 'studio';
  text: string;
  comp?: string;
  files?: string[];
  at: Date;
}

interface Render {
  id: number;
  version: number;
  comp: CompositionInfo;
  prompt: string;
  at: Date;
  status: 'rendering' | 'ready';
  progress: number;
  hue: number;
}

const clock = (d: Date) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

const SEED_PROMPTS = ['Make the can red and swap the headline to "Summer Edition"', 'Slow the intro down and add a soft glow behind the logo'];

export function StudioView({ visible }: { visible: boolean }) {
  const services = useServices();
  const { host } = services;
  const [comps, setComps] = useState<CompositionInfo[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [compId, setCompId] = useState<number | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [renders, setRenders] = useState<Render[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [prompt, setPrompt] = useState('');
  const [query, setQuery] = useState('');
  const [open, setOpen, menuRoot] = useMenu<HTMLDivElement>();
  const [addOpen, setAddOpen, addRoot] = useMenu<HTMLDivElement>();
  const [files, setFiles] = useState<string[]>([]);
  const wallEnd = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);
  const seeded = useRef(false);
  const timers = useRef<number[]>([]);

  const comp = comps.find((c) => c.id === compId) ?? null;
  const current = renders.find((r) => r.id === selected) ?? null;

  useEffect(() => {
    if (!visible) return;
    let gone = false;
    host
      .compositions()
      .then((data) => {
        if (gone) return;
        setComps(data.items);
        setActiveId(data.activeId);
        setCompId((id) => (id !== null && data.items.some((c) => c.id === id) ? id : data.activeId));
        const active = data.items.find((c) => c.id === data.activeId);
        if (seeded.current || !active) return;
        seeded.current = true;
        const now = Date.now();
        const made: Message[] = [];
        const done: Render[] = [];
        SEED_PROMPTS.forEach((text, i) => {
          const at = new Date(now - (SEED_PROMPTS.length - i) * 11 * 60000);
          made.push({ id: nextId.current++, role: 'user', text, comp: active.name, at });
          const render: Render = {
            id: nextId.current++,
            version: i + 1,
            comp: active,
            prompt: text,
            at: new Date(at.getTime() + 95000),
            status: 'ready',
            progress: 1,
            hue: (200 + i * 70) % 360,
          };
          done.push(render);
          made.push({
            id: nextId.current++,
            role: 'studio',
            text: 'Done. v' + render.version + ' of ' + active.name + ' is ready to preview.',
            at: render.at,
          });
        });
        setMessages(made);
        setRenders(done);
        setSelected(done[done.length - 1].id);
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [visible, host]);

  useEffect(() => {
    wallEnd.current?.scrollIntoView({ block: 'end' });
  }, [messages]);

  useEffect(() => {
    if (!playing || !current) return;
    const timer = window.setInterval(() => {
      setPos((p) => {
        if (p + 0.1 >= current.comp.duration) {
          setPlaying(false);
          return current.comp.duration;
        }
        return p + 0.1;
      });
    }, 100);
    return () => clearInterval(timer);
  }, [playing, current]);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((t) => clearInterval(t));
  }, []);

  const send = () => {
    const text = prompt.trim();
    if (!text || !comp) return;
    const version = renders.filter((r) => r.comp.id === comp.id).length + 1;
    const render: Render = {
      id: nextId.current++,
      version,
      comp,
      prompt: text,
      at: new Date(),
      status: 'rendering',
      progress: 0,
      hue: (renders.length * 70 + 340) % 360,
    };
    const reply = nextId.current++;
    setMessages((m) => [
      ...m,
      { id: nextId.current++, role: 'user', text, comp: comp.name, files: files.length ? files : undefined, at: new Date() },
      { id: reply, role: 'studio', text: 'Rendering v' + version + ' of ' + comp.name + ' in the cloud…', at: new Date() },
    ]);
    setRenders((r) => [render, ...r]);
    setSelected(render.id);
    setPlaying(false);
    setPos(0);
    setPrompt('');
    setFiles([]);
    const timer = window.setInterval(() => {
      setRenders((list) =>
        list.map((r) => {
          if (r.id !== render.id) return r;
          const progress = Math.min(1, r.progress + 0.03);
          if (progress < 1) return { ...r, progress };
          clearInterval(timer);
          setMessages((m) =>
            m.map((msg) =>
              msg.id === reply ? { ...msg, text: 'Done. v' + version + ' of ' + comp.name + ' is ready to preview.', at: new Date() } : msg,
            ),
          );
          return { ...r, progress: 1, status: 'ready', at: new Date() };
        }),
      );
    }, 120);
    timers.current.push(timer);
  };

  const attach = (kind: 'file' | 'image' | 'video') => {
    setAddOpen(false);
    const types = kind === 'image' ? ['png', 'jpg', 'jpeg', 'webp'] : kind === 'video' ? ['mp4', 'mov', 'webm'] : undefined;
    const picked = services.chooseFile('Add to the prompt', services.store.get('studioFolder', ''), types);
    if (!picked) return;
    services.store.set('studioFolder', services.files.dirname(picked));
    setFiles((f) => (f.includes(picked) ? f : [...f, picked]));
  };

  const baseName = (path: string) => path.split(/[\\/]/).pop() ?? path;

  const onPromptKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  const play = (r: Render) => {
    if (r.status !== 'ready') {
      setSelected(r.id);
      return;
    }
    if (selected !== r.id) {
      setSelected(r.id);
      setPos(0);
      setPlaying(true);
    } else {
      setPlaying((p) => !p);
    }
  };

  const remove = (r: Render) => {
    const rest = renders.filter((x) => x.id !== r.id);
    setRenders(rest);
    if (selected === r.id) {
      setSelected(rest[0]?.id ?? null);
      setPlaying(false);
      setPos(0);
    }
  };

  const importRender = (r: Render) => {
    setMessages((m) => [
      ...m,
      { id: nextId.current++, role: 'studio', text: 'Importing v' + r.version + ' of ' + r.comp.name + ' into After Effects…', at: new Date() },
    ]);
    const timer = window.setTimeout(() => {
      setMessages((m) => [
        ...m,
        { id: nextId.current++, role: 'studio', text: 'Imported as "' + r.comp.name + ' v' + r.version + '" next to the original.', at: new Date() },
      ]);
    }, 900);
    timers.current.push(timer);
  };

  const q = query.trim().toLowerCase();
  const choices = comps
    .filter((c) => !q || c.name.toLowerCase().includes(q))
    .sort((a, b) => Number(b.id === activeId) - Number(a.id === activeId) || a.name.localeCompare(b.name));

  const posterStyle = (r: Render) => ({
    background: 'linear-gradient(135deg, hsl(' + r.hue + ' 45% 38%), hsl(' + ((r.hue + 50) % 360) + ' 50% 16%))',
  });

  return (
    <div className="st-view" data-studio>
      <section className="st-chat" aria-label="Prompts">
        <div className="st-chat-head">
          <div className="menu-anchor" ref={menuRoot}>
            <button
              className="st-comp"
              aria-haspopup="menu"
              aria-expanded={open}
              title="The composition prompts apply to"
              onClick={() => setOpen(!open)}
              data-studio-comp
            >
              <Icon name="film" />
              <span className="ellipsis">{comp ? comp.name : 'Choose a composition'}</span>
              <Icon name="caret" />
            </button>
            {open && (
              <div className="menu down st-comp-menu" role="menu">
                <div className="searchfield">
                  <Icon name="search" />
                  <input
                    type="search"
                    placeholder="Name"
                    aria-label="Search compositions"
                    autoFocus
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
                <div className="st-comp-list">
                  {choices.map((c) => (
                    <button
                      key={c.id}
                      role="menuitemradio"
                      aria-checked={c.id === compId}
                      onClick={() => {
                        setCompId(c.id);
                        setOpen(false);
                        setQuery('');
                      }}
                      data-studio-pick={c.id}
                    >
                      <span className="ellipsis">{c.name}</span>
                      {c.id === activeId && <span className="st-tag">active</span>}
                      {c.id === compId && <Icon name="ok" className="st-check" />}
                    </button>
                  ))}
                  {!choices.length && <p className="muted st-none">No composition matches.</p>}
                </div>
              </div>
            )}
          </div>
          {comp && <span className="muted ellipsis st-comp-meta">{compMeta(comp)}</span>}
        </div>

        <div className="st-wall" data-studio-wall>
          {messages.length === 0 && (
            <div className="st-empty">
              <strong>Describe a change</strong>
              <p>Blitframe Studio renders a new take of the composition in the cloud for every prompt.</p>
            </div>
          )}
          {messages.map((m) => (
            <div key={m.id} className={'st-msg ' + m.role}>
              <div className="st-bubble">
                {m.text}
                {m.files && (
                  <div className="st-files">
                    {m.files.map((f) => (
                      <span key={f} className="st-file" title={f}>
                        <Icon name="file" />
                        <span className="ellipsis">{baseName(f)}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div className="st-when">
                {m.comp ? m.comp + ' · ' : ''}
                {clock(m.at)}
              </div>
            </div>
          ))}
          <div ref={wallEnd} />
        </div>

        <div className="st-compose">
          {files.length > 0 && (
            <div className="st-files">
              {files.map((f) => (
                <span key={f} className="st-file" title={f}>
                  <Icon name="file" />
                  <span className="ellipsis">{baseName(f)}</span>
                  <button className="icon" aria-label={'Remove ' + baseName(f)} onClick={() => setFiles((list) => list.filter((x) => x !== f))}>
                    <Icon name="close" />
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="st-compose-row">
            <div className="menu-anchor" ref={addRoot}>
              <button
                className="icon framed st-add"
                aria-label="Add to the prompt"
                title="Add to the prompt"
                aria-haspopup="menu"
                aria-expanded={addOpen}
                disabled={!comp}
                onClick={() => setAddOpen(!addOpen)}
                data-studio-add
              >
                <Icon name="plus" />
              </button>
              {addOpen && (
                <div className="menu up" role="menu">
                  <button role="menuitem" onClick={() => attach('file')}>
                    Add a file…
                  </button>
                  <button role="menuitem" onClick={() => attach('image')}>
                    Add an image…
                  </button>
                  <button role="menuitem" onClick={() => attach('video')}>
                    Add a video…
                  </button>
                </div>
              )}
            </div>
            <textarea
              rows={2}
              placeholder={comp ? 'What should change in ' + comp.name + '?' : 'Choose a composition first'}
              aria-label="Prompt"
              value={prompt}
              disabled={!comp}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={onPromptKey}
              data-studio-prompt
            />
          </div>
        </div>
      </section>

      <section className="st-side" aria-label="Renders">
        <div className="st-player" data-studio-player>
          {!current && (
            <div className="st-empty">
              <strong>No render selected</strong>
              <p>Pick one from the stack below, or send a prompt.</p>
            </div>
          )}
          {current && (
            <div className="st-screen" style={posterStyle(current)} onClick={() => play(current)}>
              <div className="st-screen-label">
                <strong>{current.comp.name}</strong>
                <span>v{current.version}</span>
              </div>
              {current.status === 'rendering' ? (
                <div
                  className="st-progress"
                  role="progressbar"
                  aria-valuenow={Math.round(current.progress * 100)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <Icon name="spinner" className="spin" />
                  <span>Rendering… {Math.round(current.progress * 100)}%</span>
                  <div className="st-bar">
                    <div style={{ width: current.progress * 100 + '%' }} />
                  </div>
                </div>
              ) : (
                !playing && (
                  <div className="st-big-play">
                    <Icon name="play" />
                  </div>
                )
              )}
            </div>
          )}
          <div className="st-controls">
            <button
              className="icon"
              aria-label={playing ? 'Pause' : 'Play'}
              disabled={!current || current.status !== 'ready'}
              onClick={() => current && play(current)}
            >
              <Icon name={playing ? 'pause' : 'play'} />
            </button>
            <input
              type="range"
              aria-label="Position"
              min={0}
              max={current?.comp.duration ?? 1}
              step={0.01}
              value={current ? pos : 0}
              disabled={!current || current.status !== 'ready'}
              onChange={(e) => setPos(Number(e.target.value))}
            />
            <span className="st-time">
              {formatTime(current ? pos : 0)} / {formatTime(current?.comp.duration ?? 0)}
            </span>
          </div>
        </div>

        <div className="st-stack">
          <div className="st-stack-head">
            <strong>Renders</strong>
            <span className="muted">{renders.length ? renders.length : 'none yet'}</span>
          </div>
          {renders.length === 0 && (
            <div className="st-empty">
              <p>Renders you make appear here, newest first.</p>
            </div>
          )}
          <ul className="st-renders">
            {renders.map((r) => (
              <li key={r.id} className={'st-render' + (r.id === selected ? ' picked' : '')} data-studio-render-item={r.id}>
                <button className="st-render-main" onClick={() => play(r)} aria-label={'Play v' + r.version + ' of ' + r.comp.name}>
                  <div className="st-thumb" style={posterStyle(r)}>
                    {r.status === 'rendering' ? <Icon name="spinner" className="spin" /> : <span>{formatTime(r.comp.duration)}</span>}
                  </div>
                  <div className="st-render-text">
                    <div className="st-render-title">
                      <strong>v{r.version}</strong> {r.comp.name}
                      <span className="muted"> · {clock(r.at)}</span>
                    </div>
                    <div className="st-render-prompt ellipsis">
                      {r.status === 'rendering' ? 'Rendering… ' + Math.round(r.progress * 100) + '%' : r.prompt}
                    </div>
                  </div>
                </button>
                <button
                  className="icon lime"
                  title={'Import v' + r.version + ' into After Effects'}
                  aria-label={'Import v' + r.version + ' of ' + r.comp.name}
                  disabled={r.status !== 'ready'}
                  onClick={() => importRender(r)}
                  data-studio-import={r.id}
                >
                  <Icon name="download" />
                </button>
                <button
                  className="icon"
                  title={'Delete v' + r.version}
                  aria-label={'Delete v' + r.version + ' of ' + r.comp.name}
                  onClick={() => remove(r)}
                  data-studio-delete={r.id}
                >
                  <Icon name="trash" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
