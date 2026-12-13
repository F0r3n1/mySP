import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { WorkspaceProvider } from '../../context/WorkspaceContext';
import type { StudyWorkspaceState } from '../../types/domain';
import { TrackerView } from './TrackerView';

const STORAGE_KEY = 'atelier-study-workspace-v1';

function seedEmptyWorkspace() {
  const nowIso = new Date().toISOString();
  const emptyState: StudyWorkspaceState = {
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
  localStorage.setItem(STORAGE_KEY, JSON.stringify(emptyState));
}

function renderTracker() {
  return render(
    <WorkspaceProvider>
      <TrackerView />
    </WorkspaceProvider>
  );
}

describe('TrackerView', () => {
  beforeEach(() => {
    localStorage.clear();
    seedEmptyWorkspace();
  });

  it('renders clean empty states when workspace starts empty', async () => {
    renderTracker();

    expect(screen.getByTestId('tracker-view')).toBeInTheDocument();
    expect(screen.getByTestId('tracker-add-task')).toBeInTheDocument();
    expect(screen.getByTestId('tracker-add-subject')).toBeInTheDocument();

    expect(await screen.findByTestId('tracker-subjects-empty')).toBeInTheDocument();
    expect(screen.getByTestId('tracker-tasks-empty')).toBeInTheDocument();
  });

  it('creates a new subject from empty state and makes it available across the tracker', async () => {
    const user = userEvent.setup();
    renderTracker();

    await screen.findByTestId('tracker-subjects-empty');
    await user.click(screen.getByTestId('tracker-empty-add-subject'));

    const modal = screen.getByTestId('subject-modal');
    expect(modal).toBeInTheDocument();

    await user.type(screen.getByTestId('subject-name-input'), 'Биология');
    await user.type(screen.getByTestId('subject-code-input'), 'БИО');
    await user.click(screen.getByTestId('subject-swatch-sage'));
    await user.type(screen.getByTestId('subject-teacher-input'), 'Мария Ивановна');
    await user.clear(screen.getByTestId('subject-goal-input'));
    await user.type(screen.getByTestId('subject-goal-input'), '4');

    await user.click(screen.getByTestId('subject-save-btn'));

    await waitFor(() => {
      expect(screen.queryByTestId('subject-modal')).not.toBeInTheDocument();
    });

    const subjectsSection = screen.getByLabelText('Предметы');
    expect(within(subjectsSection).getByText('БИО · Биология')).toBeInTheDocument();
    expect(within(subjectsSection).getByText(/Мария Ивановна/)).toBeInTheDocument();
    expect(
      within(screen.getByTestId('tracker-filter-subject')).getByText('БИО · Биология')
    ).toBeInTheDocument();
  });

  it('creates a subject and a task with subtasks, then toggles task and subtask status', async () => {
    const user = userEvent.setup();
    renderTracker();

    await screen.findByTestId('tracker-subjects-empty');

    // Create subject first
    await user.click(screen.getByTestId('tracker-add-subject'));
    await user.type(screen.getByTestId('subject-name-input'), 'Математика');
    await user.type(screen.getByTestId('subject-code-input'), 'МАТ');
    await user.click(screen.getByTestId('subject-save-btn'));

    await waitFor(() => {
      expect(screen.queryByTestId('subject-modal')).not.toBeInTheDocument();
    });

    // Create task with subtask
    await user.click(screen.getByTestId('tracker-add-task'));
    expect(screen.getByTestId('task-modal')).toBeInTheDocument();

    await user.type(screen.getByTestId('task-title-input'), 'Решить вариант ЕГЭ №7');
    await user.selectOptions(screen.getByTestId('task-priority-select'), 'high');

    await user.type(screen.getByTestId('modal-subtask-input'), 'Решить часть 1');
    await user.click(screen.getByTestId('modal-subtask-add'));
    expect(within(screen.getByTestId('task-modal')).getByText('Решить часть 1')).toBeInTheDocument();

    await user.click(screen.getByTestId('task-save-btn'));

    await waitFor(() => {
      expect(screen.queryByTestId('task-modal')).not.toBeInTheDocument();
    });

    const createdHeading = screen.getByText('Решить вариант ЕГЭ №7');
    expect(createdHeading).toBeInTheDocument();

    const listView = screen.getByTestId('tracker-list-view');
    const createdCard = createdHeading.closest('[data-testid^="task-card-"]') as HTMLElement;
    expect(createdCard).not.toBeNull();
    const taskId = createdCard.getAttribute('data-testid')!.replace('task-card-', '');

    // Toggle task completion
    await user.click(within(listView).getByTestId(`task-toggle-${taskId}`));
    await waitFor(() => {
      expect(screen.getByText('Решить вариант ЕГЭ №7')).toHaveClass('line-through');
    });

    // Toggle back to todo
    await user.click(within(listView).getByTestId(`task-toggle-${taskId}`));
    await waitFor(() => {
      expect(screen.getByText('Решить вариант ЕГЭ №7')).not.toHaveClass('line-through');
    });

    // Expand subtasks and toggle inline subtask
    await user.click(screen.getByTestId(`task-expand-${taskId}`));
    const subtasksPanel = screen.getByTestId(`task-subtasks-panel-${taskId}`);
    const subtaskBtn = within(subtasksPanel).getByText('Решить часть 1').closest('button')!;
    await user.click(subtaskBtn);

    await waitFor(() => {
      expect(within(subtasksPanel).getByText('Решить часть 1')).toHaveClass('line-through');
    });
  });

  it('switches between List and Kanban views, creates tasks, moves across columns, and filters by search', async () => {
    const user = userEvent.setup();
    renderTracker();

    await screen.findByTestId('tracker-subjects-empty');

    // Create subject
    await user.click(screen.getByTestId('tracker-add-subject'));
    await user.type(screen.getByTestId('subject-name-input'), 'Физика');
    await user.type(screen.getByTestId('subject-code-input'), 'ФИЗ');
    await user.click(screen.getByTestId('subject-save-btn'));

    // Create two tasks
    await user.click(screen.getByTestId('tracker-add-task'));
    await user.type(screen.getByTestId('task-title-input'), 'Законы сохранения импульса');
    await user.click(screen.getByTestId('task-save-btn'));

    await user.click(screen.getByTestId('tracker-add-task'));
    await user.type(screen.getByTestId('task-title-input'), 'Конспект по оптике');
    await user.click(screen.getByTestId('task-save-btn'));

    expect(screen.getByTestId('tracker-list-view')).toBeInTheDocument();

    // Switch to Kanban
    await user.click(screen.getByTestId('tracker-mode-kanban'));
    expect(screen.getByTestId('tracker-kanban-view')).toBeInTheDocument();

    const todoCol = screen.getByTestId('tracker-kanban-col-todo');
    const inProgressCol = screen.getByTestId('tracker-kanban-col-in_progress');

    const firstCard = within(todoCol)
      .getByText('Законы сохранения импульса')
      .closest('[data-testid^="kanban-card-"]') as HTMLElement;
    expect(firstCard).not.toBeNull();
    const firstCardTestId = firstCard.getAttribute('data-testid')!;

    // Move card from todo -> in_progress
    await user.click(within(firstCard).getByLabelText('Переместить в В работе'));

    await waitFor(() => {
      expect(within(inProgressCol).getByTestId(firstCardTestId)).toBeInTheDocument();
    });

    // Switch back to list view and verify search filter
    await user.click(screen.getByTestId('tracker-mode-list'));
    expect(screen.getByTestId('tracker-list-view')).toBeInTheDocument();

    await user.type(screen.getByTestId('tracker-search'), 'импульса');
    expect(screen.getByText('Законы сохранения импульса')).toBeInTheDocument();
    expect(screen.queryByText('Конспект по оптике')).not.toBeInTheDocument();
  });
});
