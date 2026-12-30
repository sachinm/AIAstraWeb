import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import ClarifyCard from './ClarifyCard';
import {
  browserTimeZone,
  clarifyPlaceholder,
  isNearBottom,
  loadSidebarPrefs,
  LOCATION_CRITERION,
  saveSidebarPrefs,
  shouldSendOnKey,
  SUBJECT_CHIPS,
  toClarifyView,
  type ClarifyBannerState,
} from './readingUi';

describe('Enter to send', () => {
  it('Enter sends; Shift+Enter and IME composition do not', () => {
    expect(shouldSendOnKey({ key: 'Enter' })).toBe(true);
    expect(shouldSendOnKey({ key: 'Enter', shiftKey: true })).toBe(false);
    expect(shouldSendOnKey({ key: 'Enter', nativeEvent: { isComposing: true } })).toBe(false);
    expect(shouldSendOnKey({ key: 'a' })).toBe(false);
  });
});

describe('scroll follow', () => {
  it('follows only within 120 px of the bottom', () => {
    expect(isNearBottom({ scrollTop: 880, scrollHeight: 1500, clientHeight: 500 })).toBe(true);
    expect(isNearBottom({ scrollTop: 600, scrollHeight: 1500, clientHeight: 500 })).toBe(false);
  });
});

describe('subject chips', () => {
  it('offer no remedies or mantras', () => {
    for (const c of SUBJECT_CHIPS) expect(c.question).not.toMatch(/remed|mantra|gemstone|health/i);
  });
});

describe('sidebar memory', () => {
  beforeEach(() => localStorage.clear());
  it('remembers open/closed per device and survives bad storage', () => {
    expect(loadSidebarPrefs({ leftOpen: false, rightOpen: false })).toEqual({ leftOpen: false, rightOpen: false });
    saveSidebarPrefs({ leftOpen: true, rightOpen: false });
    expect(loadSidebarPrefs({ leftOpen: false, rightOpen: true })).toEqual({ leftOpen: true, rightOpen: false });
    localStorage.setItem('aiastra.chat.sidebars', '{not json');
    expect(loadSidebarPrefs({ leftOpen: false, rightOpen: true })).toEqual({ leftOpen: false, rightOpen: true });
  });
});

describe('clarify events', () => {
  it('maps clarify, propose and declined events to card views', () => {
    expect(toClarifyView({ type: 'clarify', runId: 'r', question: 'Which period?', chips: [{ label: 'Next 6 months', value: '6m' }] })).toMatchObject({ type: 'clarify', runId: 'r', allowFreeText: true });
    expect(toClarifyView({ type: 'propose', runId: 'r', exactQuery: 'I will read: …' })).toMatchObject({ type: 'propose' });
    expect(toClarifyView({ type: 'declined', reply: 'AdAstra AI cannot help with that.' })).toMatchObject({ type: 'declined' });
    expect(toClarifyView({ type: 'stage' })).toBeNull();
  });
});

describe('ClarifyCard', () => {
  const view = { type: 'clarify' as const, runId: 'r1', question: 'Which period should I look at?', chips: [{ label: 'Next 6 months', value: '6m' }, { label: 'Next 12 months', value: '1y' }], allowFreeText: true, guidance: 'Ask about one area of life over a period.' };
  it('shows the question, guidance and chips; a chip sends its value', () => {
    const onChip = vi.fn();
    render(<ClarifyCard view={view} onChip={onChip} onText={vi.fn()} onConfirm={vi.fn()} onChange={vi.fn()} />);
    expect(screen.getByText('Which period should I look at?')).toBeInTheDocument();
    expect(screen.getByText(/one area of life/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Next 12 months'));
    expect(onChip).toHaveBeenCalledWith('1y', 'Next 12 months');
  });
  it('typed answers are sent and the box clears', () => {
    const onText = vi.fn();
    render(<ClarifyCard view={view} onChip={vi.fn()} onText={onText} onConfirm={vi.fn()} onChange={vi.fn()} />);
    const input = screen.getByLabelText('Type your answer') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'until March' } });
    fireEvent.click(screen.getByText('Send'));
    expect(onText).toHaveBeenCalledWith('until March');
    expect(input.value).toBe('');
  });
  it('the proposal shows the exact query with confirm and change', () => {
    const onConfirm = vi.fn();
    const onChange = vi.fn();
    render(<ClarifyCard view={{ type: 'propose', runId: 'r1', exactQuery: 'I will read: "When will I get married" over the next 6 months', assumed: 'I assumed the next 6 months.' }} onChip={vi.fn()} onText={vi.fn()} onConfirm={onConfirm} onChange={onChange} />);
    expect(screen.getByText(/I will read:/)).toBeInTheDocument();
    expect(screen.getByText('I assumed the next 6 months.')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Yes, read it'));
    fireEvent.click(screen.getByText('Change'));
    expect(onConfirm).toHaveBeenCalled();
    expect(onChange).toHaveBeenCalled();
  });
  it('a declined reply is plain text with nothing to tap', () => {
    render(<ClarifyCard view={{ type: 'declined', reply: 'AdAstra AI does not answer questions about children under 18.' }} onChip={vi.fn()} onText={vi.fn()} onConfirm={vi.fn()} onChange={vi.fn()} />);
    expect(screen.getByText(/children under 18/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });
  it('buttons are disabled while busy', () => {
    render(<ClarifyCard view={view} busy onChip={vi.fn()} onText={vi.fn()} onConfirm={vi.fn()} onChange={vi.fn()} />);
    expect(screen.getByText('Next 6 months')).toBeDisabled();
  });
  it('the sibling question renders its chips and sends the chip value', () => {
    const onChip = vi.fn();
    const sib = toClarifyView({ type: 'clarify', runId: 'r2', criterion: 'sibling', question: 'Which brother do you mean?', chips: [{ label: 'Elder brother', value: 'elder_brother' }, { label: 'Younger brother', value: 'younger_brother' }, { label: 'All my brothers', value: 'all' }], allowFreeText: true });
    if (!sib) throw new Error('no view');
    render(<ClarifyCard view={sib} onChip={onChip} onText={vi.fn()} onConfirm={vi.fn()} onChange={vi.fn()} />);
    expect(screen.getByText('Which brother do you mean?')).toBeInTheDocument();
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(expect.arrayContaining(['Elder brother', 'Younger brother', 'All my brothers']));
    fireEvent.click(screen.getByText('Younger brother'));
    expect(onChip).toHaveBeenCalledWith('younger_brother', 'Younger brother');
  });
  it('the location question takes a typed place (city placeholder) and offers "Same as birth place"', () => {
    const onText = vi.fn();
    const onChip = vi.fn();
    const loc = toClarifyView({ type: 'clarify', runId: 'r3', criterion: 'location', question: 'Where are you living now?', chips: [{ label: 'Same as birth place', value: 'same_as_birth' }], allowFreeText: true });
    if (!loc) throw new Error('no view');
    render(<ClarifyCard view={loc} onChip={onChip} onText={onText} onConfirm={vi.fn()} onChange={vi.fn()} />);
    const input = screen.getByLabelText('Where you live now') as HTMLInputElement;
    expect(input.placeholder).toBe('Type your city, e.g. Pune, India');
    fireEvent.change(input, { target: { value: 'Toronto, Canada' } });
    fireEvent.click(screen.getByText('Send'));
    expect(onText).toHaveBeenCalledWith('Toronto, Canada');
    fireEvent.click(screen.getByText('Same as birth place'));
    expect(onChip).toHaveBeenCalledWith('same_as_birth', 'Same as birth place');
  });
  it('shows Skip & ask as is when onSkip is provided, except on child_age safety gate', () => {
    const onSkip = vi.fn();
    const { rerender } = render(
      <ClarifyCard view={view} onChip={vi.fn()} onText={vi.fn()} onConfirm={vi.fn()} onChange={vi.fn()} onSkip={onSkip} />
    );
    fireEvent.click(screen.getByRole('button', { name: /Skip & ask as is/i }));
    expect(onSkip).toHaveBeenCalledTimes(1);

    rerender(
      <ClarifyCard
        view={{ ...view, criterion: 'child_age', question: 'Is your child 18 or older?' }}
        onChip={vi.fn()}
        onText={vi.fn()}
        onConfirm={vi.fn()}
        onChange={vi.fn()}
        onSkip={onSkip}
      />
    );
    expect(screen.queryByRole('button', { name: /Skip & ask as is/i })).not.toBeInTheDocument();
  });
});

describe('location helpers', () => {
  it('clarify events keep the criterion; the placeholder follows it', () => {
    expect(toClarifyView({ type: 'clarify', runId: 'r', criterion: 'location', question: 'Where are you living now?', chips: [] })).toMatchObject({ criterion: LOCATION_CRITERION });
    expect(clarifyPlaceholder('location')).toMatch(/city/);
    expect(clarifyPlaceholder('horizon')).toBe('Or type your answer');
    expect(clarifyPlaceholder()).toBe('Or type your answer');
  });
  it('browserTimeZone returns the Intl timezone, or undefined when Intl fails', () => {
    expect(browserTimeZone()).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone || undefined);
    const spy = vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(() => {
      throw new Error('no Intl');
    });
    expect(browserTimeZone()).toBeUndefined();
    spy.mockRestore();
  });
});

describe('ClarifyBannerState v2 contract', () => {
  it('supports therapist reflection, decomposed questions, and purpose questions alongside legacy chips', () => {
    const state: ClarifyBannerState = {
      kind: 'suggest',
      runId: 'rev-1',
      originalQuestion: 'Will I switch jobs and buy a house?',
      suggestion: 'Optional details below.',
      reflection: 'You are weighing two major moves together.',
      confirmPrompt: 'Confirm to answer both now, or tap a detail.',
      questionType: 'compound',
      questionSubtype: 'career_property',
      flowRoute: 'compound_reading',
      decomposedQuestions: [
        { id: 'dq1', text: 'Will I switch jobs?', bucket: 'career_job', timeDirection: 'future' },
        { id: 'dq2', text: 'Will I buy a house?', bucket: 'property_vehicles', timeDirection: 'future' },
      ],
      questions: [
        {
          id: 'q1',
          slot: 'horizon',
          question: 'Which timeframe matters most?',
          purpose: 'Focuses dasha windows.',
          chips: [{ label: 'Next 12 months', append: 'next 12 months', slot: 'horizon', value: '12m' }],
        },
      ],
      chips: [],
    };
    expect(state.decomposedQuestions).toHaveLength(2);
    expect(state.questions?.[0]?.purpose).toBe('Focuses dasha windows.');
  });
});
