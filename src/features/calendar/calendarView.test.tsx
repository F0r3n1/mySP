import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { WorkspaceProvider, useWorkspace } from '../../context/WorkspaceContext';
import type { StudyWorkspaceState } from '../../types/domain';
import { CalendarView } from './CalendarView';
import { formatDateKey } from './calendarUtils';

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

function renderCalendar(extra?: React.ReactNode) {
  return render(
    <WorkspaceProvider>
      {extra}
      <CalendarView />
    </WorkspaceProvider>
  );
}

const TaskDeadlineSeeder: React.FC = () => {
  const { addSubject, addTask } = useWorkspace();
  return (
    <button
      type="button"
      data-testid="seed-task-btn"
      onClick={() => {
        const subj = addSubject({
          name: 'Математика',
          shortCode: 'МАТ',
          color: '#946646',
          goalHoursPerWeek: 5,
        });
        addTask({
          title: 'Сдать домашнюю работу',
          subjectId: subj.id,
          status: 'todo',
          priority: 'high',
          dueDate: formatDateKey(new Date()),
          dueTime: '18:30',
          subtasks: [],
        });
      }}
    >
      Seed Task
    </button>
  );
};

describe('CalendarView', () => {
  beforeEach(() => {
    localStorage.clear();
    seedEmptyWorkspace();
  });

  it('shows empty state initially, creates an event, and switches Month, Week, and Day views', async () => {
    const user = userEvent.setup();
    renderCalendar();

    expect(screen.getByTestId('calendar-view')).toBeInTheDocument();
    expect(await screen.findByTestId('calendar-empty-state')).toBeInTheDocument();

    // Create first event from Empty State CTA
    await user.click(screen.getByTestId('calendar-empty-add-event'));
    expect(screen.getByTestId('calendar-event-modal')).toBeInTheDocument();

    await user.type(screen.getByTestId('event-title-input'), 'Лекция по анализу');
    await user.click(screen.getByTestId('event-kind-class'));
    await user.click(screen.getByTestId('calendar-save-event'));

    await waitFor(() => {
      expect(screen.queryByTestId('calendar-event-modal')).not.toBeInTheDocument();
      expect(screen.queryByTestId('calendar-empty-state')).not.toBeInTheDocument();
    });

    expect(screen.getByText('Лекция по анализу')).toBeInTheDocument();

    // Switch to Week view
    await user.click(screen.getByTestId('calendar-mode-week'));
    const todayKey = formatDateKey(new Date());
    expect(screen.getByTestId(`calendar-week-day-${todayKey}`)).toBeInTheDocument();
    expect(screen.getByText('Лекция по анализу')).toBeInTheDocument();

    // Switch to Day view
    await user.click(screen.getByTestId('calendar-mode-day'));
    expect(screen.getByText(/Лента дня и дедлайны/)).toBeInTheDocument();
    expect(screen.getAllByText('Лекция по анализу').length).toBeGreaterThanOrEqual(1);

    // Navigate next day and jump back to Today
    const initialHeading = screen.getByTestId('calendar-heading').textContent;
    await user.click(screen.getByTestId('calendar-next'));
    expect(screen.getByTestId('calendar-heading').textContent).not.toBe(initialHeading);

    await user.click(screen.getByTestId('calendar-today'));
    expect(screen.getByTestId('calendar-heading').textContent).toBe(initialHeading);
  });

  it('creates, edits, and deletes a calendar event via modal and displays task deadlines', async () => {
    const user = userEvent.setup();
    renderCalendar(<TaskDeadlineSeeder />);

    await screen.findByTestId('calendar-empty-state');

    // Add a task with dueDate via workspace context and verify it appears in calendar
    await user.click(screen.getByTestId('seed-task-btn'));
    await waitFor(() => {
      expect(screen.getByText(/Сдать домашнюю работу/)).toBeInTheDocument();
    });

    // Create event using top + Событие button
    await user.click(screen.getByTestId('calendar-add-event'));
    expect(screen.getByTestId('calendar-event-modal')).toBeInTheDocument();

    await user.type(screen.getByTestId('event-title-input'), 'Семинар по алгоритмам');
    await user.click(screen.getByTestId('event-kind-study'));
    await user.click(screen.getByTestId('calendar-save-event'));

    await waitFor(() => {
      expect(screen.queryByTestId('calendar-event-modal')).not.toBeInTheDocument();
    });

    const createdItem = screen.getByText('Семинар по алгоритмам').closest('button')!;
    expect(createdItem).toBeInTheDocument();

    // Edit event title
    await user.click(createdItem);
    const titleInput = screen.getByTestId('event-title-input');
    await user.clear(titleInput);
    await user.type(titleInput, 'Практикум по алгоритмам');
    await user.click(screen.getByTestId('calendar-save-event'));

    await waitFor(() => {
      expect(screen.getByText('Практикум по алгоритмам')).toBeInTheDocument();
    });

    // Delete event
    await user.click(screen.getByText('Практикум по алгоритмам').closest('button')!);
    await user.click(screen.getByTestId('calendar-delete-event'));

    await waitFor(() => {
      expect(screen.queryByText('Практикум по алгоритмам')).not.toBeInTheDocument();
    });
  });
});
