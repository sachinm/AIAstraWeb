import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { generalReadingDue, SIGNED_IN_HOME } from './landing';
import { GeneralReadingProvider, useGeneralReading } from '../components/GeneralReading';

function Where() {
  const { pathname } = useLocation();
  return <p data-testid="where">{pathname}</p>;
}

function Trigger() {
  const open = useGeneralReading();
  return (
    <button type="button" onClick={open}>
      Open General Reading
    </button>
  );
}

describe('after sign-in', () => {
  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
  });

  it('defaults SIGNED_IN_HOME to /dashboard/chat (General Reading)', () => {
    expect(SIGNED_IN_HOME).toBe('/dashboard/chat');
    expect(generalReadingDue('/dashboard/you')).toBe(false);
    expect(generalReadingDue('/dashboard/chat')).toBe(false);
  });

  it('navigates to /dashboard/chat instead of opening a blocking modal', () => {
    render(
      <MemoryRouter initialEntries={['/dashboard/you']}>
        <GeneralReadingProvider user={{ name: 'A' }}>
          <Routes>
            <Route path="/dashboard/you" element={<Trigger />} />
            <Route path="/dashboard/chat" element={<p>general reading page</p>} />
          </Routes>
          <Where />
        </GeneralReadingProvider>
      </MemoryRouter>,
    );
    expect(screen.queryByRole('dialog', { name: 'General Reading' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open General Reading' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/dashboard/chat');
    expect(screen.getByText('general reading page')).toBeInTheDocument();
  });
});
