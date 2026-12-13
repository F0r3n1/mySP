import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { WorkspaceProvider } from '../../context/WorkspaceContext';
import { AnkiView } from './AnkiView';

function renderAnkiView() {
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

  it('renders decks and supports switching between decks', async () => {
    renderAnkiView();

    const view = await screen.findByTestId('anki-view');
    expect(view).toBeInTheDocument();

    expect(
      screen.getByText(/Какова временная сложность бинарного поиска/i)
    ).toBeInTheDocument();

    const mathDeckBtn = screen.getByTestId('anki-deck-deck-math');
    fireEvent.click(mathDeckBtn);

    expect(screen.getByText(/Чему равен объём правильной пирамиды/i)).toBeInTheDocument();
  });

  it('flips flashcard in study mode, toggles hint, and updates due count when rating a card', async () => {
    renderAnkiView();

    const studyBtn = await screen.findByTestId('anki-study-btn');
    expect(studyBtn).toHaveTextContent('Учить (2)');

    fireEvent.click(studyBtn);

    const flashcard = screen.getByTestId('anki-flashcard');
    expect(flashcard).not.toHaveClass('rotate-y-180');

    // Toggle hint without flipping the card
    const hintBtn = screen.getByRole('button', { name: /Показать подсказку/i });
    fireEvent.click(hintBtn);
    expect(screen.getByText('Деление интервала пополам')).toBeInTheDocument();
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

    const csDeckCard = screen.getByTestId('anki-deck-deck-cs');
    await waitFor(() => {
      expect(csDeckCard).toHaveTextContent('1 к повт.');
    });

    expect(screen.getByTestId('anki-flashcard')).not.toHaveClass('rotate-y-180');
  });

  it('supports Space to flip and 1-4 keys to rate during study session', async () => {
    renderAnkiView();

    // Select deck-eng which has 1 card
    fireEvent.click(await screen.findByTestId('anki-deck-deck-eng'));
    fireEvent.click(screen.getByTestId('anki-study-btn'));

    const flashcard = screen.getByTestId('anki-flashcard');
    expect(flashcard).not.toHaveClass('rotate-y-180');

    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    expect(flashcard).toHaveClass('rotate-y-180');

    fireEvent.keyDown(window, { key: '3', code: 'Digit3' });

    await waitFor(() => {
      expect(screen.getByText('Сессия завершена')).toBeInTheDocument();
      expect(screen.getByTestId('anki-deck-deck-eng')).toHaveTextContent('Готово');
    });
  });

  it('creates a new card via modal and imports cards via CSV/JSON', async () => {
    renderAnkiView();

    const addCardBtn = await screen.findByTestId('anki-add-card-btn');
    fireEvent.click(addCardBtn);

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
    expect(screen.getByTestId('anki-study-btn')).toHaveTextContent('Учить (3)');

    // Import 2 cards via CSV in modal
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
  });

  it('creates and deletes a custom deck', async () => {
    renderAnkiView();

    fireEvent.click(await screen.findByTestId('anki-new-deck-btn'));
    fireEvent.change(screen.getByLabelText(/Название колоды/i), {
      target: { value: 'Линейная алгебра' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Создать колоду/i }));

    expect(await screen.findByRole('heading', { name: 'Линейная алгебра' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Удалить колоду Линейная алгебра' }));
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Линейная алгебра' })).not.toBeInTheDocument();
    });
  });
});
