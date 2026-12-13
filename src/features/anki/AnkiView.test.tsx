import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { WorkspaceProvider } from '../../context/WorkspaceContext';
import type { StudyWorkspaceState } from '../../types/domain';
import { AnkiView } from './AnkiView';

const STORAGE_KEY = 'atelier-study-workspace-v1';

function createEmptyWorkspace(): StudyWorkspaceState {
  const nowIso = new Date().toISOString();
  return {
    version: 1,
    settings: {
      theme: 'light',
      pomodoroMinutes: 25,
      shortBreakMinutes: 5,
      longBreakMinutes: 15,
      soundEnabled: true,
      ambientTrack: 'none',
      ambientVolume: 0.35,
    },
    subjects: [],
    tasks: [],
    events: [],
    focusSessions: [],
    decks: [],
    cards: [],
    notes: [],
    boards: [
      {
        id: 'board-main',
        title: 'Основная доска',
        background: 'dots',
        snapToGrid: false,
        viewport: { x: 0, y: 0, zoom: 1 },
        elements: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
    activeBoardId: 'board-main',
  };
}

function renderAnkiView(initialState: StudyWorkspaceState = createEmptyWorkspace()) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(initialState));
  return render(
    <WorkspaceProvider>
      <AnkiView />
    </WorkspaceProvider>
  );
}

describe('AnkiView', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('shows empty starter screen when no decks exist and allows creating first deck', async () => {
    renderAnkiView();

    const emptyState = await screen.findByTestId('anki-empty-state');
    expect(emptyState).toBeInTheDocument();
    expect(screen.getByText('Создайте первую колоду карточек')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Создать первую колоду/i }));
    fireEvent.change(screen.getByLabelText(/Название колоды/i), {
      target: { value: 'Алгоритмы' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Создать колоду/i }));

    await waitFor(() => {
      expect(screen.queryByTestId('anki-empty-state')).not.toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Алгоритмы' })).toBeInTheDocument();
      expect(screen.getByText('В этой колоде пока нет карточек.')).toBeInTheDocument();
    });
  });

  it('creates decks and cards from empty state, switches decks, and supports CSV/JSON import', async () => {
    renderAnkiView();

    await screen.findByTestId('anki-empty-state');

    // Create first deck
    fireEvent.click(screen.getByTestId('anki-new-deck-btn'));
    fireEvent.change(screen.getByLabelText(/Название колоды/i), {
      target: { value: 'Информатика' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Создать колоду/i }));

    await screen.findByRole('heading', { name: 'Информатика' });

    // Create a card in deck 1
    fireEvent.click(screen.getByTestId('anki-add-card-btn'));
    fireEvent.change(screen.getByLabelText(/Лицевая сторона/i), {
      target: { value: 'Что такое хэш-таблица?' },
    });
    fireEvent.change(screen.getByLabelText(/Обратная сторона/i), {
      target: { value: 'Структура данных со средним временем поиска O(1).' },
    });
    fireEvent.change(screen.getByLabelText(/Подсказка/i), {
      target: { value: 'Ключ -> значение' },
    });
    fireEvent.change(screen.getByLabelText(/Теги/i), {
      target: { value: 'структуры, хэш' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Добавить карточку/i }));

    expect(screen.getByText('Что такое хэш-таблица?')).toBeInTheDocument();
    expect(screen.getByTestId('anki-study-btn')).toHaveTextContent('Учить (1)');

    // Import 2 cards via CSV
    fireEvent.click(screen.getByRole('button', { name: /Импорт \/ Экспорт/i }));
    const textarea = screen.getByLabelText(/Импорт из CSV или JSON/i);
    fireEvent.change(textarea, {
      target: {
        value: 'front,back,hint,tags\nBFS,Обход в ширину,Очередь,графы\nDFS,Обход в глубину,Стек,графы',
      },
    });
    fireEvent.click(screen.getByRole('button', { name: /Импортировать \(2\)/i }));

    await waitFor(() => {
      expect(screen.getByText('Импортировано карточек: 2')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));

    expect(screen.getByTestId('anki-study-btn')).toHaveTextContent('Учить (3)');

    // Create second deck and switch back
    fireEvent.click(screen.getByTestId('anki-new-deck-btn'));
    fireEvent.change(screen.getByLabelText(/Название колоды/i), {
      target: { value: 'Математика' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Создать колоду/i }));

    await screen.findByRole('heading', { name: 'Математика' });
    expect(screen.getByText('В этой колоде пока нет карточек.')).toBeInTheDocument();

    // Switch back to Информатика
    fireEvent.click(screen.getByText('Информатика'));
    expect(screen.getByText('Что такое хэш-таблица?')).toBeInTheDocument();
  });

  it('flips flashcard in study mode, toggles hint, and updates due count when rating a card', async () => {
    renderAnkiView();

    await screen.findByTestId('anki-empty-state');

    fireEvent.click(screen.getByTestId('anki-new-deck-btn'));
    fireEvent.change(screen.getByLabelText(/Название колоды/i), {
      target: { value: 'Алгоритмы' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Создать колоду/i }));

    // Add 2 cards
    for (const [q, a, h] of [
      ['Сложность бинарного поиска?', 'O(log n)', 'Деление пополам'],
      ['FIFO или LIFO у стека?', 'LIFO', 'Последним вошёл'],
    ]) {
      fireEvent.click(await screen.findByTestId('anki-add-card-btn'));
      fireEvent.change(screen.getByLabelText(/Лицевая сторона/i), { target: { value: q } });
      fireEvent.change(screen.getByLabelText(/Обратная сторона/i), { target: { value: a } });
      fireEvent.change(screen.getByLabelText(/Подсказка/i), { target: { value: h } });
      fireEvent.click(screen.getByRole('button', { name: /Добавить карточку/i }));
    }

    const studyBtn = await screen.findByTestId('anki-study-btn');
    expect(studyBtn).toHaveTextContent('Учить (2)');

    fireEvent.click(studyBtn);

    const flashcard = screen.getByTestId('anki-flashcard');
    expect(flashcard).not.toHaveClass('rotate-y-180');

    // Toggle hint without flipping card
    const hintBtn = screen.getByRole('button', { name: /Показать подсказку/i });
    fireEvent.click(hintBtn);
    expect(screen.getByText('Последним вошёл')).toBeInTheDocument();
    expect(flashcard).not.toHaveClass('rotate-y-180');

    // Flip card via flip button
    fireEvent.click(screen.getByTestId('anki-flip-btn'));
    expect(flashcard).toHaveClass('rotate-y-180');

    const againBtn = screen.getByTestId('anki-rate-again');
    const hardBtn = screen.getByTestId('anki-rate-hard');
    const goodBtn = screen.getByTestId('anki-rate-good');
    const easyBtn = screen.getByTestId('anki-rate-easy');

    expect(againBtn).toHaveTextContent('< 10 мин');
    expect(hardBtn).toHaveTextContent('12 ч');
    expect(goodBtn).toHaveTextContent('1 дн');
    expect(easyBtn).toHaveTextContent('4 дн');

    fireEvent.click(goodBtn);

    await waitFor(() => {
      expect(screen.getByText(/1 к повт\./)).toBeInTheDocument();
    });

    expect(screen.getByTestId('anki-flashcard')).not.toHaveClass('rotate-y-180');
  });

  it('supports Space to flip and 1-4 keys to rate during study session, and deleting deck returns to empty state', async () => {
    renderAnkiView();

    await screen.findByTestId('anki-empty-state');

    fireEvent.click(screen.getByTestId('anki-new-deck-btn'));
    fireEvent.change(screen.getByLabelText(/Название колоды/i), {
      target: { value: 'English C1' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Создать колоду/i }));

    fireEvent.click(await screen.findByTestId('anki-add-card-btn'));
    fireEvent.change(screen.getByLabelText(/Лицевая сторона/i), {
      target: { value: 'To shed light on' },
    });
    fireEvent.change(screen.getByLabelText(/Обратная сторона/i), {
      target: { value: 'Прояснить вопрос' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Добавить карточку/i }));

    fireEvent.click(screen.getByTestId('anki-study-btn'));

    const flashcard = screen.getByTestId('anki-flashcard');
    expect(flashcard).not.toHaveClass('rotate-y-180');

    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    expect(flashcard).toHaveClass('rotate-y-180');

    fireEvent.keyDown(window, { key: '3', code: 'Digit3' });

    await waitFor(() => {
      expect(screen.getByText('Сессия завершена')).toBeInTheDocument();
      expect(screen.getByText('Готово')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Удалить колоду English C1' }));
    await waitFor(() => {
      expect(screen.getByTestId('anki-empty-state')).toBeInTheDocument();
    });
  });
});
