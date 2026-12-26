import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { generalReadingDue, resetGeneralReading, SIGNED_IN_HOME } from './landing';
import { GeneralReadingProvider } from '../components/GeneralReading';

vi.mock('../pages/chat-interface/ChatSection', () => ({ default: () => <p>the chat</p> }));

const mount = () =>
  render(
    <MemoryRouter>
      <GeneralReadingProvider user={{ name: 'A' }}>
        <p>your dashboards</p>
      </GeneralReadingProvider>
    </MemoryRouter>,
  );

describe('after sign-in', () => {
  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
    window.history.replaceState({}, '', '/');
  });

  it('lands on the You board with General Reading popped up, and the X leaves the dashboards', () => {
    window.history.replaceState({}, '', SIGNED_IN_HOME);
    mount();
    expect(screen.getByRole('dialog', { name: 'General Reading' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('your dashboards')).toBeInTheDocument();
  });

  it('opens once per tab, and again after a new sign-in', () => {
    window.history.replaceState({}, '', SIGNED_IN_HOME);
    mount();
    cleanup();
    mount();
    expect(screen.queryByRole('dialog')).toBeNull();
    resetGeneralReading();
    expect(generalReadingDue(SIGNED_IN_HOME)).toBe(true);
  });

  it('does not pop up over the chat page or outside the dashboards', () => {
    expect(generalReadingDue('/dashboard/chat')).toBe(false);
    expect(generalReadingDue('/profile')).toBe(false);
  });
});
