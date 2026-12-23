import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  HelpCircle,
  Layers,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { GlassButton, GlassCard, GlassModal, SubjectPill } from '../../components/GlassUI';
import { useWorkspace } from '../../context/WorkspaceContext';
import type { AnkiCard, AnkiDeck, AnkiRating } from '../../types/domain';
import { parseCardsImport, serializeCardsToCsv, serializeCardsToJson } from './ankiIO';
import { computeNextReview, formatIntervalLabel, getDeckMasteryPercent, isCardDue } from './sm2';

interface CardFormState {
  front: string;
  back: string;
  hint: string;
  tagsText: string;
}

const EMPTY_CARD_FORM: CardFormState = {
  front: '',
  back: '',
  hint: '',
  tagsText: '',
};

const RATING_OPTIONS: Array<{
  rating: AnkiRating;
  label: string;
  shortcut: string;
  testId: string;
  bg: string;
  color: string;
  border: string;
}> = [
  {
    rating: 'again',
    label: 'Снова',
    shortcut: '1',
    testId: 'anki-rate-again',
    bg: 'var(--semantic-danger-soft)',
    color: 'var(--semantic-danger)',
    border: 'rgba(179, 90, 82, 0.28)',
  },
  {
    rating: 'hard',
    label: 'Трудно',
    shortcut: '2',
    testId: 'anki-rate-hard',
    bg: 'var(--semantic-warning-soft)',
    color: 'var(--semantic-warning)',
    border: 'rgba(179, 128, 66, 0.28)',
  },
  {
    rating: 'good',
    label: 'Хорошо',
    shortcut: '3',
    testId: 'anki-rate-good',
    bg: 'var(--accent-soft)',
    color: 'var(--accent-primary)',
    border: 'var(--accent-ring)',
  },
  {
    rating: 'easy',
    label: 'Легко',
    shortcut: '4',
    testId: 'anki-rate-easy',
    bg: 'var(--semantic-success-soft)',
    color: 'var(--semantic-success)',
    border: 'rgba(88, 122, 96, 0.28)',
  },
];

function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const AnkiView: React.FC = () => {
  const { state, addDeck, deleteDeck, addCard, updateCard, deleteCard } = useWorkspace();
  const rootRef = useRef<HTMLDivElement>(null);
  const studyStageRef = useRef<HTMLDivElement>(null);

  const [selectedDeckId, setSelectedDeckId] = useState<string>(
    () => state.decks[0]?.id ?? ''
  );
  const [searchQuery, setSearchQuery] = useState('');

  // Study Session state
  const [isStudying, setIsStudying] = useState(false);
  const [sessionQueue, setSessionQueue] = useState<string[]>([]);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [lastFeedback, setLastFeedback] = useState<string | null>(null);

  // Modals state
  const [newDeckOpen, setNewDeckOpen] = useState(false);
  const [deckTitle, setDeckTitle] = useState('');
  const [deckSubjectId, setDeckSubjectId] = useState('');
  const [deckDescription, setDeckDescription] = useState('');

  const [cardModalOpen, setCardModalOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<AnkiCard | null>(null);
  const [cardForm, setCardForm] = useState<CardFormState>(EMPTY_CARD_FORM);

  const [ioModalOpen, setIoModalOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importStatus, setImportStatus] = useState<string | null>(null);

  // Keep selectedDeckId valid if decks are deleted or created
  useEffect(() => {
    if (state.decks.length === 0) {
      if (selectedDeckId !== '') setSelectedDeckId('');
      return;
    }
    const exists = state.decks.some((d) => d.id === selectedDeckId);
    if (!exists) {
      setSelectedDeckId(state.decks[0].id);
      setIsStudying(false);
      setSessionQueue([]);
    }
  }, [state.decks, selectedDeckId]);

  const subjectById = useMemo(
    () => new Map(state.subjects.map((s) => [s.id, s])),
    [state.subjects]
  );

  const selectedDeck: AnkiDeck | null = useMemo(
    () => state.decks.find((d) => d.id === selectedDeckId) ?? null,
    [state.decks, selectedDeckId]
  );

  const deckStats = useMemo(() => {
    const now = new Date();
    const map = new Map<string, { total: number; due: number; mastery: number }>();
    for (const deck of state.decks) {
      const cards = state.cards.filter((c) => c.deckId === deck.id);
      const due = cards.filter((c) => isCardDue(c, now)).length;
      map.set(deck.id, {
        total: cards.length,
        due,
        mastery: getDeckMasteryPercent(cards),
      });
    }
    return map;
  }, [state.decks, state.cards]);

  const deckCards = useMemo(() => {
    if (!selectedDeck) return [];
    return state.cards.filter((c) => c.deckId === selectedDeck.id);
  }, [state.cards, selectedDeck]);

  const dueCards = useMemo(() => {
    const now = new Date();
    return deckCards.filter((c) => isCardDue(c, now));
  }, [deckCards]);

  const filteredDeckCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return deckCards;
    return deckCards.filter(
      (c) =>
        c.front.toLowerCase().includes(q) ||
        c.back.toLowerCase().includes(q) ||
        (c.hint && c.hint.toLowerCase().includes(q)) ||
        c.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [deckCards, searchQuery]);

  const totalDueAllDecks = useMemo(() => {
    const now = new Date();
    return state.cards.filter((c) => isCardDue(c, now)).length;
  }, [state.cards]);

  const currentStudyCard = useMemo(() => {
    if (!isStudying || sessionQueue.length === 0) return null;
    for (const id of sessionQueue) {
      const found = deckCards.find((c) => c.id === id);
      if (found) return found;
    }
    return null;
  }, [isStudying, sessionQueue, deckCards]);

  const ratingPreviews = useMemo(() => {
    if (!currentStudyCard) return null;
    const now = new Date();
    return {
      again: formatIntervalLabel(
        computeNextReview(currentStudyCard, 'again', now).intervalDays,
        'again'
      ),
      hard: formatIntervalLabel(
        computeNextReview(currentStudyCard, 'hard', now).intervalDays,
        'hard'
      ),
      good: formatIntervalLabel(
        computeNextReview(currentStudyCard, 'good', now).intervalDays,
        'good'
      ),
      easy: formatIntervalLabel(
        computeNextReview(currentStudyCard, 'easy', now).intervalDays,
        'easy'
      ),
    };
  }, [currentStudyCard]);

  const handleSelectDeck = useCallback((deckId: string) => {
    setSelectedDeckId(deckId);
    setIsStudying(false);
    setSessionQueue([]);
    setIsFlipped(false);
    setShowHint(false);
    setLastFeedback(null);
    setSearchQuery('');
  }, []);

  const startStudySession = useCallback(
    (forceAll = false) => {
      if (!selectedDeck) return;
      const source = !forceAll && dueCards.length > 0 ? dueCards : deckCards;
      if (source.length === 0) return;
      setSessionQueue(source.map((c) => c.id));
      setReviewedCount(0);
      setIsFlipped(false);
      setShowHint(false);
      setLastFeedback(null);
      setIsStudying(true);
    },
    [selectedDeck, dueCards, deckCards]
  );

  const exitStudySession = useCallback(() => {
    setIsStudying(false);
    setSessionQueue([]);
    setIsFlipped(false);
    setShowHint(false);
    setLastFeedback(null);
  }, []);

  const handleRateCard = useCallback(
    (rating: AnkiRating) => {
      if (!currentStudyCard) return;
      const now = new Date();
      const next = computeNextReview(currentStudyCard, rating, now);
      updateCard(currentStudyCard.id, {
        ...next,
        lastReviewedAt: now.toISOString(),
      });

      const intervalText = formatIntervalLabel(next.intervalDays, rating);
      setLastFeedback(
        rating === 'again'
          ? `Карточка возвращена в конец очереди (${intervalText})`
          : `Следующее повторение через ${intervalText}`
      );
      setReviewedCount((prev) => prev + 1);
      setIsFlipped(false);
      setShowHint(false);

      setSessionQueue((prev) => {
        const remaining = prev.filter((id) => id !== currentStudyCard.id);
        return rating === 'again' ? [...remaining, currentStudyCard.id] : remaining;
      });
    },
    [currentStudyCard, updateCard]
  );

  const anyModalOpen = newDeckOpen || cardModalOpen || ioModalOpen;

  // Keyboard shortcuts during Study Session: Space/Enter to flip, 1..4 to rate
  useEffect(() => {
    if (!isStudying || !currentStudyCard || anyModalOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const targetEl = e.target instanceof Element ? e.target : null;
      if (
        targetEl &&
        (targetEl.tagName === 'INPUT' ||
          targetEl.tagName === 'TEXTAREA' ||
          targetEl.tagName === 'SELECT' ||
          (targetEl instanceof HTMLElement && targetEl.isContentEditable))
      ) {
        return;
      }

      const isButtonFocused = Boolean(targetEl?.closest('button, a'));

      if ((e.code === 'Space' || e.key === ' ' || e.key === 'Enter') && !isButtonFocused) {
        e.preventDefault();
        setIsFlipped((prev) => !prev);
        return;
      }

      if (!isFlipped) return;

      if (e.key === '1') {
        e.preventDefault();
        handleRateCard('again');
      } else if (e.key === '2') {
        e.preventDefault();
        handleRateCard('hard');
      } else if (e.key === '3') {
        e.preventDefault();
        handleRateCard('good');
      } else if (e.key === '4') {
        e.preventDefault();
        handleRateCard('easy');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isStudying, currentStudyCard, anyModalOpen, isFlipped, handleRateCard]);

  const handleCreateDeck = (e: React.FormEvent) => {
    e.preventDefault();
    const title = deckTitle.trim();
    if (!title) return;
    const created = addDeck({
      title,
      subjectId: deckSubjectId || undefined,
      description: deckDescription.trim() || undefined,
    });
    setDeckTitle('');
    setDeckSubjectId('');
    setDeckDescription('');
    setNewDeckOpen(false);
    handleSelectDeck(created.id);
  };

  const openCreateCardModal = () => {
    setEditingCard(null);
    setCardForm(EMPTY_CARD_FORM);
    setCardModalOpen(true);
  };

  const openEditCardModal = (card: AnkiCard) => {
    setEditingCard(card);
    setCardForm({
      front: card.front,
      back: card.back,
      hint: card.hint ?? '',
      tagsText: card.tags.join(', '),
    });
    setCardModalOpen(true);
  };

  const handleSaveCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDeck) return;
    const front = cardForm.front.trim();
    const back = cardForm.back.trim();
    if (!front || !back) return;

    const tags = cardForm.tagsText
      .split(/[,;]/)
      .map((t) => t.trim())
      .filter(Boolean);
    const hint = cardForm.hint.trim() || undefined;

    if (editingCard) {
      updateCard(editingCard.id, { front, back, hint, tags });
    } else {
      addCard({
        deckId: selectedDeck.id,
        front,
        back,
        hint,
        tags,
      });
    }

    setCardModalOpen(false);
    setEditingCard(null);
    setCardForm(EMPTY_CARD_FORM);
  };

  const parsedImportDrafts = useMemo(() => parseCardsImport(importText), [importText]);

  const handleImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImportText(reader.result);
        setImportStatus(null);
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleConfirmImport = () => {
    if (!selectedDeck || parsedImportDrafts.length === 0) return;
    for (const draft of parsedImportDrafts) {
      addCard({
        deckId: selectedDeck.id,
        front: draft.front,
        back: draft.back,
        hint: draft.hint,
        tags: draft.tags,
      });
    }
    setImportStatus(`Импортировано карточек: ${parsedImportDrafts.length}`);
    setImportText('');
  };

  const handleExportCsv = () => {
    if (!selectedDeck) return;
    const csv = `\uFEFF${serializeCardsToCsv(deckCards)}`;
    const safeName = selectedDeck.title.toLowerCase().replace(/[^a-zа-я0-9_-]+/gi, '-');
    downloadTextFile(`${safeName || 'anki-deck'}.csv`, csv, 'text/csv;charset=utf-8');
  };

  const handleExportJson = () => {
    if (!selectedDeck) return;
    const json = serializeCardsToJson(deckCards, selectedDeck.title);
    const safeName = selectedDeck.title.toLowerCase().replace(/[^a-zа-я0-9_-]+/gi, '-');
    downloadTextFile(`${safeName || 'anki-deck'}.json`, json, 'application/json;charset=utf-8');
  };

  const selectedDeckStats = selectedDeck ? deckStats.get(selectedDeck.id) : undefined;
  const selectedSubject = selectedDeck?.subjectId
    ? subjectById.get(selectedDeck.subjectId)
    : undefined;

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Staggered GSAP entrance for decks/cards respecting prefers-reduced-motion
  useEffect(() => {
    const container = rootRef.current;
    if (!container) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const items = container.querySelectorAll('.anki-stagger-item');
    if (items.length === 0) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        items,
        { opacity: 0.25, y: 12 },
        {
          opacity: 1,
          y: 0,
          duration: 0.4,
          stagger: 0.05,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
        }
      );
    }, container);

    return () => ctx.revert();
  }, [selectedDeckId, state.decks.length]);

  // Subtle spring entrance when advancing to a study card
  useEffect(() => {
    const stage = studyStageRef.current;
    if (!stage || !isStudying || !currentStudyCard) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        stage,
        { opacity: 0.35, y: 12, scale: 0.98 },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.38,
          ease: 'back.out(1.2)',
          clearProps: 'transform,opacity',
        }
      );
    }, stage);

    return () => ctx.revert();
  }, [isStudying, currentStudyCard?.id]);

  return (
    <div ref={rootRef} data-testid="anki-view" className="space-y-4 pb-6">
      {/* Top Overview Strip */}
      <GlassCard className="p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium" style={{ color: 'var(--ink-secondary)' }}>
            <Layers className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
            <span>Интервальное повторение SM-2</span>
          </div>
          <h1 className="text-xl font-semibold tracking-tight" style={{ color: 'var(--ink-primary)' }}>
            Карточки памяти
          </h1>
          <p className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
            Всего колод: <span className="tabular-nums font-medium">{state.decks.length}</span> · К повторению сейчас:{' '}
            <span className="tabular-nums font-semibold" style={{ color: 'var(--accent-primary)' }}>
              {totalDueAllDecks}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <GlassButton
            type="button"
            variant="primary"
            size="md"
            data-testid="anki-new-deck-btn"
            onClick={() => setNewDeckOpen(true)}
          >
            <Plus className="w-4 h-4" />
            Новая колода
          </GlassButton>
        </div>
      </GlassCard>

      {/* Empty Starter Screen OR Split Deck Workspace */}
      {state.decks.length === 0 ? (
        <GlassCard
          elevated
          refract
          specular
          data-testid="anki-empty-state"
          className="anki-stagger-item p-10 sm:p-14 text-center space-y-5 max-w-2xl mx-auto"
        >
          <div
            className="w-16 h-16 rounded-[22px] mx-auto flex items-center justify-center"
            style={{
              backgroundColor: 'var(--accent-soft)',
              color: 'var(--accent-primary)',
              border: '1px solid var(--accent-ring)',
            }}
          >
            <BookOpen className="w-7 h-7" />
          </div>
          <div className="space-y-2 max-w-md mx-auto">
            <h2 className="text-lg font-semibold tracking-tight" style={{ color: 'var(--ink-primary)' }}>
              Создайте первую колоду карточек
            </h2>
            <p className="text-sm leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
              Алгоритм SM-2 автоматически подберёт оптимальный интервал повторения для каждой темы — от 10 минут до нескольких месяцев.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <GlassButton
              type="button"
              variant="primary"
              size="lg"
              onClick={() => setNewDeckOpen(true)}
            >
              <Plus className="w-4 h-4" />
              Создать первую колоду
            </GlassButton>
          </div>
          <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
            После создания колоды вы сможете добавлять карточки вручную или импортировать их из CSV и JSON.
          </p>
        </GlassCard>
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Deck Selector Rail */}
        <aside className="lg:col-span-4 space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--ink-muted)' }}>
              Колоды
            </span>
            <span className="text-[11px] tabular-nums" style={{ color: 'var(--ink-muted)' }}>
              {state.cards.length} карт.
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
            {state.decks.map((deck) => {
                const stats = deckStats.get(deck.id) ?? { total: 0, due: 0, mastery: 0 };
                const subject = deck.subjectId ? subjectById.get(deck.subjectId) : undefined;
                const isSelected = deck.id === selectedDeckId;

                return (
                  <GlassCard
                    key={deck.id}
                    interactive
                    elevated={isSelected}
                    data-testid={`anki-deck-${deck.id}`}
                    onClick={() => handleSelectDeck(deck.id)}
                    className="anki-stagger-item p-4 transition-all"
                    style={
                      isSelected
                        ? {
                            borderColor: 'var(--accent-primary)',
                            boxShadow: '0 0 0 1px var(--accent-ring), var(--glass-shadow)',
                          }
                        : undefined
                    }
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-sm truncate" style={{ color: 'var(--ink-primary)' }}>
                          {deck.title}
                        </div>
                        {deck.description && (
                          <p className="text-xs mt-0.5 line-clamp-1" style={{ color: 'var(--ink-secondary)' }}>
                            {deck.description}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        aria-label={`Удалить колоду ${deck.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteDeck(deck.id);
                        }}
                        className="p-1.5 rounded-lg opacity-65 hover:opacity-100 transition-opacity cursor-pointer"
                        style={{ color: 'var(--semantic-danger)' }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 mt-3">
                      <div>
                        {subject ? (
                          <SubjectPill name={subject.name} shortCode={subject.shortCode} color={subject.color} />
                        ) : (
                          <span className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                            Без предмета
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-xs tabular-nums">
                        <span
                          className="px-2 py-0.5 rounded-full font-medium text-[11px]"
                          style={
                            stats.due > 0
                              ? {
                                  backgroundColor: 'var(--accent-soft)',
                                  color: 'var(--accent-primary)',
                                }
                              : {
                                  backgroundColor: 'var(--semantic-success-soft)',
                                  color: 'var(--semantic-success)',
                                }
                          }
                        >
                          {stats.due > 0 ? `${stats.due} к повт.` : 'Готово'}
                        </span>
                        <span className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                          {stats.total} карт.
                        </span>
                      </div>
                    </div>

                    {/* Mastery Progress Bar */}
                    <div className="mt-3 space-y-1">
                      <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                        <span>Освоение</span>
                        <span className="tabular-nums font-medium">{stats.mastery}%</span>
                      </div>
                      <div
                        className="h-1.5 w-full rounded-full overflow-hidden"
                        style={{ backgroundColor: 'var(--glass-surface-subtle)' }}
                      >
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${stats.mastery}%`,
                            backgroundColor: 'var(--accent-primary)',
                          }}
                        />
                      </div>
                    </div>
                  </GlassCard>
                );
              })}
          </div>
        </aside>

        {/* Active Deck Workspace */}
        <section className="lg:col-span-8 space-y-4">
          {!selectedDeck ? (
            <GlassCard className="p-10 text-center space-y-3">
              <BookOpen className="w-8 h-8 mx-auto" style={{ color: 'var(--ink-muted)' }} />
              <h2 className="text-base font-semibold">Выберите или создайте колоду</h2>
              <p className="text-xs max-w-md mx-auto" style={{ color: 'var(--ink-secondary)' }}>
                Карточки используют алгоритм интервального повторения SM-2 и автоматически подбирают оптимальный день следующего показа.
              </p>
            </GlassCard>
          ) : (
            <>
              {/* Deck Header */}
              <GlassCard className="p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-semibold tracking-tight truncate">{selectedDeck.title}</h2>
                    {selectedSubject && (
                      <SubjectPill
                        name={selectedSubject.name}
                        shortCode={selectedSubject.shortCode}
                        color={selectedSubject.color}
                      />
                    )}
                  </div>
                  {selectedDeck.description && (
                    <p className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
                      {selectedDeck.description}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-3 text-xs pt-0.5" style={{ color: 'var(--ink-muted)' }}>
                    <span className="tabular-nums">
                      К повторению:{' '}
                      <strong style={{ color: 'var(--ink-primary)' }}>{dueCards.length}</strong>
                    </span>
                    <span className="tabular-nums">
                      Всего: <strong style={{ color: 'var(--ink-primary)' }}>{deckCards.length}</strong>
                    </span>
                    <span className="tabular-nums">
                      Освоено: <strong style={{ color: 'var(--ink-primary)' }}>{selectedDeckStats?.mastery ?? 0}%</strong>
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {isStudying ? (
                    <GlassButton type="button" variant="subtle" size="md" onClick={exitStudySession}>
                      <ArrowLeft className="w-4 h-4" />
                      К карточкам
                    </GlassButton>
                  ) : (
                    <GlassButton
                      type="button"
                      variant={dueCards.length > 0 ? 'primary' : 'subtle'}
                      size="md"
                      data-testid="anki-study-btn"
                      disabled={deckCards.length === 0}
                      onClick={() => startStudySession(dueCards.length === 0)}
                    >
                      <Sparkles className="w-4 h-4" />
                      {dueCards.length > 0
                        ? `Учить (${dueCards.length})`
                        : deckCards.length > 0
                          ? `Повторить все (${deckCards.length})`
                          : 'Нет карточек'}
                    </GlassButton>
                  )}
                </div>
              </GlassCard>

              {/* Study Session Mode OR Card Management View */}
              {isStudying ? (
                <div className="space-y-4">
                  {/* Session Progress */}
                  <GlassCard subtle className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs font-medium tabular-nums" style={{ color: 'var(--ink-secondary)' }}>
                      {currentStudyCard ? (
                        <>
                          Осталось в очереди: <strong style={{ color: 'var(--ink-primary)' }}>{sessionQueue.length}</strong> · Повторено:{' '}
                          <strong style={{ color: 'var(--ink-primary)' }}>{reviewedCount}</strong>
                        </>
                      ) : (
                        <>Сессия завершена · Повторено: {reviewedCount}</>
                      )}
                    </div>
                    {lastFeedback && (
                      <div className="text-xs font-medium" style={{ color: 'var(--accent-primary)' }}>
                        {lastFeedback}
                      </div>
                    )}
                  </GlassCard>

                  {currentStudyCard ? (
                    <div ref={studyStageRef} className="space-y-4">
                      {/* 3D Flip Card */}
                      <div className="perspective-1200 w-full max-w-2xl mx-auto">
                        <div
                          data-testid="anki-flashcard"
                          data-flipped={isFlipped ? 'true' : 'false'}
                          role="button"
                          tabIndex={0}
                          aria-label="Перевернуть карточку"
                          onClick={() => setIsFlipped((prev) => !prev)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setIsFlipped((prev) => !prev);
                            }
                          }}
                          style={{
                            transitionProperty: 'transform',
                            transitionDuration: prefersReducedMotion ? '0ms' : '620ms',
                            transitionTimingFunction: 'cubic-bezier(0.34, 1.45, 0.64, 1)',
                          }}
                          className={`preserve-3d relative w-full min-h-[330px] sm:min-h-[360px] cursor-pointer ${
                            isFlipped ? 'rotate-y-180' : ''
                          }`}
                        >
                          {/* Front Face */}
                          <div
                            className={`backface-hidden absolute inset-0 glass-panel-elevated p-6 sm:p-8 flex flex-col justify-between ${
                              isFlipped ? 'pointer-events-none' : 'pointer-events-auto'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full"
                                style={{
                                  backgroundColor: 'var(--accent-soft)',
                                  color: 'var(--accent-primary)',
                                }}
                              >
                                Вопрос
                              </span>
                              <div className="flex flex-wrap gap-1.5">
                                {currentStudyCard.tags.map((tag) => (
                                  <span
                                    key={tag}
                                    className="text-[11px] px-2 py-0.5 rounded-full"
                                    style={{
                                      backgroundColor: 'var(--glass-surface-subtle)',
                                      color: 'var(--ink-secondary)',
                                      border: '1px solid var(--glass-border)',
                                    }}
                                  >
                                    #{tag}
                                  </span>
                                ))}
                              </div>
                            </div>

                            <div className="my-auto py-4 text-center space-y-4">
                              <p
                                className="text-lg sm:text-xl font-medium leading-relaxed whitespace-pre-wrap"
                                style={{ color: 'var(--ink-primary)' }}
                              >
                                {currentStudyCard.front}
                              </p>

                              {currentStudyCard.hint && (
                                <div className="flex flex-col items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setShowHint((prev) => !prev);
                                    }}
                                    className="inline-flex items-center gap-1.5 text-xs px-3 py-1 rounded-full transition-colors cursor-pointer"
                                    style={{
                                      backgroundColor: 'var(--glass-surface-subtle)',
                                      color: 'var(--ink-secondary)',
                                      border: '1px solid var(--glass-border)',
                                    }}
                                  >
                                    <HelpCircle className="w-3.5 h-3.5" />
                                    <span>{showHint ? 'Скрыть подсказку' : 'Показать подсказку'}</span>
                                  </button>
                                  {showHint && (
                                    <div
                                      className="text-xs px-3.5 py-2 rounded-[14px] max-w-md"
                                      style={{
                                        backgroundColor: 'var(--semantic-warning-soft)',
                                        color: 'var(--ink-primary)',
                                      }}
                                    >
                                      {currentStudyCard.hint}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>

                            <div className="flex items-center justify-center gap-2 text-xs" style={{ color: 'var(--ink-muted)' }}>
                              <Eye className="w-3.5 h-3.5" />
                              <span>Нажмите на карточку или Пробел, чтобы увидеть ответ</span>
                            </div>
                          </div>

                          {/* Back Face */}
                          <div
                            className={`backface-hidden rotate-y-180 absolute inset-0 glass-panel-elevated p-6 sm:p-8 flex flex-col justify-between ${
                              isFlipped ? 'pointer-events-auto' : 'pointer-events-none'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full"
                                style={{
                                  backgroundColor: 'var(--semantic-success-soft)',
                                  color: 'var(--semantic-success)',
                                }}
                              >
                                Ответ
                              </span>
                              <span className="text-[11px] tabular-nums" style={{ color: 'var(--ink-muted)' }}>
                                Повт.: {currentStudyCard.repetitions} · EF {currentStudyCard.easeFactor.toFixed(2)}
                              </span>
                            </div>

                            <div className="my-auto py-4 space-y-4 text-center">
                              <p
                                className="text-xs line-clamp-2 max-w-lg mx-auto"
                                style={{ color: 'var(--ink-muted)' }}
                              >
                                {currentStudyCard.front}
                              </p>
                              <div
                                className="h-px w-16 mx-auto"
                                style={{ backgroundColor: 'var(--glass-border-strong)' }}
                              />
                              <p
                                className="text-lg sm:text-xl font-medium leading-relaxed whitespace-pre-wrap"
                                style={{ color: 'var(--ink-primary)' }}
                              >
                                {currentStudyCard.back}
                              </p>
                            </div>

                            <div className="text-center text-xs" style={{ color: 'var(--ink-muted)' }}>
                              Оцените, насколько легко вспомнили ответ (клавиши 1–4)
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Controls Bar: Flip + SM-2 Ratings */}
                      <div className="w-full max-w-2xl mx-auto space-y-3">
                        <div className="flex justify-center">
                          <GlassButton
                            type="button"
                            variant={isFlipped ? 'subtle' : 'primary'}
                            size="lg"
                            data-testid="anki-flip-btn"
                            onClick={() => setIsFlipped((prev) => !prev)}
                          >
                            <RotateCcw className="w-4 h-4" />
                            {isFlipped ? 'Вернуться к вопросу' : 'Показать ответ'}
                          </GlassButton>
                        </div>

                        {isFlipped && ratingPreviews && (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                            {RATING_OPTIONS.map((opt) => (
                              <button
                                key={opt.rating}
                                type="button"
                                data-testid={opt.testId}
                                onClick={() => handleRateCard(opt.rating)}
                                className="p-3 rounded-[16px] text-left glass-specular-rim glass-interactive transition-all duration-150 cursor-pointer"
                                style={{
                                  backgroundColor: opt.bg,
                                  color: opt.color,
                                  border: `1px solid ${opt.border}`,
                                }}
                              >
                                <div className="flex items-center justify-between">
                                  <span className="text-sm font-semibold">{opt.label}</span>
                                  <span
                                    className="text-[10px] font-mono-code px-1.5 py-0.5 rounded"
                                    style={{ backgroundColor: 'var(--glass-surface-strong)' }}
                                  >
                                    {opt.shortcut}
                                  </span>
                                </div>
                                <div className="text-xs mt-1 tabular-nums opacity-90">
                                  {ratingPreviews[opt.rating]}
                                </div>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    /* Session Completed Screen */
                    <GlassCard elevated refract specular className="p-8 sm:p-10 text-center space-y-4 max-w-xl mx-auto">
                      <div
                        className="w-12 h-12 rounded-full mx-auto flex items-center justify-center"
                        style={{
                          backgroundColor: 'var(--semantic-success-soft)',
                          color: 'var(--semantic-success)',
                        }}
                      >
                        <CheckCircle2 className="w-6 h-6" />
                      </div>
                      <div className="space-y-1">
                        <h3 className="text-lg font-semibold">Сессия завершена</h3>
                        <p className="text-sm" style={{ color: 'var(--ink-secondary)' }}>
                          Вы повторили <span className="tabular-nums font-semibold">{reviewedCount}</span> карт. В этой колоде к повторению осталось: <span className="tabular-nums font-semibold">{dueCards.length}</span>.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                        <GlassButton type="button" variant="primary" onClick={exitStudySession}>
                          Вернуться к колоде
                        </GlassButton>
                        {deckCards.length > 0 && (
                          <GlassButton type="button" variant="subtle" onClick={() => startStudySession(true)}>
                            <RotateCcw className="w-4 h-4" />
                            Повторить ещё раз
                          </GlassButton>
                        )}
                      </div>
                    </GlassCard>
                  )}
                </div>
              ) : (
                /* Card Management View */
                <div className="space-y-3">
                  {/* Search + Actions Toolbar */}
                  <GlassCard subtle className="p-3 flex flex-wrap items-center justify-between gap-2.5">
                    <div className="relative flex-1 min-w-[200px]">
                      <Search
                        className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        style={{ color: 'var(--ink-muted)' }}
                      />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Поиск карточек по вопросу, ответу или тегу…"
                        aria-label="Поиск карточек"
                        className="glass-input w-full pl-9 pr-3 py-2 text-xs"
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <GlassButton
                        type="button"
                        variant="subtle"
                        size="sm"
                        onClick={() => {
                          setImportStatus(null);
                          setIoModalOpen(true);
                        }}
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        Импорт / Экспорт
                      </GlassButton>
                      <GlassButton
                        type="button"
                        variant="primary"
                        size="sm"
                        data-testid="anki-add-card-btn"
                        onClick={openCreateCardModal}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Новая карточка
                      </GlassButton>
                    </div>
                  </GlassCard>

                  {/* Cards List */}
                  {filteredDeckCards.length === 0 ? (
                    <GlassCard className="p-8 text-center space-y-3">
                      <p className="text-sm" style={{ color: 'var(--ink-secondary)' }}>
                        {deckCards.length === 0
                          ? 'В этой колоде пока нет карточек.'
                          : 'По вашему запросу карточки не найдены.'}
                      </p>
                      {deckCards.length === 0 && (
                        <GlassButton type="button" variant="primary" size="sm" onClick={openCreateCardModal}>
                          <Plus className="w-3.5 h-3.5" />
                          Добавить первую карточку
                        </GlassButton>
                      )}
                    </GlassCard>
                  ) : (
                    <div className="space-y-2.5">
                      {filteredDeckCards.map((card) => {
                        const due = isCardDue(card);
                        return (
                          <GlassCard key={card.id} className="anki-stagger-item p-4 space-y-2.5">
                            <div className="flex items-start justify-between gap-3">
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 flex-1 min-w-0">
                                <div className="space-y-1">
                                  <div className="text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--ink-muted)' }}>
                                    Вопрос
                                  </div>
                                  <div className="text-sm font-medium whitespace-pre-wrap break-words">
                                    {card.front}
                                  </div>
                                </div>
                                <div className="space-y-1">
                                  <div className="text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--ink-muted)' }}>
                                    Ответ
                                  </div>
                                  <div
                                    className="text-sm whitespace-pre-wrap break-words"
                                    style={{ color: 'var(--ink-secondary)' }}
                                  >
                                    {card.back}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  aria-label="Редактировать карточку"
                                  onClick={() => openEditCardModal(card)}
                                  className="p-1.5 rounded-lg hover:opacity-80 transition-opacity cursor-pointer"
                                  style={{
                                    backgroundColor: 'var(--glass-surface-subtle)',
                                    color: 'var(--ink-secondary)',
                                  }}
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  aria-label="Удалить карточку"
                                  onClick={() => deleteCard(card.id)}
                                  className="p-1.5 rounded-lg hover:opacity-80 transition-opacity cursor-pointer"
                                  style={{
                                    backgroundColor: 'var(--semantic-danger-soft)',
                                    color: 'var(--semantic-danger)',
                                  }}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t text-[11px]" style={{ borderColor: 'var(--glass-border)' }}>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {card.hint && (
                                  <span
                                    className="px-2 py-0.5 rounded-full"
                                    style={{
                                      backgroundColor: 'var(--semantic-warning-soft)',
                                      color: 'var(--semantic-warning)',
                                    }}
                                  >
                                    Подсказка: {card.hint}
                                  </span>
                                )}
                                {card.tags.map((tag) => (
                                  <span
                                    key={tag}
                                    className="px-2 py-0.5 rounded-full"
                                    style={{
                                      backgroundColor: 'var(--glass-surface-subtle)',
                                      color: 'var(--ink-secondary)',
                                    }}
                                  >
                                    #{tag}
                                  </span>
                                ))}
                              </div>

                              <div className="flex items-center gap-2.5 tabular-nums" style={{ color: 'var(--ink-muted)' }}>
                                <span
                                  className="px-2 py-0.5 rounded-full font-medium"
                                  style={
                                    due
                                      ? {
                                          backgroundColor: 'var(--accent-soft)',
                                          color: 'var(--accent-primary)',
                                        }
                                      : {
                                          backgroundColor: 'var(--semantic-success-soft)',
                                          color: 'var(--semantic-success)',
                                        }
                                  }
                                >
                                  {due
                                    ? 'К повторению'
                                    : `Интервал: ${formatIntervalLabel(card.intervalDays)}`}
                                </span>
                                <span>Повт.: {card.repetitions}</span>
                                <span>EF {card.easeFactor.toFixed(2)}</span>
                              </div>
                            </div>
                          </GlassCard>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      </div>
      )}

      {/* Modal: Create Deck */}
      <GlassModal
        open={newDeckOpen}
        onClose={() => setNewDeckOpen(false)}
        title="Новая колода карточек"
        subtitle="Сгруппируйте карточки по предмету или экзаменационной теме"
      >
        <form onSubmit={handleCreateDeck} className="space-y-4">
          <div>
            <label htmlFor="anki-deck-title" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
              Название колоды
            </label>
            <input
              id="anki-deck-title"
              type="text"
              required
              value={deckTitle}
              onChange={(e) => setDeckTitle(e.target.value)}
              placeholder="Например: Дифференциальные уравнения"
              className="glass-input w-full px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="anki-deck-subject" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
              Предмет (необязательно)
            </label>
            <select
              id="anki-deck-subject"
              value={deckSubjectId}
              onChange={(e) => setDeckSubjectId(e.target.value)}
              className="glass-input w-full px-3 py-2 text-sm"
            >
              <option value="">Без привязки к предмету</option>
              {state.subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.shortCode} · {subject.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="anki-deck-desc" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
              Описание
            </label>
            <textarea
              id="anki-deck-desc"
              rows={2}
              value={deckDescription}
              onChange={(e) => setDeckDescription(e.target.value)}
              placeholder="Кратко о содержании колоды…"
              className="glass-input w-full px-3 py-2 text-sm resize-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <GlassButton type="button" variant="ghost" onClick={() => setNewDeckOpen(false)}>
              Отмена
            </GlassButton>
            <GlassButton type="submit" variant="primary">
              Создать колоду
            </GlassButton>
          </div>
        </form>
      </GlassModal>

      {/* Modal: Create / Edit Card */}
      <GlassModal
        open={cardModalOpen}
        onClose={() => setCardModalOpen(false)}
        title={editingCard ? 'Редактировать карточку' : 'Новая карточка'}
        subtitle={selectedDeck ? `Колода: ${selectedDeck.title}` : undefined}
      >
        <form onSubmit={handleSaveCard} className="space-y-4">
          <div>
            <label htmlFor="anki-card-front" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
              Лицевая сторона (Вопрос)
            </label>
            <textarea
              id="anki-card-front"
              required
              rows={3}
              value={cardForm.front}
              onChange={(e) => setCardForm((prev) => ({ ...prev, front: e.target.value }))}
              placeholder="Введите вопрос или термин…"
              className="glass-input w-full px-3 py-2 text-sm resize-y"
            />
          </div>

          <div>
            <label htmlFor="anki-card-back" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
              Обратная сторона (Ответ)
            </label>
            <textarea
              id="anki-card-back"
              required
              rows={3}
              value={cardForm.back}
              onChange={(e) => setCardForm((prev) => ({ ...prev, back: e.target.value }))}
              placeholder="Введите точный ответ или формулу…"
              className="glass-input w-full px-3 py-2 text-sm resize-y"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="anki-card-hint" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
                Подсказка (необязательно)
              </label>
              <input
                id="anki-card-hint"
                type="text"
                value={cardForm.hint}
                onChange={(e) => setCardForm((prev) => ({ ...prev, hint: e.target.value }))}
                placeholder="Наводящее слово…"
                className="glass-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="anki-card-tags" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ink-secondary)' }}>
                Теги (через запятую)
              </label>
              <input
                id="anki-card-tags"
                type="text"
                value={cardForm.tagsText}
                onChange={(e) => setCardForm((prev) => ({ ...prev, tagsText: e.target.value }))}
                placeholder="формулы, экзамен"
                className="glass-input w-full px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <GlassButton type="button" variant="ghost" onClick={() => setCardModalOpen(false)}>
              Отмена
            </GlassButton>
            <GlassButton type="submit" variant="primary">
              {editingCard ? 'Сохранить изменения' : 'Добавить карточку'}
            </GlassButton>
          </div>
        </form>
      </GlassModal>

      {/* Modal: Import / Export CSV & JSON */}
      <GlassModal
        open={ioModalOpen}
        onClose={() => setIoModalOpen(false)}
        title="Импорт и экспорт карточек"
        subtitle="Поддержка CSV (front, back, hint, tags) и JSON форматов"
        maxWidth="max-w-xl"
      >
        <div className="space-y-5">
          {/* Export section */}
          <div
            className="p-4 rounded-[16px] space-y-2.5"
            style={{
              backgroundColor: 'var(--glass-surface-subtle)',
              border: '1px solid var(--glass-border)',
            }}
          >
            <div className="text-xs font-semibold" style={{ color: 'var(--ink-primary)' }}>
              Экспорт текущей колоды ({deckCards.length} карт.)
            </div>
            <div className="flex flex-wrap gap-2">
              <GlassButton
                type="button"
                variant="subtle"
                size="sm"
                disabled={deckCards.length === 0}
                onClick={handleExportCsv}
              >
                <Download className="w-3.5 h-3.5" />
                Скачать CSV
              </GlassButton>
              <GlassButton
                type="button"
                variant="subtle"
                size="sm"
                disabled={deckCards.length === 0}
                onClick={handleExportJson}
              >
                <Download className="w-3.5 h-3.5" />
                Скачать JSON
              </GlassButton>
            </div>
          </div>

          {/* Import section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="anki-import-textarea" className="text-xs font-semibold" style={{ color: 'var(--ink-primary)' }}>
                Импорт из CSV или JSON
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-[12px] cursor-pointer transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: 'var(--glass-surface-subtle)',
                  border: '1px solid var(--glass-border)',
                  color: 'var(--ink-primary)',
                }}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Выбрать файл</span>
                <input
                  type="file"
                  accept=".csv,.json,.txt"
                  onChange={handleImportFileChange}
                  className="hidden"
                />
              </label>
            </div>

            <textarea
              id="anki-import-textarea"
              rows={5}
              value={importText}
              onChange={(e) => {
                setImportText(e.target.value);
                setImportStatus(null);
              }}
              placeholder={'front,back,hint,tags\n"Что такое O(1)?","Константная сложность","Не зависит от n","алгоритмы"\nили вставьте JSON-массив карточек'}
              className="glass-input w-full px-3 py-2 text-xs font-mono-code resize-y"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
                {importStatus ? (
                  <span style={{ color: 'var(--semantic-success)' }}>{importStatus}</span>
                ) : importText.trim() ? (
                  <span>
                    Распознано карточек:{' '}
                    <strong className="tabular-nums">{parsedImportDrafts.length}</strong>
                  </span>
                ) : (
                  <span>Вставьте текст или загрузите файл .csv / .json</span>
                )}
              </div>
              <GlassButton
                type="button"
                variant="primary"
                size="sm"
                disabled={parsedImportDrafts.length === 0}
                onClick={handleConfirmImport}
              >
                <Upload className="w-3.5 h-3.5" />
                Импортировать ({parsedImportDrafts.length})
              </GlassButton>
            </div>
          </div>
        </div>
      </GlassModal>
    </div>
  );
};
