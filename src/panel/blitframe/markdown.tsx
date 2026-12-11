import type { ReactNode } from 'react';

// The part of Markdown agents write in a short reply: paragraphs, lists, tables, code blocks, **bold**, *italic*, `code` and links.
export function Markdown({ text, onLink }: { text: string; onLink: (url: string) => void }) {
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; start: number; items: string[] } | null = null;
  let para: string[] = [];
  let table: string[][] = [];
  let code: string[] | null = null;

  const flushPara = () => {
    if (para.length) blocks.push(<p key={blocks.length}>{inline(para.join('\n'), onLink)}</p>);
    para = [];
  };
  const flushTable = () => {
    if (!table.length) return;
    const [head, ...rows] = table;
    blocks.push(
      <div className="md-table" key={blocks.length}>
        <table>
          <thead>
            <tr>
              {head.map((c, i) => (
                <th key={i}>{inline(c, onLink)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                {r.map((c, j) => (
                  <td key={j}>{inline(c, onLink)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>,
    );
    table = [];
  };
  const flushList = () => {
    if (!list) return;
    const items = list.items.map((item, i) => <li key={i}>{inline(item, onLink)}</li>);
    blocks.push(
      list.ordered ? (
        <ol key={blocks.length} start={list.start}>
          {items}
        </ol>
      ) : (
        <ul key={blocks.length}>{items}</ul>
      ),
    );
    list = null;
  };

  for (const line of text.split('\n')) {
    if (/^\s*```/.test(line)) {
      flushPara();
      flushList();
      flushTable();
      if (code) blocks.push(<pre key={blocks.length}>{code.join('\n')}</pre>);
      code = code ? null : [];
      continue;
    }
    if (code) {
      code.push(line);
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line)) {
      flushPara();
      flushList();
      const cells = line
        .trim()
        .slice(1, -1)
        .split('|')
        .map((c) => c.trim());
      if (!cells.every((c) => /^:?-+:?$/.test(c))) table.push(cells);
      continue;
    }
    flushTable();
    const item = /^\s*(?:([-*•])|(\d+)[.)])\s+(.*)$/.exec(line);
    if (item) {
      flushPara();
      const ordered = !item[1];
      if (list && list.ordered !== ordered) flushList();
      list ??= { ordered, start: ordered ? Number(item[2]) : 1, items: [] };
      list.items.push(item[3]);
    } else if (!line.trim()) {
      flushPara();
      flushList();
    } else if (list && /^\s{2,}/.test(line)) {
      list.items[list.items.length - 1] += ' ' + line.trim();
    } else {
      flushList();
      para.push(line.replace(/^#{1,6}\s+/, ''));
    }
  }
  flushPara();
  flushList();
  flushTable();
  if (code) blocks.push(<pre key={blocks.length}>{(code as string[]).join('\n')}</pre>);
  return <>{blocks}</>;
}

const TOKEN = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(\[[^\]\n]+\]\(https?:\/\/[^)\s]+\))|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])|(\*[^*\s][^*\n]*\*)/g;

function inline(text: string, onLink: (url: string) => void): ReactNode[] {
  const out: ReactNode[] = [];
  let at = 0;
  for (const m of text.matchAll(TOKEN)) {
    if (m.index > at) out.push(text.slice(at, m.index));
    const [whole, code, bold, link, url, em] = m;
    const key = out.length;
    if (code) out.push(<code key={key}>{code.slice(1, -1)}</code>);
    else if (bold) out.push(<strong key={key}>{bold.slice(2, -2)}</strong>);
    else if (em) out.push(<em key={key}>{em.slice(1, -1)}</em>);
    else {
      const [label, href] = link ? [link.slice(1, link.indexOf('](')), link.slice(link.indexOf('](') + 2, -1)] : [url, url];
      out.push(
        <a
          key={key}
          href={href}
          onClick={(e) => {
            e.preventDefault();
            onLink(href);
          }}
        >
          {label}
        </a>,
      );
    }
    at = m.index + whole.length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}
