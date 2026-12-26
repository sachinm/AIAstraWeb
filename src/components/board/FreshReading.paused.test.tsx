import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FreshControl } from './FreshReading';
import type { SelfV2Refresh } from '../../lib/boardTypes';

/** VITE_REFRESH_PAUSED=1: a due board shows a disabled button; a free first reading stays usable. */
const due = { madeAt: '2026-12-16', validUntil: '2026-12-18', due: true, building: false, failed: false } as SelfV2Refresh;

describe('fresh reading control while refresh is paused', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('draws the due state disabled', () => {
    vi.stubEnv('VITE_REFRESH_PAUSED', '1');
    const onAsk = vi.fn();
    render(<FreshControl refresh={due} plan={null} building={false} noQuestions={false} failed={false} onAsk={onAsk} />);
    const b = screen.getByTestId('fresh-button') as HTMLButtonElement;
    expect(b.disabled).toBe(true);
    expect(b.textContent).toBe('Refresh paused');
  });

  it('is usable again when switched back', () => {
    vi.stubEnv('VITE_REFRESH_PAUSED', '0');
    render(<FreshControl refresh={due} plan={null} building={false} noQuestions={false} failed={false} onAsk={() => {}} />);
    expect((screen.getByTestId('fresh-button') as HTMLButtonElement).disabled).toBe(false);
  });
});
