import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import ClarifyBanner from './ClarifyBanner';
import type { ClarifyBannerChip } from '../UserData';
import type { ClarifyBannerState } from './readingUi';

const chips: ClarifyBannerChip[] = [
  { label: 'Past 2 years', append: 'looking back over the past 2 years', slot: 'horizon', value: 'past_2y' },
  { label: 'Next 6 months', append: 'over the next 6 months', slot: 'horizon', value: '6m' },
  { label: 'Career', append: 'focusing on career', slot: 'bucket', value: 'career_job' },
];

const suggestBanner: ClarifyBannerState = {
  kind: 'suggest',
  runId: 'run-1',
  originalQuestion: 'What does my future look like?',
  suggestion: 'Adding a focus and timeframe (past or upcoming) will sharpen this reading.',
  chips,
};

describe('ClarifyBanner', () => {
  it('renders suggestion, toggleable chips with aria-pressed, and enables Ask with details once selected or edited', () => {
    const onToggleChip = vi.fn();
    const onApply = vi.fn();
    const onIgnore = vi.fn();

    const { rerender } = render(
      <ClarifyBanner
        banner={suggestBanner}
        selectedChips={[]}
        hasEditedDraft={false}
        onToggleChip={onToggleChip}
        onApply={onApply}
        onIgnore={onIgnore}
        onSafetyAnswer={vi.fn()}
      />
    );

    expect(screen.getByText(/Quick tip before we read/i)).toBeInTheDocument();
    expect(screen.getByText(suggestBanner.suggestion)).toBeInTheDocument();
    const pastChip = screen.getByRole('button', { name: 'Past 2 years' });
    expect(pastChip).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: /Answer with details/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Ignore & ask now/i })).toBeEnabled();

    fireEvent.click(pastChip);
    expect(onToggleChip).toHaveBeenCalledWith(chips[0]);

    rerender(
      <ClarifyBanner
        banner={suggestBanner}
        selectedChips={[chips[0]!]}
        hasEditedDraft={false}
        onToggleChip={onToggleChip}
        onApply={onApply}
        onIgnore={onIgnore}
        onSafetyAnswer={vi.fn()}
      />
    );

    expect(screen.getByRole('button', { name: 'Past 2 years' })).toHaveAttribute('aria-pressed', 'true');
    const applyBtn = screen.getByRole('button', { name: /Answer with details/i });
    expect(applyBtn).toBeEnabled();
    fireEvent.click(applyBtn);
    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it('calls onIgnore from Ignore & ask now, close icon, and Escape key', () => {
    const onIgnore = vi.fn();
    render(
      <ClarifyBanner
        banner={suggestBanner}
        selectedChips={[]}
        hasEditedDraft={false}
        onToggleChip={vi.fn()}
        onApply={vi.fn()}
        onIgnore={onIgnore}
        onSafetyAnswer={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Ignore & ask now/i }));
    fireEvent.click(screen.getByRole('button', { name: /Ignore suggestion and ask now/i }));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onIgnore).toHaveBeenCalledTimes(3);
  });

  it('renders non-dismissible child_age safety_gate without Ignore, close button, or Escape dismiss', () => {
    const onIgnore = vi.fn();
    const onSafetyAnswer = vi.fn();
    const gate: ClarifyBannerState = {
      kind: 'safety_gate',
      runId: 'run-gate',
      originalQuestion: 'Will my daughter get married soon?',
      criterion: 'child_age',
      question: 'Is your daughter 18 or older?',
      chips: [
        { label: '18 or older', value: 'adult' },
        { label: 'Under 18', value: 'minor' },
      ],
    };

    render(
      <ClarifyBanner
        banner={gate}
        selectedChips={[]}
        hasEditedDraft={false}
        onToggleChip={vi.fn()}
        onApply={vi.fn()}
        onIgnore={onIgnore}
        onSafetyAnswer={onSafetyAnswer}
      />
    );

    expect(screen.getByText('Is your daughter 18 or older?')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ignore/i })).not.toBeInTheDocument();
    expect(document.querySelector('[data-test-id="clarify-session-opt-out"]')).toBeNull();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onIgnore).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '18 or older' }));
    expect(onSafetyAnswer).toHaveBeenCalledWith('adult');
  });

  it('renders therapist reflection, decomposed 3-question list, all purpose questions together, Skip all, and session opt-out', () => {
    const onToggleChip = vi.fn();
    const onApply = vi.fn();
    const onIgnore = vi.fn();
    const onOptOutSession = vi.fn();

    const q1Chips: ClarifyBannerChip[] = [
      { label: 'Next 6 months', append: 'over the next 6 months', slot: 'horizon', value: '6m' },
      { label: 'Next 12 months', append: 'over the next 12 months', slot: 'horizon', value: '12m' },
    ];
    const q2Chips: ClarifyBannerChip[] = [
      { label: 'Job switch', append: 'switching jobs', slot: 'context', value: 'job_switch' },
      { label: 'Promotion', append: 'seeking a promotion', slot: 'context', value: 'promotion' },
    ];
    const q3Chips: ClarifyBannerChip[] = [
      { label: 'Relocating abroad', append: 'relocating abroad', slot: 'sub_bucket', value: 'relocation' },
    ];

    const v2Banner: ClarifyBannerState = {
      kind: 'suggest',
      runId: 'run-v2',
      originalQuestion: 'Will I switch jobs, buy a house, and move abroad soon?',
      suggestion: 'Fallback suggestion',
      reflection: 'It sounds like you are weighing three big life transitions at once.',
      confirmPrompt: 'Confirm to get all three answered now, or tap a quick detail below.',
      chips: [],
      decomposedQuestions: [
        { id: 'dq1', text: 'When is the strongest window for a job switch?', bucket: 'career_job' },
        { id: 'dq2', text: 'Do upcoming periods support buying a home?', bucket: 'property_vehicles' },
        { id: 'dq3', text: 'Is foreign relocation favored in the near term?', bucket: 'travel_relocation' },
      ],
      questions: [
        {
          id: 'q1',
          slot: 'horizon',
          question: 'Which timeframe are you planning around?',
          purpose: 'Narrows the dasha and transit windows we check first.',
          chips: q1Chips,
        },
        {
          id: 'q2',
          slot: 'context',
          question: 'What kind of career move are you considering?',
          purpose: 'Distinguishes 10th-house growth from 6th/8th-house transitions.',
          chips: q2Chips,
        },
        {
          id: 'q3',
          slot: 'sub_bucket',
          question: 'Are you actively exploring a move abroad?',
          purpose: 'Checks 9th/12th-house relocation indicators alongside career.',
          chips: q3Chips,
        },
      ],
    };

    const { rerender } = render(
      <ClarifyBanner
        banner={v2Banner}
        selectedChips={[]}
        hasEditedDraft={false}
        onToggleChip={onToggleChip}
        onApply={onApply}
        onIgnore={onIgnore}
        onSafetyAnswer={vi.fn()}
        onOptOutSession={onOptOutSession}
      />
    );

    // Therapist reflection + confirm prompt
    expect(screen.getByText(v2Banner.reflection!)).toBeInTheDocument();
    expect(screen.getByText(v2Banner.confirmPrompt!)).toBeInTheDocument();

    // Numbered decomposed list with 3 questions
    const decomposedList = document.querySelector('[data-test-id="clarify-decomposed-list"]')!;
    expect(decomposedList).not.toBeNull();
    expect(decomposedList.textContent).toContain("We spotted 3 separate questions in your prompt — we'll address all of them:");
    expect(decomposedList.textContent).toContain('1.');
    expect(decomposedList.textContent).toContain('When is the strongest window for a job switch?');
    expect(decomposedList.textContent).toContain('2.');
    expect(decomposedList.textContent).toContain('Do upcoming periods support buying a home?');
    expect(decomposedList.textContent).toContain('3.');
    expect(decomposedList.textContent).toContain('Is foreign relocation favored in the near term?');

    // All 3 purpose-explicit questions rendered simultaneously with Why: purpose lines
    const questionRows = document.querySelectorAll('[data-test-id="clarify-purpose-question"]');
    expect(questionRows).toHaveLength(3);
    const purposes = Array.from(document.querySelectorAll('[data-test-id="clarify-question-purpose"]')).map(
      (el) => el.textContent
    );
    expect(purposes).toEqual([
      'Why: Narrows the dasha and transit windows we check first.',
      'Why: Distinguishes 10th-house growth from 6th/8th-house transitions.',
      'Why: Checks 9th/12th-house relocation indicators alongside career.',
    ]);

    // Compound apply button is enabled even before picking a chip
    const confirmAllBtn = screen.getByRole('button', { name: /Confirm & answer all/i });
    expect(confirmAllBtn).toBeEnabled();
    fireEvent.click(confirmAllBtn);
    expect(onApply).toHaveBeenCalledTimes(1);

    // Single-click Skip all & answer now button
    const skipAllBtn = screen.getByRole('button', { name: /Skip all & answer now/i });
    fireEvent.click(skipAllBtn);
    expect(onIgnore).toHaveBeenCalledTimes(1);

    // Session opt-out link
    const optOutBtn = screen.getByRole('button', { name: /Don't ask clarifying questions in this chat/i });
    fireEvent.click(optOutBtn);
    expect(onOptOutSession).toHaveBeenCalledTimes(1);

    // Selecting a chip switches apply label to "Answer with details"
    fireEvent.click(screen.getByRole('button', { name: 'Next 6 months' }));
    expect(onToggleChip).toHaveBeenCalledWith(q1Chips[0]);

    rerender(
      <ClarifyBanner
        banner={v2Banner}
        selectedChips={[q1Chips[0]!]}
        hasEditedDraft={false}
        onToggleChip={onToggleChip}
        onApply={onApply}
        onIgnore={onIgnore}
        onSafetyAnswer={vi.fn()}
        onOptOutSession={onOptOutSession}
      />
    );
    expect(screen.getByRole('button', { name: 'Next 6 months' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /Answer with details/i })).toBeEnabled();
  });
});
