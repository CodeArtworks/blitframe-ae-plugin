import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Markdown } from '../../src/panel/blitframe/markdown';

describe('agent replies', () => {
  it('shows a table as a table', () => {
    const text = 'Layers:\n\n| Layer | Text |\n|---|---|\n| CTA | **RESERVE** |\n\nDone.';
    const html = renderToStaticMarkup(createElement(Markdown, { text, onLink: () => undefined }));
    expect(html).toContain('<th>Layer</th>');
    expect(html).toContain('<td><strong>RESERVE</strong></td>');
    expect(html).not.toContain('---');
    expect(html).toContain('<p>Done.</p>');
  });

  it('keeps a code block as written and a split list numbered on', () => {
    const text = '```\n# download it\n- run | this |\n```\n1. Changed it\n\nThen:\n\n2. Rendered it';
    const html = renderToStaticMarkup(createElement(Markdown, { text, onLink: () => undefined }));
    expect(html).toContain('<pre># download it\n- run | this |</pre>');
    expect(html).toContain('<ol start="2"><li>Rendered it</li></ol>');
  });
});
