import React, { useMemo } from 'react';
import {
  parseInlineTokens,
  parseMarkdownBlocks,
  toggleChecklistLine,
  type InlineToken,
} from './markdownParser';

interface MarkdownPreviewProps {
  markdown: string;
  onChangeMarkdown?: (nextMarkdown: string) => void;
  emptyPlaceholder?: string;
}

function renderInlineNodes(tokens: InlineToken[], keyPrefix: string): React.ReactNode[] {
  return tokens.map((token, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (token.type) {
      case 'text': {
        const parts = token.value.split('\n');
        if (parts.length === 1) return <React.Fragment key={key}>{token.value}</React.Fragment>;
        return (
          <React.Fragment key={key}>
            {parts.map((part, pIdx) => (
              <React.Fragment key={`${key}-p-${pIdx}`}>
                {pIdx > 0 && <br />}
                {part}
              </React.Fragment>
            ))}
          </React.Fragment>
        );
      }
      case 'bold':
        return (
          <strong key={key} className="font-semibold" style={{ color: 'var(--ink-primary)' }}>
            {renderInlineNodes(token.children, key)}
          </strong>
        );
      case 'italic':
        return (
          <em key={key} className="italic">
            {renderInlineNodes(token.children, key)}
          </em>
        );
      case 'code':
        return (
          <code
            key={key}
            className="font-mono-code text-[0.86em] px-1.5 py-0.5 rounded-[7px]"
            style={{
              backgroundColor: 'var(--glass-surface-subtle)',
              border: '1px solid var(--glass-border)',
              color: 'var(--accent-primary)',
            }}
          >
            {token.value}
          </code>
        );
      case 'highlight':
        return (
          <mark
            key={key}
            className="px-1 py-0.5 rounded-[6px]"
            style={{
              backgroundColor: 'var(--semantic-warning-soft)',
              color: 'var(--ink-primary)',
            }}
          >
            {renderInlineNodes(token.children, key)}
          </mark>
        );
      case 'formula':
        return (
          <span
            key={key}
            className="font-mono-code text-[0.9em] px-1.5 py-0.5 rounded-[7px]"
            style={{
              backgroundColor: 'var(--accent-soft)',
              color: 'var(--ink-primary)',
            }}
          >
            {token.value}
          </span>
        );
      case 'link':
        return (
          <a
            key={key}
            href={token.href}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 hover:opacity-80"
            style={{ color: 'var(--accent-primary)' }}
          >
            {token.label}
          </a>
        );
    }
  });
}

export const MarkdownPreview: React.FC<MarkdownPreviewProps> = ({
  markdown,
  onChangeMarkdown,
  emptyPlaceholder = 'Пустой конспект — переключитесь в редактор, чтобы добавить записи.',
}) => {
  const blocks = useMemo(() => parseMarkdownBlocks(markdown), [markdown]);

  if (blocks.length === 0) {
    return (
      <div className="text-xs italic py-4" style={{ color: 'var(--ink-muted)' }}>
        {emptyPlaceholder}
      </div>
    );
  }

  return (
    <div className="space-y-3 text-sm leading-relaxed" style={{ color: 'var(--ink-primary)' }}>
      {blocks.map((block, idx) => {
        const key = `block-${idx}`;
        switch (block.type) {
          case 'heading': {
            const cls =
              block.level === 1
                ? 'text-xl font-semibold tracking-tight pb-1.5 border-b'
                : block.level === 2
                  ? 'text-base font-semibold pt-1'
                  : block.level === 3
                    ? 'text-sm font-semibold pt-0.5'
                    : 'text-xs font-semibold uppercase tracking-wide';

            const style =
              block.level === 1
                ? { borderColor: 'var(--glass-border)', color: 'var(--ink-primary)' }
                : { color: 'var(--ink-primary)' };

            const children = renderInlineNodes(parseInlineTokens(block.text), key);
            if (block.level === 1) return <h1 key={key} className={cls} style={style}>{children}</h1>;
            if (block.level === 2) return <h2 key={key} className={cls} style={style}>{children}</h2>;
            if (block.level === 3) return <h3 key={key} className={cls} style={style}>{children}</h3>;
            return <h4 key={key} className={cls} style={style}>{children}</h4>;
          }

          case 'code':
            return (
              <div
                key={key}
                className="rounded-[14px] overflow-hidden"
                style={{
                  backgroundColor: 'var(--glass-input)',
                  border: '1px solid var(--glass-border)',
                }}
              >
                {block.language && (
                  <div
                    className="px-3 py-1 text-[10px] font-mono-code uppercase tracking-wider border-b"
                    style={{
                      color: 'var(--ink-muted)',
                      borderColor: 'var(--glass-border)',
                      backgroundColor: 'var(--glass-surface-subtle)',
                    }}
                  >
                    {block.language}
                  </div>
                )}
                <pre className="p-3 overflow-x-auto text-xs font-mono-code leading-relaxed m-0">
                  <code>{block.code}</code>
                </pre>
              </div>
            );

          case 'formula':
            return (
              <div
                key={key}
                className="px-4 py-3 rounded-[14px] font-mono-code text-[13px] leading-relaxed"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  border: '1px solid var(--glass-border)',
                  borderLeft: '3px solid var(--accent-primary)',
                  color: 'var(--ink-primary)',
                }}
              >
                <div
                  className="text-[10px] font-sans uppercase tracking-wider mb-1 font-medium"
                  style={{ color: 'var(--accent-primary)' }}
                >
                  Формула
                </div>
                <div className="whitespace-pre-wrap">{block.content}</div>
              </div>
            );

          case 'blockquote':
            return (
              <blockquote
                key={key}
                className="pl-3.5 pr-3 py-2 rounded-r-[12px] text-[13px] m-0"
                style={{
                  borderLeft: '3px solid var(--accent-primary)',
                  backgroundColor: 'var(--glass-surface-subtle)',
                  color: 'var(--ink-secondary)',
                }}
              >
                {block.lines.map((line, lIdx) => (
                  <p key={`${key}-q-${lIdx}`} className="m-0">
                    {renderInlineNodes(parseInlineTokens(line), `${key}-q-${lIdx}`)}
                  </p>
                ))}
              </blockquote>
            );

          case 'checklist':
            return (
              <ul key={key} className="space-y-1.5 list-none pl-0 m-0">
                {block.items.map((item, itemIdx) => (
                  <li key={`${key}-chk-${itemIdx}`}>
                    <label
                      className={`flex items-start gap-2.5 ${
                        onChangeMarkdown ? 'cursor-pointer' : 'cursor-default'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={item.checked}
                        disabled={!onChangeMarkdown}
                        onChange={() => {
                          if (onChangeMarkdown) {
                            onChangeMarkdown(toggleChecklistLine(markdown, item.lineIndex));
                          }
                        }}
                        className="w-4 h-4 shrink-0 mt-0.5 rounded-[5px] accent-[var(--accent-primary)] cursor-pointer disabled:cursor-default"
                      />
                      <span
                        className={item.checked ? 'line-through' : ''}
                        style={{
                          color: item.checked ? 'var(--ink-muted)' : 'var(--ink-primary)',
                        }}
                      >
                        {item.text ? (
                          renderInlineNodes(parseInlineTokens(item.text), `${key}-chk-${itemIdx}`)
                        ) : (
                          <span className="italic" style={{ color: 'var(--ink-muted)' }}>
                            Пункт списка…
                          </span>
                        )}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            );

          case 'list':
            if (block.ordered) {
              return (
                <ol key={key} className="list-decimal pl-5 space-y-1 m-0">
                  {block.items.map((item, itemIdx) => (
                    <li key={`${key}-li-${itemIdx}`}>
                      {renderInlineNodes(parseInlineTokens(item), `${key}-li-${itemIdx}`)}
                    </li>
                  ))}
                </ol>
              );
            }
            return (
              <ul key={key} className="list-disc pl-5 space-y-1 m-0">
                {block.items.map((item, itemIdx) => (
                  <li key={`${key}-li-${itemIdx}`}>
                    {renderInlineNodes(parseInlineTokens(item), `${key}-li-${itemIdx}`)}
                  </li>
                ))}
              </ul>
            );

          case 'hr':
            return (
              <hr
                key={key}
                className="border-0 border-t my-3"
                style={{ borderColor: 'var(--glass-border)' }}
              />
            );

          case 'paragraph':
            return (
              <p key={key} className="m-0" style={{ color: 'var(--ink-primary)' }}>
                {renderInlineNodes(parseInlineTokens(block.text), key)}
              </p>
            );
        }
      })}
    </div>
  );
};
