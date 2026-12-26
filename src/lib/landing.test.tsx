import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { GuestRoute } from '../Auth/RouteGuards';
import { SIGNED_IN_HOME } from './landing';

describe('where a signed-in person lands', () => {
  it('is General Reading, not the You board (opening You starts a paid reading)', () => {
    expect(SIGNED_IN_HOME).toBe('/dashboard/chat');
    render(
      <MemoryRouter initialEntries={['/signin']}>
        <Routes>
          <Route element={<GuestRoute sessionReady isAuthenticated />}>
            <Route path="/signin" element={<p>sign in</p>} />
          </Route>
          <Route path="/dashboard/chat" element={<p>general reading</p>} />
          <Route path="/dashboard/you" element={<p>you board</p>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('general reading')).toBeInTheDocument();
  });
});
