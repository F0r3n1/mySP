import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { WorkspaceProvider } from '../../context/WorkspaceContext';
import { CalendarView } from './CalendarView';
import { formatDateKey } from './calendarUtils';

function renderCalendar() {
  return render(
    <WorkspaceProvider>
      <CalendarView />
    </WorkspaceProvider>
  );
}

describe('CalendarView', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders Month, Week, and Day views and displays seed events and task deadlines', async () => {
    const user = userEvent.setup();
    renderCalendar();

    expect(screen.getByTestId('calendar-view')).toBeInTheDocument();
    expect(screen.getByTestId('calendar-event-evt-1')).toBeInTheDocument();
    expect(screen.getByTestId('calendar-task-task-1')).toBeInTheDocument();

    // Switch to Week view
    await user.click(screen.getByTestId('calendar-mode-week'));
    const todayKey = formatDateKey(new Date());
    expect(screen.getByTestId(`calendar-week-day-${todayKey}`)).toBeInTheDocument();

    // Switch to Day view
    await user.click(screen.getByTestId('calendar-mode-day'));
    expect(screen.getByText(/Лента дня и дедлайны/)).toBeInTheDocument();

    // Navigate next day and jump back to Today
    const initialHeading = screen.getByTestId('calendar-heading').textContent;
    await user.click(screen.getByTestId('calendar-next'));
    expect(screen.getByTestId('calendar-heading').textContent).not.toBe(initialHeading);

    await user.click(screen.getByTestId('calendar-today'));
    expect(screen.getByTestId('calendar-heading').textContent).toBe(initialHeading);
  });

  it('creates, edits, and deletes a calendar event via modal', async () => {
    const user = userEvent.setup();
    renderCalendar();

    await user.click(screen.getByTestId('calendar-add-event'));
    expect(screen.getByTestId('calendar-event-modal')).toBeInTheDocument();

    await user.type(screen.getByTestId('event-title-input'), 'Семинар по алгоритмам');
    await user.click(screen.getByTestId('event-kind-class'));
    await user.selectOptions(screen.getByTestId('event-subject-select'), 'subj-cs');
    await user.click(screen.getByTestId('calendar-save-event'));

    await waitFor(() => {
      expect(screen.queryByTestId('calendar-event-modal')).not.toBeInTheDocument();
    });

    const createdItem = screen.getByText('Семинар по алгоритмам').closest('button')!;
    expect(createdItem).toBeInTheDocument();

    // Open edit modal and delete it
    await user.click(createdItem);
    expect(screen.getByTestId('calendar-event-modal')).toBeInTheDocument();
    await user.click(screen.getByTestId('calendar-delete-event'));

    await waitFor(() => {
      expect(screen.queryByText('Семинар по алгоритмам')).not.toBeInTheDocument();
    });
  });
});
