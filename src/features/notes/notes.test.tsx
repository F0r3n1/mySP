import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { WorkspaceProvider, useWorkspace } from '../../context/WorkspaceContext';
import { NotesView } from './NotesView';

const BoardBridgeProbe: React.FC = () => {
  const { activeTab, state } = useWorkspace();
  const activeBoard = state.boards.find((b) => b.id === state.activeBoardId);
  return (
    <div>
      <span data-testid="probe-active-tab">{activeTab}</span>
      <span data-testid="probe-board-elements">{activeBoard?.elements.length ?? 0}</span>
    </div>
  );
};

async function renderWithWorkspace(ui: React.ReactElement) {
  const view = render(<WorkspaceProvider>{ui}</WorkspaceProvider>);
  await act(async () => {
    await Promise.resolve();
  });
  return view;
}

describe('NotesView', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders notes list, filters by search, and switches to preview mode', async () => {
    await renderWithWorkspace(<NotesView />);

    expect(screen.getByTestId('notes-view')).toBeInTheDocument();

    // Filter by search
    const searchInput = screen.getByTestId('notes-search');
    fireEvent.change(searchInput, { target: { value: 'Стереометрия' } });
    expect(screen.getByText('Стереометрия: тела вращения и многогранники')).toBeInTheDocument();
    expect(screen.queryByText('Сложность алгоритмов — шпаргалка')).not.toBeInTheDocument();

    fireEvent.change(searchInput, { target: { value: '' } });

    // Switch to preview mode
    fireEvent.click(screen.getByTestId('notes-mode-preview'));
    expect(screen.getByText('Оценка асимптотики (Big-O)')).toBeInTheDocument();
  });

  it('creates a Cornell template note with Cue Column and Summary fields', async () => {
    await renderWithWorkspace(<NotesView />);

    fireEvent.click(screen.getByTestId('notes-new-btn'));
    fireEvent.click(screen.getByTestId('notes-template-cornell'));

    expect(screen.getByTestId('notes-cornell-cue')).toBeInTheDocument();
    expect(screen.getByTestId('notes-content-editor')).toBeInTheDocument();
    expect(screen.getByTestId('notes-cornell-summary')).toBeInTheDocument();
  });

  it('sends active note to the study board via sendNoteToBoard', async () => {
    await renderWithWorkspace(
      <>
        <NotesView />
        <BoardBridgeProbe />
      </>
    );

    const beforeCount = Number(screen.getByTestId('probe-board-elements').textContent);
    fireEvent.click(screen.getByTestId('notes-send-to-board'));

    expect(screen.getByTestId('probe-active-tab')).toHaveTextContent('board');
    expect(Number(screen.getByTestId('probe-board-elements').textContent)).toBe(beforeCount + 1);
  });
});
