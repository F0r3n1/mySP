import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { WorkspaceProvider } from '../../context/WorkspaceContext';
import { TrackerView } from './TrackerView';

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
  });

  it('renders TrackerView with seed subjects and tasks', async () => {
    renderTracker();

    expect(screen.getByTestId('tracker-view')).toBeInTheDocument();
    expect(screen.getByTestId('tracker-add-task')).toBeInTheDocument();
    expect(screen.getByTestId('tracker-add-subject')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByTestId('subject-card-subj-math')).toBeInTheDocument();
      expect(screen.getByTestId('task-card-task-1')).toBeInTheDocument();
    });
  });

  it('creates a new subject and makes it available across the tracker', async () => {
    const user = userEvent.setup();
    renderTracker();

    await user.click(screen.getByTestId('tracker-add-subject'));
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

  it('creates a new task with subtasks and toggles task and subtask status', async () => {
    const user = userEvent.setup();
    renderTracker();

    await user.click(screen.getByTestId('tracker-add-task'));
    expect(screen.getByTestId('task-modal')).toBeInTheDocument();

    await user.type(screen.getByTestId('task-title-input'), 'Решить вариант ЕГЭ №7');
    await user.selectOptions(screen.getByTestId('task-subject-select'), 'subj-math');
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

  it('switches between List and Kanban views and moves tasks across columns', async () => {
    const user = userEvent.setup();
    renderTracker();

    expect(screen.getByTestId('tracker-list-view')).toBeInTheDocument();

    await user.click(screen.getByTestId('tracker-mode-kanban'));
    expect(screen.getByTestId('tracker-kanban-view')).toBeInTheDocument();

    const todoCol = screen.getByTestId('tracker-kanban-col-todo');
    const inProgressCol = screen.getByTestId('tracker-kanban-col-in_progress');
    const doneCol = screen.getByTestId('tracker-kanban-col-done');

    expect(within(todoCol).getByTestId('kanban-card-task-3')).toBeInTheDocument();
    expect(within(inProgressCol).getByTestId('kanban-card-task-1')).toBeInTheDocument();
    expect(within(doneCol).getByTestId('kanban-card-task-5')).toBeInTheDocument();

    // Move task-3 from todo -> in_progress using the column move button
    const moveRightBtn = within(within(todoCol).getByTestId('kanban-card-task-3')).getByLabelText(
      'Переместить в В работе'
    );
    await user.click(moveRightBtn);

    await waitFor(() => {
      expect(within(inProgressCol).getByTestId('kanban-card-task-3')).toBeInTheDocument();
    });

    // Switch back to list view and verify search filter
    await user.click(screen.getByTestId('tracker-mode-list'));
    expect(screen.getByTestId('tracker-list-view')).toBeInTheDocument();

    await user.type(screen.getByTestId('tracker-search'), 'импульса');
    expect(screen.getByTestId('task-card-task-3')).toBeInTheDocument();
    expect(screen.queryByTestId('task-card-task-1')).not.toBeInTheDocument();
  });
});
