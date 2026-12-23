import { describe, expect, it } from 'vitest';
import {
  escapeHtml,
  parseMarkdownBlocks,
  renderMarkdownToHtml,
  sanitizeUrl,
  toggleChecklistLine,
} from './markdownParser';

describe('markdownParser', () => {
  it('escapes raw HTML tags and attributes to prevent XSS', () => {
    const malicious =
      `<script>alert("xss")</script>\n\n<img src="x" onerror="alert(1)" />\n\n[жми](javascript:alert(1)) [док](https://example.com)`;
    const html = renderMarkdownToHtml(malicious);

    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('href="javascript:');
    expect(html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=&quot;x&quot; onerror=&quot;alert(1)&quot; /&gt;');
    expect(html).toContain('<a href="https://example.com"');

    expect(escapeHtml(`a & b < c > d "e" 'f'`)).toBe(
      'a &amp; b &lt; c &gt; d &quot;e&quot; &#39;f&#39;'
    );
    expect(sanitizeUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeUrl('https://example.com/docs')).toBe('https://example.com/docs');
  });

  it('renders headings h1, h2, h3 and inline formatting', () => {
    const md = '# Заголовок 1\n## Подзаголовок 2\n### Раздел 3\n\nТекст **жирный**, *курсив*, `код` и ==выделение==.';
    const html = renderMarkdownToHtml(md);

    expect(html).toContain('<h1>Заголовок 1</h1>');
    expect(html).toContain('<h2>Подзаголовок 2</h2>');
    expect(html).toContain('<h3>Раздел 3</h3>');
    expect(html).toContain('<strong>жирный</strong>');
    expect(html).toContain('<em>курсив</em>');
    expect(html).toContain('<code class="md-inline-code">код</code>');
    expect(html).toContain('<mark class="md-highlight">выделение</mark>');
  });

  it('renders bullet lists, numbered lists, and blockquotes', () => {
    const md = [
      '- Первый пункт',
      '- Второй пункт',
      '',
      '1. Шаг один',
      '2. Шаг два',
      '',
      '> Важная цитата из лекции',
    ].join('\n');

    const html = renderMarkdownToHtml(md);
    expect(html).toContain('<ul><li>Первый пункт</li><li>Второй пункт</li></ul>');
    expect(html).toContain('<ol><li>Шаг один</li><li>Шаг два</li></ol>');
    expect(html).toContain('<blockquote class="md-blockquote">Важная цитата из лекции</blockquote>');
  });

  it('renders fenced code blocks without interpreting markdown inside', () => {
    const md = '```ts\nconst x = "**not bold**";\nif (x < "z") {}\n```';
    const html = renderMarkdownToHtml(md);

    expect(html).toContain('<pre class="md-code-block"><code data-lang="ts">');
    expect(html).toContain('**not bold**');
    expect(html).not.toContain('<strong>');
    expect(html).toContain('&lt; &quot;z&quot;');
  });

  it('parses and toggles checklists accurately (including bare [ ] and [])', () => {
    const md = '- [ ] Повторить формулу\n- [x] Сделать тест\n[ ] Без дефиса\n[] Пустой';
    const blocks = parseMarkdownBlocks(md);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].type).toBe('checklist');

    const html = renderMarkdownToHtml(md);
    expect(html).toContain('data-checked="false"');
    expect(html).toContain('data-checked="true"');
    expect(html).toContain('Повторить формулу');
    expect(html).toContain('Без дефиса');
    expect(html).toContain('Пустой');

    const toggled = toggleChecklistLine(md, 0);
    expect(toggled).toBe('- [x] Повторить формулу\n- [x] Сделать тест\n[ ] Без дефиса\n[] Пустой');

    const toggledBare = toggleChecklistLine(md, 3);
    expect(toggledBare).toBe('- [ ] Повторить формулу\n- [x] Сделать тест\n[ ] Без дефиса\n[x] Пустой');
  });

  it('parses formula blocks and keeps identifiers with underscores intact', () => {
    const md = '$$\nV = (1/3) · S_осн · h\n$$\n\nФормула $S_осн = a^2$';
    const html = renderMarkdownToHtml(md);

    expect(html).toContain('<div class="md-formula-block">V = (1/3) · S_осн · h</div>');
    expect(html).toContain('<span class="md-formula-inline">S_осн = a^2</span>');
  });
});
