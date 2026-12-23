import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bold,
  CheckSquare,
  Code,
  Columns2,
  Eye,
  FileText,
  Heading1,
  Heading2,
  LayoutGrid,
  List,
  PenLine,
  Pin,
  PinOff,
  Plus,
  Search,
  Send,
  Sigma,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { GlassButton, GlassCard, GlassSegmentedTabs, SubjectPill } from '../../components/GlassUI';
import { useWorkspace } from '../../context/WorkspaceContext';
import type { NoteTemplate, StudyNote } from '../../types/domain';
import { MarkdownPreview } from './MarkdownPreview';
import './notes.css';

type EditorViewMode = 'edit' | 'split' | 'preview';

const TEMPLATE_META: Record<
  NoteTemplate,
  {
    label: string;
    shortLabel: string;
    description: string;
    defaultTitle: string;
    defaultCueColumn: string;
    defaultContent: string;
    defaultSummary: string;
  }
> = {
  free: {
    label: 'Свободный конспект',
    shortLabel: 'Конспект',
    description: 'Чистый лист с поддержкой Markdown, списков и кода',
    defaultTitle: 'Новый конспект',
    defaultCueColumn: '',
    defaultContent: '# Новый конспект\n\nЗафиксируйте ключевые мысли, определения и примеры.\n\n- [ ] Повторить материал вечером\n',
    defaultSummary: '',
  },
  cornell: {
    label: 'Метод Корнелла',
    shortLabel: 'Корнелл',
    description: 'Колонка вопросов/терминов, заметки и итоговый вывод',
    defaultTitle: 'Конспект по методу Корнелла',
    defaultCueColumn: 'Главный вопрос\nКлючевой термин',
    defaultContent: '## Основные заметки\n\n- **Определение**: сформулируйте своими словами\n- **Пример**: разберите конкретный случай\n',
    defaultSummary: 'Краткое резюме темы в 1–2 предложениях.',
  },
  formula: {
    label: 'Лист формул',
    shortLabel: 'Формулы',
    description: 'Шпаргалка с выделенными формулами и пояснениями',
    defaultTitle: 'Лист формул',
    defaultCueColumn: '',
    defaultContent: '# Ключевые формулы\n\n$$\nV = (1/3) · S_осн · h\n$$\n\n- **S_осн** — площадь основания\n- **h** — высота фигуры\n\n> ==Важно==: проверяйте размерности перед подстановкой.\n',
    defaultSummary: '',
  },
};

function formatNoteDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
}

export const NotesView: React.FC = () => {
  const { state, addNote, updateNote, deleteNote, sendNoteToBoard } = useWorkspace();
  const { notes, subjects } = state;

  const [selectedNoteId, setSelectedNoteId] = useState<string>(() => notes[0]?.id ?? '');
  const [searchQuery, setSearchQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<EditorViewMode>('split');
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const [tagDraft, setTagDraft] = useState('');

  const contentRef = useRef<HTMLTextAreaElement>(null);

  const subjectMap = useMemo(() => {
    const map = new Map<string, (typeof subjects)[number]>();
    subjects.forEach((s) => map.set(s.id, s));
    return map;
  }, [subjects]);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notes.filter((note) => {
      if (subjectFilter !== 'all' && note.subjectId !== subjectFilter) {
        return false;
      }
      if (!q) return true;
      const inTitle = note.title.toLowerCase().includes(q);
      const inContent = note.content.toLowerCase().includes(q);
      const inCue = (note.cueColumn ?? '').toLowerCase().includes(q);
      const inSummary = (note.summary ?? '').toLowerCase().includes(q);
      const inTags = note.tags.some((t) => t.toLowerCase().includes(q));
      return inTitle || inContent || inCue || inSummary || inTags;
    });
  }, [notes, searchQuery, subjectFilter]);

  const pinnedNotes = useMemo(
    () => filteredNotes.filter((n) => n.pinned),
    [filteredNotes]
  );
  const regularNotes = useMemo(
    () => filteredNotes.filter((n) => !n.pinned),
    [filteredNotes]
  );

  // Keep selected note synchronized with available notes
  useEffect(() => {
    if (notes.length === 0) {
      if (selectedNoteId) setSelectedNoteId('');
      return;
    }
    if (!notes.some((n) => n.id === selectedNoteId)) {
      setSelectedNoteId(notes[0].id);
    }
  }, [notes, selectedNoteId]);

  const selectedNote: StudyNote | null = useMemo(
    () => notes.find((n) => n.id === selectedNoteId) ?? null,
    [notes, selectedNoteId]
  );

  const handleCreateNote = (template: NoteTemplate) => {
    const preset = TEMPLATE_META[template];
    const created = addNote({
      title: preset.defaultTitle,
      subjectId: subjectFilter !== 'all' ? subjectFilter : subjects[0]?.id,
      template,
      content: preset.defaultContent,
      cueColumn: preset.defaultCueColumn || undefined,
      summary: preset.defaultSummary || undefined,
      tags: template === 'formula' ? ['формулы'] : [],
      pinned: false,
    });
    setSelectedNoteId(created.id);
    setTemplateMenuOpen(false);
    setViewMode((prev) => (prev === 'preview' ? 'split' : prev));
  };

  const handleDeleteSelected = () => {
    if (!selectedNote) return;
    const remaining = notes.filter((n) => n.id !== selectedNote.id);
    deleteNote(selectedNote.id);
    setSelectedNoteId(remaining[0]?.id ?? '');
  };

  const handleAddTag = () => {
    if (!selectedNote) return;
    const cleaned = tagDraft.trim().replace(/^#+/, '').toLowerCase();
    if (!cleaned) return;
    if (!selectedNote.tags.includes(cleaned)) {
      updateNote(selectedNote.id, { tags: [...selectedNote.tags, cleaned] });
    }
    setTagDraft('');
  };

  const handleRemoveTag = (tagToRemove: string) => {
    if (!selectedNote) return;
    updateNote(selectedNote.id, {
      tags: selectedNote.tags.filter((t) => t !== tagToRemove),
    });
  };

  const insertMarkdownSnippet = (
    prefix: string,
    suffix = '',
    placeholder = 'текст',
    linePrefix = false
  ) => {
    if (!selectedNote) return;
    const el = contentRef.current;
    const current = selectedNote.content;

    if (!el) {
      updateNote(selectedNote.id, {
        content: `${current}${current.endsWith('\n') || !current ? '' : '\n'}${prefix}${placeholder}${suffix}`,
      });
      return;
    }

    const start = el.selectionStart ?? current.length;
    const end = el.selectionEnd ?? current.length;
    const selected = current.slice(start, end);

    let nextContent = '';
    let nextCursorStart = start;
    let nextCursorEnd = end;

    if (linePrefix) {
      const lineStart = current.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
      const before = current.slice(0, lineStart);
      const after = current.slice(lineStart);
      nextContent = `${before}${prefix}${after}`;
      nextCursorStart = start + prefix.length;
      nextCursorEnd = end + prefix.length;
    } else {
      const inner = selected || placeholder;
      nextContent = `${current.slice(0, start)}${prefix}${inner}${suffix}${current.slice(end)}`;
      nextCursorStart = start + prefix.length;
      nextCursorEnd = start + prefix.length + inner.length;
    }

    updateNote(selectedNote.id, { content: nextContent });

    window.requestAnimationFrame(() => {
      if (!contentRef.current) return;
      contentRef.current.focus();
      contentRef.current.setSelectionRange(nextCursorStart, nextCursorEnd);
    });
  };

  const renderNoteListItem = (note: StudyNote) => {
    const active = selectedNote?.id === note.id;
    const subj = note.subjectId ? subjectMap.get(note.subjectId) : undefined;
    return (
      <button
        key={note.id}
        type="button"
        onClick={() => setSelectedNoteId(note.id)}
        className="w-full text-left p-3 rounded-[16px] transition-all cursor-pointer space-y-1.5"
        style={
          active
            ? {
                backgroundColor: 'var(--glass-surface-strong)',
                border: '1px solid var(--glass-border-strong)',
                boxShadow: 'var(--glass-specular), 0 8px 20px -8px rgba(0,0,0,0.08)',
              }
            : {
                backgroundColor: 'var(--glass-surface-subtle)',
                border: '1px solid var(--glass-border)',
              }
        }
      >
        <div className="flex items-start justify-between gap-2">
          <div
            className="text-xs font-semibold leading-snug line-clamp-1"
            style={{ color: 'var(--ink-primary)' }}
          >
            {note.title || 'Без названия'}
          </div>
          {note.pinned && (
            <Pin className="w-3 h-3 shrink-0 mt-0.5" style={{ color: 'var(--accent-primary)' }} />
          )}
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            {subj && (
              <span
                className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full truncate"
                style={{
                  backgroundColor: `${subj.color}1E`,
                  color: subj.color,
                }}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: subj.color }}
                />
                {subj.shortCode}
              </span>
            )}
            <span
              className="text-[10px] px-1.5 py-0.5 rounded-full"
              style={{
                backgroundColor: 'var(--glass-surface)',
                color: 'var(--ink-muted)',
              }}
            >
              {TEMPLATE_META[note.template].shortLabel}
            </span>
          </div>

          <span className="text-[10px] shrink-0" style={{ color: 'var(--ink-muted)' }}>
            {formatNoteDate(note.updatedAt)}
          </span>
        </div>

        {note.tags.length > 0 && (
          <div className="flex flex-wrap gap-1 pt-0.5">
            {note.tags.slice(0, 3).map((tag) => (
              <span
                key={tag}
                className="text-[10px]"
                style={{ color: 'var(--ink-secondary)' }}
              >
                #{tag}
              </span>
            ))}
          </div>
        )}
      </button>
    );
  };

  const renderCornellPreview = (note: StudyNote) => (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
        <div
          className="md:col-span-4 p-4 rounded-[16px]"
          style={{
            backgroundColor: 'var(--glass-surface-subtle)',
            border: '1px solid var(--glass-border)',
          }}
        >
          <div
            className="text-[11px] font-semibold uppercase tracking-wider mb-2"
            style={{ color: 'var(--accent-primary)' }}
          >
            Ключевые вопросы / термины
          </div>
          <MarkdownPreview
            markdown={note.cueColumn ?? ''}
            emptyPlaceholder="Добавьте термины и вопросы для самопроверки…"
          />
        </div>

        <div
          className="md:col-span-8 p-4 rounded-[16px]"
          style={{
            backgroundColor: 'var(--glass-surface-subtle)',
            border: '1px solid var(--glass-border)',
          }}
        >
          <div
            className="text-[11px] font-semibold uppercase tracking-wider mb-2"
            style={{ color: 'var(--ink-muted)' }}
          >
            Основные заметки
          </div>
          <MarkdownPreview
            markdown={note.content}
            onChangeMarkdown={(next) => updateNote(note.id, { content: next })}
          />
        </div>
      </div>

      <div
        className="p-4 rounded-[16px]"
        style={{
          backgroundColor: 'var(--accent-soft)',
          border: '1px solid var(--glass-border)',
        }}
      >
        <div
          className="text-[11px] font-semibold uppercase tracking-wider mb-1.5"
          style={{ color: 'var(--accent-primary)' }}
        >
          Итог
        </div>
        <MarkdownPreview
          markdown={note.summary ?? ''}
          emptyPlaceholder="Подведите краткий итог темы…"
        />
      </div>
    </div>
  );

  return (
    <div data-testid="notes-view" className="h-full min-h-0 flex flex-col gap-3 pb-2">
      {/* Main Two-Pane Container */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-4">
        {/* Left Sidebar: Search, Filters, New Note Template Picker, Pinned & Notes List */}
        <GlassCard className="notes-panel-enter w-full lg:w-[300px] xl:w-[320px] shrink-0 p-4 flex flex-col min-h-0 max-h-[420px] lg:max-h-full">
          {/* Header + New Button */}
          <div className="relative flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
              <h1 className="text-base font-semibold tracking-tight" style={{ color: 'var(--ink-primary)' }}>
                Конспекты
              </h1>
            </div>

            <GlassButton
              type="button"
              variant="primary"
              size="sm"
              data-testid="notes-new-btn"
              onClick={() => setTemplateMenuOpen((prev) => !prev)}
            >
              <Plus className="w-3.5 h-3.5" />
              Новый конспект
            </GlassButton>

            {templateMenuOpen && (
              <div
                role="menu"
                aria-label="Выбор шаблона конспекта"
                className="notes-popover-in glass-panel-elevated absolute right-0 top-10 z-30 w-64 p-2 space-y-1"
              >
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--ink-muted)' }}>
                  Выберите шаблон
                </div>
                {(['free', 'cornell', 'formula'] as NoteTemplate[]).map((tpl) => (
                  <button
                    key={tpl}
                    type="button"
                    data-testid={`notes-template-${tpl}`}
                    onClick={() => handleCreateNote(tpl)}
                    className="w-full text-left px-2.5 py-2 rounded-[12px] glass-interactive transition-all cursor-pointer"
                  >
                    <div className="text-xs font-medium" style={{ color: 'var(--ink-primary)' }}>
                      {TEMPLATE_META[tpl].label}
                    </div>
                    <div className="text-[11px] mt-0.5" style={{ color: 'var(--ink-secondary)' }}>
                      {TEMPLATE_META[tpl].description}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Search Input */}
          <div className="relative mb-2.5">
            <Search
              className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: 'var(--ink-muted)' }}
            />
            <input
              type="text"
              data-testid="notes-search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Поиск конспектов и тегов…"
              className="glass-input w-full pl-8 pr-8 py-2 text-xs"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Очистить поиск"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full hover:opacity-80 cursor-pointer"
                style={{ color: 'var(--ink-muted)' }}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Subject Filter Pills (shown when subjects exist) */}
          {subjects.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-3">
              <button
                type="button"
                onClick={() => setSubjectFilter('all')}
                className="px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer"
                style={
                  subjectFilter === 'all'
                    ? {
                        backgroundColor: 'var(--accent-primary)',
                        color: 'var(--accent-primary-ink)',
                      }
                    : {
                        backgroundColor: 'var(--glass-surface-subtle)',
                        color: 'var(--ink-secondary)',
                        border: '1px solid var(--glass-border)',
                      }
                }
              >
                Все
              </button>
              {subjects.map((subj) => {
                const active = subjectFilter === subj.id;
                return (
                  <button
                    key={subj.id}
                    type="button"
                    onClick={() => setSubjectFilter(active ? 'all' : subj.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer"
                    style={
                      active
                        ? {
                            backgroundColor: `${subj.color}28`,
                            color: subj.color,
                            border: `1px solid ${subj.color}`,
                          }
                        : {
                            backgroundColor: 'var(--glass-surface-subtle)',
                            color: 'var(--ink-secondary)',
                            border: '1px solid var(--glass-border)',
                          }
                    }
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ backgroundColor: subj.color }}
                    />
                    {subj.shortCode}
                  </button>
                );
              })}
            </div>
          )}

          {/* Notes List */}
          <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-1">
            {notes.length === 0 ? (
              <div
                data-testid="notes-sidebar-empty"
                className="p-4 text-center rounded-[16px] space-y-3"
                style={{
                  backgroundColor: 'var(--glass-surface-subtle)',
                  border: '1px dashed var(--glass-border-strong)',
                }}
              >
                <div className="space-y-1">
                  <div className="text-xs font-semibold" style={{ color: 'var(--ink-primary)' }}>
                    Пока нет конспектов
                  </div>
                  <p className="text-[11px] leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
                    Начните с чистого листа, метода Корнелла или шпаргалки формул.
                  </p>
                </div>
                <div className="flex flex-col gap-1.5">
                  {(['free', 'cornell', 'formula'] as NoteTemplate[]).map((tpl) => (
                    <button
                      key={tpl}
                      type="button"
                      onClick={() => handleCreateNote(tpl)}
                      className="w-full px-3 py-2 rounded-[12px] text-left text-xs font-medium glass-interactive transition-all cursor-pointer flex items-center justify-between"
                      style={{
                        backgroundColor: 'var(--glass-surface)',
                        border: '1px solid var(--glass-border)',
                        color: 'var(--ink-primary)',
                      }}
                    >
                      <span>{TEMPLATE_META[tpl].label}</span>
                      <Plus className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-primary)' }} />
                    </button>
                  ))}
                </div>
              </div>
            ) : filteredNotes.length === 0 ? (
              <div
                className="text-xs text-center py-8 px-3 rounded-[16px] space-y-2.5"
                style={{
                  backgroundColor: 'var(--glass-surface-subtle)',
                  color: 'var(--ink-muted)',
                }}
              >
                <div>Ничего не найдено по текущему фильтру.</div>
                <GlassButton
                  type="button"
                  size="sm"
                  variant="subtle"
                  onClick={() => {
                    setSearchQuery('');
                    setSubjectFilter('all');
                  }}
                >
                  Сбросить фильтр
                </GlassButton>
              </div>
            ) : (
              <>
                {pinnedNotes.length > 0 && (
                  <div className="space-y-1.5">
                    <div
                      className="text-[10px] font-semibold uppercase tracking-wider px-1"
                      style={{ color: 'var(--ink-muted)' }}
                    >
                      Закреплённые
                    </div>
                    <div className="space-y-1.5">{pinnedNotes.map(renderNoteListItem)}</div>
                  </div>
                )}

                {regularNotes.length > 0 && (
                  <div className="space-y-1.5">
                    <div
                      className="text-[10px] font-semibold uppercase tracking-wider px-1"
                      style={{ color: 'var(--ink-muted)' }}
                    >
                      {pinnedNotes.length > 0 ? 'Остальные конспекты' : 'Все конспекты'}
                    </div>
                    <div className="space-y-1.5">{regularNotes.map(renderNoteListItem)}</div>
                  </div>
                )}
              </>
            )}
          </div>
        </GlassCard>

        {/* Right Editor & Preview Pane */}
        <GlassCard
          elevated
          className="notes-panel-enter flex-1 min-w-0 min-h-0 p-4 sm:p-5 flex flex-col"
          style={{ animationDelay: '60ms' }}
        >
          {!selectedNote ? (
            <div
              data-testid="notes-empty-pane"
              className="notes-editor-reveal flex-1 flex flex-col items-center justify-center text-center py-10 px-4"
            >
              <div
                className="w-12 h-12 rounded-[16px] flex items-center justify-center mb-3"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent-primary)',
                }}
              >
                <Sparkles className="w-5 h-5" />
              </div>
              <h2 className="text-base font-semibold" style={{ color: 'var(--ink-primary)' }}>
                {notes.length === 0 ? 'Создайте первый конспект' : 'Выберите или создайте конспект'}
              </h2>
              <p className="text-xs mt-1 max-w-md" style={{ color: 'var(--ink-secondary)' }}>
                Выберите подходящий формат записи — любой конспект можно оформить в Markdown и отправить на интерактивную доску.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-5 w-full max-w-xl">
                {(['free', 'cornell', 'formula'] as NoteTemplate[]).map((tpl) => (
                  <button
                    key={tpl}
                    type="button"
                    data-testid={`notes-empty-create-${tpl}`}
                    onClick={() => handleCreateNote(tpl)}
                    className="p-3.5 rounded-[16px] text-left glass-specular-rim glass-interactive transition-all cursor-pointer space-y-1"
                    style={{
                      backgroundColor: 'var(--glass-surface-subtle)',
                      border: '1px solid var(--glass-border)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold" style={{ color: 'var(--ink-primary)' }}>
                        {TEMPLATE_META[tpl].label}
                      </span>
                      <Plus className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-primary)' }} />
                    </div>
                    <p className="text-[11px] leading-snug" style={{ color: 'var(--ink-secondary)' }}>
                      {TEMPLATE_META[tpl].description}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {/* Top Editor Header */}
              <div className="flex flex-col gap-2.5 pb-3 border-b" style={{ borderColor: 'var(--glass-border)' }}>
                <input
                  type="text"
                  data-testid="notes-title-input"
                  value={selectedNote.title}
                  onChange={(e) => updateNote(selectedNote.id, { title: e.target.value })}
                  placeholder="Название конспекта…"
                  className="w-full bg-transparent text-lg font-semibold tracking-tight outline-none"
                  style={{ color: 'var(--ink-primary)' }}
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  {/* Edit / Split / Preview Mode Switch */}
                  <GlassSegmentedTabs
                    size="sm"
                    value={viewMode}
                    onChange={setViewMode}
                    options={[
                      {
                        id: 'edit',
                        label: 'Редактор',
                        icon: <PenLine className="w-3.5 h-3.5" />,
                        testId: 'notes-mode-edit',
                      },
                      {
                        id: 'split',
                        label: 'Сплит',
                        icon: <Columns2 className="w-3.5 h-3.5" />,
                        testId: 'notes-mode-split',
                      },
                      {
                        id: 'preview',
                        label: 'Просмотр',
                        icon: <Eye className="w-3.5 h-3.5" />,
                        testId: 'notes-mode-preview',
                      },
                    ]}
                  />

                  {/* Pin Toggle */}
                  <GlassButton
                    type="button"
                    variant="subtle"
                    size="sm"
                    data-testid="notes-pin-btn"
                    onClick={() => updateNote(selectedNote.id, { pinned: !selectedNote.pinned })}
                    title={selectedNote.pinned ? 'Открепить конспект' : 'Закрепить конспект'}
                    aria-label={selectedNote.pinned ? 'Открепить' : 'Закрепить'}
                  >
                    {selectedNote.pinned ? (
                      <PinOff className="w-3.5 h-3.5" />
                    ) : (
                      <Pin className="w-3.5 h-3.5" />
                    )}
                  </GlassButton>

                  {/* Delete Button */}
                  <GlassButton
                    type="button"
                    variant="danger"
                    size="sm"
                    data-testid="notes-delete-btn"
                    onClick={handleDeleteSelected}
                    title="Удалить конспект"
                    aria-label="Удалить конспект"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </GlassButton>

                  {/* Send Note to Board */}
                  <GlassButton
                    type="button"
                    variant="primary"
                    size="sm"
                    data-testid="notes-send-to-board"
                    onClick={() => sendNoteToBoard(selectedNote.id)}
                  >
                    <Send className="w-3.5 h-3.5" />
                    Отправить на доску
                  </GlassButton>
                </div>
              </div>

              {/* Meta Bar: Subject, Template, Tags */}
              <div className="flex flex-wrap items-center gap-2.5 py-2.5 border-b" style={{ borderColor: 'var(--glass-border)' }}>
                <select
                  aria-label="Предмет конспекта"
                  data-testid="notes-subject-select"
                  value={selectedNote.subjectId ?? ''}
                  onChange={(e) =>
                    updateNote(selectedNote.id, {
                      subjectId: e.target.value || undefined,
                    })
                  }
                  className="glass-input px-2.5 py-1.5 text-xs"
                >
                  <option value="">Без предмета</option>
                  {subjects.map((subj) => (
                    <option key={subj.id} value={subj.id}>
                      {subj.shortCode} · {subj.name}
                    </option>
                  ))}
                </select>

                <div className="inline-flex items-center gap-1.5">
                  <LayoutGrid className="w-3.5 h-3.5" style={{ color: 'var(--ink-muted)' }} />
                  <select
                    aria-label="Шаблон конспекта"
                    data-testid="notes-template-select"
                    value={selectedNote.template}
                    onChange={(e) =>
                      updateNote(selectedNote.id, {
                        template: e.target.value as NoteTemplate,
                      })
                    }
                    className="glass-input px-2.5 py-1.5 text-xs"
                  >
                    <option value="free">Свободный конспект</option>
                    <option value="cornell">Метод Корнелла</option>
                    <option value="formula">Лист формул</option>
                  </select>
                </div>

                {selectedNote.subjectId && subjectMap.get(selectedNote.subjectId) && (
                  <SubjectPill
                    name={subjectMap.get(selectedNote.subjectId)!.name}
                    shortCode={subjectMap.get(selectedNote.subjectId)!.shortCode}
                    color={subjectMap.get(selectedNote.subjectId)!.color}
                  />
                )}

                {/* Tags Editor */}
                <div className="flex flex-wrap items-center gap-1.5 ml-auto">
                  <Tag className="w-3.5 h-3.5" style={{ color: 'var(--ink-muted)' }} />
                  {selectedNote.tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px]"
                      style={{
                        backgroundColor: 'var(--glass-surface-subtle)',
                        border: '1px solid var(--glass-border)',
                        color: 'var(--ink-secondary)',
                      }}
                    >
                      <span>#{tag}</span>
                      <button
                        type="button"
                        aria-label={`Удалить тег ${tag}`}
                        onClick={() => handleRemoveTag(tag)}
                        className="hover:opacity-75 cursor-pointer"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </span>
                  ))}
                  <input
                    type="text"
                    value={tagDraft}
                    onChange={(e) => setTagDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ',') {
                        e.preventDefault();
                        handleAddTag();
                      }
                    }}
                    onBlur={handleAddTag}
                    placeholder="+ тег"
                    className="glass-input w-24 px-2 py-1 text-[11px]"
                  />
                </div>
              </div>

              {/* Formatting Toolbar (in Edit or Split mode) */}
              {viewMode !== 'preview' && (
                <div
                  className="flex flex-wrap items-center gap-1 py-2 border-b"
                  style={{ borderColor: 'var(--glass-border)' }}
                >
                  <button
                    type="button"
                    onClick={() => insertMarkdownSnippet('# ', '', 'Заголовок', true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[10px] text-xs font-medium glass-interactive cursor-pointer"
                    style={{ color: 'var(--ink-secondary)' }}
                    title="Заголовок H1"
                    aria-label="Заголовок H1"
                  >
                    <Heading1 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertMarkdownSnippet('## ', '', 'Подзаголовок', true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[10px] text-xs font-medium glass-interactive cursor-pointer"
                    style={{ color: 'var(--ink-secondary)' }}
                    title="Заголовок H2"
                    aria-label="Заголовок H2"
                  >
                    <Heading2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertMarkdownSnippet('**', '**', 'важно')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[10px] text-xs font-medium glass-interactive cursor-pointer"
                    style={{ color: 'var(--ink-secondary)' }}
                    title="Жирный текст"
                  >
                    <Bold className="w-3.5 h-3.5" />
                    <span>Жирный</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => insertMarkdownSnippet('- ', '', 'пункт', true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[10px] text-xs font-medium glass-interactive cursor-pointer"
                    style={{ color: 'var(--ink-secondary)' }}
                    title="Маркированный список"
                  >
                    <List className="w-3.5 h-3.5" />
                    <span>Список</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => insertMarkdownSnippet('- [ ] ', '', 'задача', true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[10px] text-xs font-medium glass-interactive cursor-pointer"
                    style={{ color: 'var(--ink-secondary)' }}
                    title="Чек-лист"
                  >
                    <CheckSquare className="w-3.5 h-3.5" />
                    <span>Чек-лист</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => insertMarkdownSnippet('\n```ts\n', '\n```\n', 'const x = 42;')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[10px] text-xs font-medium glass-interactive cursor-pointer"
                    style={{ color: 'var(--ink-secondary)' }}
                    title="Блок кода"
                  >
                    <Code className="w-3.5 h-3.5" />
                    <span>Код</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      insertMarkdownSnippet('\n$$\n', '\n$$\n', 'S = π · R²')
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[10px] text-xs font-medium glass-interactive cursor-pointer"
                    style={{ color: 'var(--ink-secondary)' }}
                    title="Блок формулы"
                  >
                    <Sigma className="w-3.5 h-3.5" />
                    <span>Формула</span>
                  </button>
                </div>
              )}

              {/* Content Workspace */}
              <div
                key={`${selectedNote.id}-${viewMode}-${selectedNote.template}`}
                className="notes-editor-reveal flex-1 min-h-0 overflow-y-auto pt-3"
              >
                {viewMode === 'preview' ? (
                  selectedNote.template === 'cornell' ? (
                    renderCornellPreview(selectedNote)
                  ) : (
                    <div
                      className="p-4 sm:p-5 rounded-[18px] glass-specular-rim"
                      style={{
                        backgroundColor: 'var(--glass-surface-subtle)',
                        border: '1px solid var(--glass-border)',
                      }}
                    >
                      <MarkdownPreview
                        markdown={selectedNote.content}
                        onChangeMarkdown={(next) =>
                          updateNote(selectedNote.id, { content: next })
                        }
                      />
                    </div>
                  )
                ) : selectedNote.template === 'cornell' ? (
                  <div
                    className={`grid gap-4 h-full ${
                      viewMode === 'split' ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'
                    }`}
                  >
                    {/* Cornell Editors */}
                    <div className="flex flex-col gap-3 min-h-0">
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 flex-1 min-h-[260px]">
                        <div className="md:col-span-4 flex flex-col">
                          <label
                            htmlFor="notes-cornell-cue"
                            className="text-[11px] font-semibold uppercase tracking-wider mb-1.5"
                            style={{ color: 'var(--accent-primary)' }}
                          >
                            Ключевые вопросы / термины
                          </label>
                          <textarea
                            id="notes-cornell-cue"
                            data-testid="notes-cornell-cue"
                            value={selectedNote.cueColumn ?? ''}
                            onChange={(e) =>
                              updateNote(selectedNote.id, { cueColumn: e.target.value })
                            }
                            placeholder="Термины, вопросы для самопроверки…"
                            className="glass-input flex-1 w-full p-3 text-xs leading-relaxed resize-none min-h-[180px]"
                          />
                        </div>

                        <div className="md:col-span-8 flex flex-col">
                          <label
                            htmlFor="notes-content-editor"
                            className="text-[11px] font-semibold uppercase tracking-wider mb-1.5"
                            style={{ color: 'var(--ink-secondary)' }}
                          >
                            Основные заметки
                          </label>
                          <textarea
                            id="notes-content-editor"
                            ref={contentRef}
                            data-testid="notes-content-editor"
                            value={selectedNote.content}
                            onChange={(e) =>
                              updateNote(selectedNote.id, { content: e.target.value })
                            }
                            placeholder="Основной конспект в формате Markdown…"
                            className="glass-input flex-1 w-full p-3.5 text-sm font-mono-code leading-relaxed resize-none min-h-[220px]"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="notes-cornell-summary"
                          className="block text-[11px] font-semibold uppercase tracking-wider mb-1.5"
                          style={{ color: 'var(--ink-secondary)' }}
                        >
                          Итог
                        </label>
                        <textarea
                          id="notes-cornell-summary"
                          data-testid="notes-cornell-summary"
                          rows={3}
                          value={selectedNote.summary ?? ''}
                          onChange={(e) =>
                            updateNote(selectedNote.id, { summary: e.target.value })
                          }
                          placeholder="Краткий вывод и главное правило из лекции…"
                          className="glass-input w-full p-3 text-xs leading-relaxed resize-y"
                        />
                      </div>
                    </div>

                    {viewMode === 'split' && (
                      <div
                        className="p-4 rounded-[18px] glass-specular-rim overflow-y-auto"
                        style={{
                          backgroundColor: 'var(--glass-surface-subtle)',
                          border: '1px solid var(--glass-border)',
                        }}
                      >
                        {renderCornellPreview(selectedNote)}
                      </div>
                    )}
                  </div>
                ) : (
                  <div
                    className={`grid gap-4 h-full min-h-[320px] ${
                      viewMode === 'split' ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
                    }`}
                  >
                    <textarea
                      ref={contentRef}
                      data-testid="notes-content-editor"
                      value={selectedNote.content}
                      onChange={(e) =>
                        updateNote(selectedNote.id, { content: e.target.value })
                      }
                      onKeyDown={(e) => {
                        if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) {
                          return;
                        }
                        const el = e.currentTarget;
                        const pos = el.selectionStart ?? 0;
                        if (pos !== el.selectionEnd) return;
                        const text = selectedNote.content;
                        const lineStart = text.lastIndexOf('\n', Math.max(0, pos - 1)) + 1;
                        const currentLine = text.slice(lineStart, pos);
                        const chkMatch = /^(\s*(?:[-*+]\s+)?)\[[ xX]?\]\s*(.*)$/.exec(currentLine);
                        if (!chkMatch) return;
                        e.preventDefault();
                        if (!chkMatch[2].trim()) {
                          // Empty checklist item -> exit checklist cleanly
                          const nextContent = `${text.slice(0, lineStart)}${text.slice(pos)}`;
                          updateNote(selectedNote.id, { content: nextContent });
                          requestAnimationFrame(() => {
                            el.setSelectionRange(lineStart, lineStart);
                          });
                        } else {
                          const prefix = `${chkMatch[1] || '- '}[ ] `;
                          const nextContent = `${text.slice(0, pos)}\n${prefix}${text.slice(pos)}`;
                          updateNote(selectedNote.id, { content: nextContent });
                          const nextCursor = pos + 1 + prefix.length;
                          requestAnimationFrame(() => {
                            el.setSelectionRange(nextCursor, nextCursor);
                          });
                        }
                      }}
                      placeholder="Пишите конспект в Markdown: # заголовок, **важно**, - [ ] чекбокс, ==выделение==, $$ формула $$…"
                      className="glass-input w-full h-full min-h-[320px] p-4 text-sm font-mono-code leading-relaxed resize-none"
                    />

                    {viewMode === 'split' && (
                      <div
                        className="p-4 rounded-[18px] glass-specular-rim overflow-y-auto min-h-[320px]"
                        style={{
                          backgroundColor: 'var(--glass-surface-subtle)',
                          border: '1px solid var(--glass-border)',
                        }}
                      >
                        <MarkdownPreview
                          markdown={selectedNote.content}
                          onChangeMarkdown={(next) =>
                            updateNote(selectedNote.id, { content: next })
                          }
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </GlassCard>
      </div>
    </div>
  );
};
