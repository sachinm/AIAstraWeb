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
    expect(screen.getByRole('button', { name: /Ask with details/i })).toBeDisabled();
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
    const applyBtn = screen.getByRole('button', { name: /Ask with details/i });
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
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onIgnore).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '18 or older' }));
    expect(onSafetyAnswer).toHaveBeenCalledWith('adult');
  });
});
