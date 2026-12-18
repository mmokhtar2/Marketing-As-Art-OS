import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Markdown from '@/components/Markdown';

describe('Markdown', () => {
  it('renders bold and lists', () => {
    const html = renderToStaticMarkup(createElement(Markdown, null, '**Hi**\n\n- a\n- b'));
    expect(html).toContain('<strong');
    expect(html).toContain('<li>');
    expect(html).not.toContain('**');
  });
  it('never emits script, handlers or javascript: links', () => {
    const html = renderToStaticMarkup(
      createElement(Markdown, null, '<script>alert(1)</script><img src=x onerror=alert(1)> [x](javascript:alert(1))'),
    );
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/onerror/i);
    expect(html).not.toMatch(/href="javascript:/i);
  });
});
