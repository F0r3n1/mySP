export type InlineToken =
  | { type: 'text'; value: string }
  | { type: 'bold'; children: InlineToken[] }
  | { type: 'italic'; children: InlineToken[] }
  | { type: 'code'; value: string }
  | { type: 'highlight'; children: InlineToken[] }
  | { type: 'formula'; value: string }
  | { type: 'link'; label: string; href: string };

export interface ChecklistItem {
  checked: boolean;
  text: string;
  lineIndex: number;
}

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; text: string }
  | { type: 'code'; language: string; code: string }
  | { type: 'formula'; content: string }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'checklist'; items: ChecklistItem[] }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'hr' }
  | { type: 'paragraph'; text: string };

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeUrl(rawUrl: string): string | null {
  const cleaned = rawUrl.replace(/[\u0000-\u0020\u007F]/g, '').trim();
  if (!cleaned) return null;

  if (cleaned.startsWith('#')) return cleaned;
  if (cleaned.startsWith('/') && !cleaned.startsWith('//')) return cleaned;

  const lower = cleaned.toLowerCase();
  if (
    lower.startsWith('https://') ||
    lower.startsWith('http://') ||
    lower.startsWith('mailto:')
  ) {
    return cleaned;
  }

  return null;
}

function isWordChar(ch: string | undefined): boolean {
  if (!ch) return false;
  return /[\p{L}\p{N}_]/u.test(ch);
}

function findClosingInlineFormula(text: string, openIndex: number): number {
  const start = openIndex + 1;
  if (start >= text.length || /\s/.test(text[start])) return -1;

  for (let i = start; i < text.length; i++) {
    if (text[i] === '\n') return -1;
    if (text[i] === '$' && text[i - 1] !== '\\') {
      if (i === start) return -1;
      if (/\s/.test(text[i - 1])) return -1;
      // Avoid breaking currency pairs like "$50 $60"
      if (text[i + 1] && /\d/.test(text[i + 1])) return -1;
      return i;
    }
  }
  return -1;
}

export function parseInlineTokens(text: string, depth = 0): InlineToken[] {
  if (!text) return [];
  if (depth > 8) return [{ type: 'text', value: text }];

  const tokens: InlineToken[] = [];
  let buffer = '';
  let i = 0;

  const flushBuffer = () => {
    if (buffer) {
      tokens.push({ type: 'text', value: buffer });
      buffer = '';
    }
  };

  while (i < text.length) {
    const ch = text[i];

    // Escaped character like \* or \`
    if (ch === '\\' && i + 1 < text.length && /[\\`*_{}[\]()#+\-.!=$]/.test(text[i + 1])) {
      buffer += text[i + 1];
      i += 2;
      continue;
    }

    // Inline code: `code`
    if (ch === '`') {
      const end = text.indexOf('`', i + 1);
      if (end > i + 1 && !text.slice(i + 1, end).includes('\n')) {
        flushBuffer();
        tokens.push({ type: 'code', value: text.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }

    // Highlight: ==text==
    if (text.startsWith('==', i)) {
      const end = text.indexOf('==', i + 2);
      if (end > i + 2) {
        flushBuffer();
        const inner = text.slice(i + 2, end);
        tokens.push({ type: 'highlight', children: parseInlineTokens(inner, depth + 1) });
        i = end + 2;
        continue;
      }
    }

    // Inline formula: $expr$
    if (ch === '$' && text[i + 1] !== '$') {
      const end = findClosingInlineFormula(text, i);
      if (end > i + 1) {
        flushBuffer();
        tokens.push({ type: 'formula', value: text.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }

    // Bold: **text** or __text__
    if (text.startsWith('**', i) || text.startsWith('__', i)) {
      const marker = text.slice(i, i + 2);
      const canOpen =
        marker === '**' || (!isWordChar(text[i - 1]) && !/\s/.test(text[i + 2] ?? ''));
      if (canOpen) {
        const end = text.indexOf(marker, i + 2);
        if (end > i + 2) {
          flushBuffer();
          const inner = text.slice(i + 2, end);
          tokens.push({ type: 'bold', children: parseInlineTokens(inner, depth + 1) });
          i = end + 2;
          continue;
        }
      }
    }

    // Italic: *text* or _text_
    if ((ch === '*' || ch === '_') && text[i + 1] !== ch) {
      const canOpen =
        ch === '*'
          ? !/\s/.test(text[i + 1] ?? '')
          : !isWordChar(text[i - 1]) && !/\s/.test(text[i + 1] ?? '');

      if (canOpen) {
        let end = -1;
        for (let j = i + 1; j < text.length; j++) {
          if (text[j] === '\n') break;
          if (text[j] === ch && text[j + 1] !== ch && text[j - 1] !== '\\') {
            if (ch === '_' && isWordChar(text[j + 1])) continue;
            if (!/\s/.test(text[j - 1])) {
              end = j;
              break;
            }
          }
        }
        if (end > i + 1) {
          flushBuffer();
          const inner = text.slice(i + 1, end);
          tokens.push({ type: 'italic', children: parseInlineTokens(inner, depth + 1) });
          i = end + 1;
          continue;
        }
      }
    }

    // Link: [label](url)
    if (ch === '[') {
      const closeBracket = text.indexOf(']', i + 1);
      if (closeBracket > i + 1 && text[closeBracket + 1] === '(') {
        const closeParen = text.indexOf(')', closeBracket + 2);
        if (closeParen > closeBracket + 2) {
          const label = text.slice(i + 1, closeBracket);
          const rawHref = text.slice(closeBracket + 2, closeParen);
          const safeHref = sanitizeUrl(rawHref);
          if (safeHref) {
            flushBuffer();
            tokens.push({ type: 'link', label, href: safeHref });
            i = closeParen + 1;
            continue;
          }
        }
      }
    }

    buffer += ch;
    i += 1;
  }

  flushBuffer();
  return tokens;
}

const HEADING_RE = /^(#{1,4})\s+(.+)$/;
const FENCE_RE = /^```([\w-]*)\s*$/;
const FORMULA_SINGLE_RE = /^\$\$(.+?)\$\$\s*$/;
const FORMULA_FENCE_RE = /^\$\$\s*$/;
const HR_RE = /^(?:---+|\*\*\*+|___+)\s*$/;
const BLOCKQUOTE_RE = /^>\s?(.*)$/;
const CHECKLIST_RE = /^\s*(?:[-*+]\s+)?\[([ xX]?)\](?!\()(.*)$/;
const BULLET_RE = /^\s*[-*+]\s+(.+)$/;
const ORDERED_RE = /^\s*\d+\.\s+(.+)$/;

function isBlockBoundary(line: string): boolean {
  return (
    line.trim() === '' ||
    FENCE_RE.test(line) ||
    FORMULA_SINGLE_RE.test(line) ||
    FORMULA_FENCE_RE.test(line) ||
    HEADING_RE.test(line) ||
    HR_RE.test(line) ||
    BLOCKQUOTE_RE.test(line) ||
    CHECKLIST_RE.test(line) ||
    BULLET_RE.test(line) ||
    ORDERED_RE.test(line)
  );
}

export function parseMarkdownBlocks(markdown: string): MarkdownBlock[] {
  const normalized = markdown.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim() === '') {
      i += 1;
      continue;
    }

    // Fenced code block (or ```formula / ```math block)
    const fenceMatch = FENCE_RE.exec(line);
    if (fenceMatch) {
      const language = fenceMatch[1].trim().toLowerCase();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && /^```\s*$/.test(lines[i])) {
        i += 1;
      }

      if (language === 'formula' || language === 'math') {
        blocks.push({ type: 'formula', content: codeLines.join('\n') });
      } else {
        blocks.push({ type: 'code', language, code: codeLines.join('\n') });
      }
      continue;
    }

    // Single-line formula block: $$ E = mc^2 $$
    const singleFormulaMatch = FORMULA_SINGLE_RE.exec(line);
    if (singleFormulaMatch) {
      blocks.push({ type: 'formula', content: singleFormulaMatch[1].trim() });
      i += 1;
      continue;
    }

    // Multi-line formula block: $$ ... $$
    if (FORMULA_FENCE_RE.test(line)) {
      const formulaLines: string[] = [];
      i += 1;
      while (i < lines.length && !FORMULA_FENCE_RE.test(lines[i])) {
        formulaLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && FORMULA_FENCE_RE.test(lines[i])) {
        i += 1;
      }
      blocks.push({ type: 'formula', content: formulaLines.join('\n') });
      continue;
    }

    // Heading (#, ##, ###, ####)
    const headingMatch = HEADING_RE.exec(line);
    if (headingMatch) {
      const level = Math.min(4, headingMatch[1].length) as 1 | 2 | 3 | 4;
      blocks.push({ type: 'heading', level, text: headingMatch[2].trim() });
      i += 1;
      continue;
    }

    // Horizontal rule
    if (HR_RE.test(line)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // Blockquote
    if (BLOCKQUOTE_RE.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length) {
        const qMatch = BLOCKQUOTE_RE.exec(lines[i]);
        if (!qMatch) break;
        quoteLines.push(qMatch[1]);
        i += 1;
      }
      blocks.push({ type: 'blockquote', lines: quoteLines });
      continue;
    }

    // Checklist (- [ ] / - [x])
    if (CHECKLIST_RE.test(line)) {
      const items: ChecklistItem[] = [];
      while (i < lines.length) {
        const cMatch = CHECKLIST_RE.exec(lines[i]);
        if (!cMatch) break;
        items.push({
          checked: cMatch[1].toLowerCase() === 'x',
          text: (cMatch[2] ?? '').trimStart(),
          lineIndex: i,
        });
        i += 1;
      }
      blocks.push({ type: 'checklist', items });
      continue;
    }

    // Bullet list
    if (BULLET_RE.test(line)) {
      const items: string[] = [];
      while (i < lines.length && !CHECKLIST_RE.test(lines[i])) {
        const bMatch = BULLET_RE.exec(lines[i]);
        if (!bMatch) break;
        items.push(bMatch[1]);
        i += 1;
      }
      blocks.push({ type: 'list', ordered: false, items });
      continue;
    }

    // Numbered list
    if (ORDERED_RE.test(line)) {
      const items: string[] = [];
      while (i < lines.length) {
        const oMatch = ORDERED_RE.exec(lines[i]);
        if (!oMatch) break;
        items.push(oMatch[1]);
        i += 1;
      }
      blocks.push({ type: 'list', ordered: true, items });
      continue;
    }

    // Paragraph
    const paraLines: string[] = [];
    while (i < lines.length && !isBlockBoundary(lines[i])) {
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push({ type: 'paragraph', text: paraLines.join('\n') });
  }

  return blocks;
}

function renderInlineTokensToHtml(tokens: InlineToken[]): string {
  return tokens
    .map((token) => {
      switch (token.type) {
        case 'text':
          return escapeHtml(token.value).replace(/\n/g, '<br />');
        case 'bold':
          return `<strong>${renderInlineTokensToHtml(token.children)}</strong>`;
        case 'italic':
          return `<em>${renderInlineTokensToHtml(token.children)}</em>`;
        case 'code':
          return `<code class="md-inline-code">${escapeHtml(token.value)}</code>`;
        case 'highlight':
          return `<mark class="md-highlight">${renderInlineTokensToHtml(token.children)}</mark>`;
        case 'formula':
          return `<span class="md-formula-inline">${escapeHtml(token.value)}</span>`;
        case 'link':
          return `<a href="${escapeHtml(token.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(token.label)}</a>`;
      }
    })
    .join('');
}

export function renderInlineHtml(text: string): string {
  return renderInlineTokensToHtml(parseInlineTokens(text));
}

export function renderMarkdownToHtml(markdown: string): string {
  const blocks = parseMarkdownBlocks(markdown);

  return blocks
    .map((block) => {
      switch (block.type) {
        case 'heading': {
          const tag = `h${block.level}`;
          return `<${tag}>${renderInlineHtml(block.text)}</${tag}>`;
        }
        case 'code': {
          const langAttr = block.language
            ? ` data-lang="${escapeHtml(block.language)}"`
            : '';
          return `<pre class="md-code-block"><code${langAttr}>${escapeHtml(block.code)}</code></pre>`;
        }
        case 'formula':
          return `<div class="md-formula-block">${escapeHtml(block.content).replace(/\n/g, '<br />')}</div>`;
        case 'blockquote':
          return `<blockquote class="md-blockquote">${block.lines
            .map((line) => renderInlineHtml(line))
            .join('<br />')}</blockquote>`;
        case 'checklist': {
          const itemsHtml = block.items
            .map((item) => {
              const checkedAttr = item.checked ? ' checked' : '';
              return `<li class="md-checklist-item" data-checked="${item.checked}"><input type="checkbox" disabled${checkedAttr} /><span>${renderInlineHtml(item.text)}</span></li>`;
            })
            .join('');
          return `<ul class="md-checklist">${itemsHtml}</ul>`;
        }
        case 'list': {
          const tag = block.ordered ? 'ol' : 'ul';
          const itemsHtml = block.items
            .map((item) => `<li>${renderInlineHtml(item)}</li>`)
            .join('');
          return `<${tag}>${itemsHtml}</${tag}>`;
        }
        case 'hr':
          return '<hr />';
        case 'paragraph':
          return `<p>${renderInlineHtml(block.text)}</p>`;
      }
    })
    .join('\n');
}

export function toggleChecklistLine(markdown: string, lineIndex: number): string {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  if (lineIndex < 0 || lineIndex >= lines.length) return markdown;

  const line = lines[lineIndex];
  const match = /^(\s*(?:[-*+]\s+)?\[)([ xX]?)(\](?!\().*)$/.exec(line);
  if (!match) return markdown;

  const nextMark = match[2].toLowerCase() === 'x' ? ' ' : 'x';
  lines[lineIndex] = `${match[1]}${nextMark}${match[3]}`;
  return lines.join('\n');
}
