/**
 * Tests for ChatSection: syncing modal is dismissed when auth.kundli_added is true
 * and kundlis.queue_status is 'completed' (per meDetails / fetchUserDetails).
 * Speech-to-text: mic button visible/disabled, stop only when listening, textarea/Send always present.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ChatSection from './ChatSection';
import * as UserData from '../UserData';
import * as chatAPI from './chatAPI';
import { useSpeechRecognition } from './useSpeechRecognition';

vi.mock('../UserData', () => ({
  fetchUserDetails: vi.fn(),
  sendChatMessage: vi.fn(),
  sendChatMessageStream: vi.fn(),
  isChatStreamEnabled: vi.fn(() => false),
  isClarifyEnabled: vi.fn(() => false),
  reviewClarifyQuestion: vi.fn(),
  answerClarify: vi.fn(),
  confirmClarifyStream: vi.fn(),
  createChat: vi.fn(),
}));

vi.mock('./chatAPI', () => ({
  fetchAllChats: vi.fn(),
  fetchChatMessages: vi.fn(),
}));

const mockStartListening = vi.fn();
const mockStopListening = vi.fn();

vi.mock('./useSpeechRecognition', () => ({
  useSpeechRecognition: vi.fn(),
}));

function setSpeechRecognitionMock(overrides: Partial<ReturnType<typeof useSpeechRecognition>> = {}) {
  vi.mocked(useSpeechRecognition).mockReturnValue({
    isListening: false,
    isSupported: true,
    permissionDenied: false,
    startListening: mockStartListening,
    stopListening: mockStopListening,
    ...overrides,
  });
}

const mockUser = { name: 'Test User' };

describe('ChatSection syncing modal', () => {
  beforeEach(() => {
    vi.mocked(UserData.fetchUserDetails).mockReset();
    vi.mocked(UserData.createChat).mockResolvedValue({ id: 'chat-1' });
    vi.mocked(chatAPI.fetchAllChats).mockResolvedValue([]);
    vi.mocked(chatAPI.fetchChatMessages).mockResolvedValue([]);
    setSpeechRecognitionMock();
  });

  it('shows the loading veil when kundli_added is false', async () => {
    vi.mocked(UserData.fetchUserDetails).mockResolvedValue({
      success: true,
      kundli_added: false,
      queue_status: 'in_progress',
    });

    render(<ChatSection user={mockUser} activeChatId={null} />);

    await waitFor(() => {
      expect(screen.getByTestId('chat-wait')).toBeInTheDocument();
    });
    expect(document.querySelector('[data-test-id="chat-main-area"]')).toBeNull();
  });

  it('shows the loading veil when queue_status is not completed', async () => {
    vi.mocked(UserData.fetchUserDetails).mockResolvedValue({
      success: true,
      kundli_added: true,
      queue_status: 'pending',
    });

    render(<ChatSection user={mockUser} activeChatId={null} />);

    await waitFor(() => {
      expect(screen.getByTestId('chat-wait')).toBeInTheDocument();
    });
  });

  it('dismisses syncing modal and shows chat when kundli_added=true and queue_status=completed', async () => {
    vi.mocked(UserData.fetchUserDetails).mockResolvedValue({
      success: true,
      kundli_added: true,
      queue_status: 'completed',
    });

    render(<ChatSection user={mockUser} activeChatId={null} />);

    await waitFor(
      () => {
        expect(document.querySelector('[data-test-id="chat-main-area"]')).not.toBeNull();
        expect(screen.queryByTestId('chat-wait')).not.toBeInTheDocument();
      },
      { timeout: 2000 }
    );
  });

  it('keeps the veil when success is false', async () => {
    vi.mocked(UserData.fetchUserDetails).mockResolvedValue({
      success: false,
      message: 'Not authenticated',
    });

    render(<ChatSection user={mockUser} activeChatId={null} />);

    await waitFor(() => {
      expect(screen.getByTestId('chat-wait')).toBeInTheDocument();
    });
  });
});

describe('ChatSection speech-to-text and input area', () => {
  beforeEach(() => {
    vi.mocked(UserData.fetchUserDetails).mockResolvedValue({
      success: true,
      kundli_added: true,
      queue_status: 'completed',
    });
    vi.mocked(UserData.createChat).mockResolvedValue({ id: 'chat-1' });
    vi.mocked(chatAPI.fetchAllChats).mockResolvedValue([]);
    vi.mocked(chatAPI.fetchChatMessages).mockResolvedValue([]);
    setSpeechRecognitionMock();
  });

  it('shows textarea and Send button when chat is ready', async () => {
    render(<ChatSection user={mockUser} activeChatId={null} />);

    await waitFor(
      () => {
        expect(screen.getByPlaceholderText(/Ask about work, money/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /start voice input/i })).toBeInTheDocument();
      },
      { timeout: 2000 }
    );
    const sendButton = screen.getByRole('button', { name: /send/i });
    expect(sendButton).toBeInTheDocument();
  });

  it('microphone button is present and disabled when speech unsupported', async () => {
    setSpeechRecognitionMock({ isSupported: false });

    render(<ChatSection user={mockUser} activeChatId={null} />);

    await waitFor(
      () => {
        expect(screen.getByRole('button', { name: /microphone unavailable/i })).toBeInTheDocument();
      },
      { timeout: 2000 }
    );
    const micButton = screen.getByRole('button', { name: /microphone unavailable/i });
    expect(micButton).toBeDisabled();
  });

  it('stop button is not rendered when not listening', async () => {
    render(<ChatSection user={mockUser} activeChatId={null} />);

    await waitFor(
      () => {
        expect(screen.getByPlaceholderText(/Ask about work, money/i)).toBeInTheDocument();
      },
      { timeout: 2000 }
    );
    expect(screen.queryByRole('button', { name: /stop listening/i })).not.toBeInTheDocument();
  });

  it('shows Listening... and stop button when listening', async () => {
    setSpeechRecognitionMock({ isListening: true });

    render(<ChatSection user={mockUser} activeChatId={null} />);

    await waitFor(
      () => {
        expect(screen.getByText(/Listening.../i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /stop listening/i })).toBeInTheDocument();
      },
      { timeout: 2000 }
    );
  });

  it('clicking mic button calls startListening when supported', async () => {
    render(<ChatSection user={mockUser} activeChatId={null} />);

    await waitFor(
      () => {
        expect(screen.getByRole('button', { name: /start voice input/i })).toBeInTheDocument();
      },
      { timeout: 2000 }
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /start voice input/i }));
    expect(mockStartListening).toHaveBeenCalledTimes(1);
  });
});

describe('ChatSection existing conversations', () => {
  const createdIso = new Date('2025-01-15T12:00:00.000Z').toISOString();

  beforeEach(() => {
    vi.mocked(UserData.fetchUserDetails).mockResolvedValue({
      success: true,
      kundli_added: true,
      queue_status: 'completed',
    });
    vi.mocked(UserData.createChat).mockResolvedValue({ id: 'chat-new' });
    vi.mocked(chatAPI.fetchAllChats).mockResolvedValue([
      {
        id: 'existing-1',
        user_id: 'user-1',
        name: 'Prior thread',
        is_active: true,
        created_at: createdIso,
      },
    ]);
    vi.mocked(chatAPI.fetchChatMessages).mockResolvedValue([
      {
        id: 'msg-1',
        chat_id: 'existing-1',
        question: 'What about my chart?',
        ai_answer: 'Here is guidance.',
        created_at: createdIso,
      },
    ]);
    setSpeechRecognitionMock();
  });

  it('loads existing chats and messages without creating a new chat', async () => {
    vi.mocked(UserData.createChat).mockClear();

    render(<ChatSection user={mockUser} activeChatId={null} />);

    await waitFor(
      () => {
        expect(document.querySelector('[data-test-id="chat-main-area"]')).not.toBeNull();
        expect(screen.getByText('What about my chart?')).toBeInTheDocument();
        expect(screen.getByText('Here is guidance.')).toBeInTheDocument();
      },
      { timeout: 2000 }
    );

    expect(UserData.createChat).not.toHaveBeenCalled();
    expect(chatAPI.fetchChatMessages).toHaveBeenCalledWith('existing-1');
  });
});

describe('ChatSection non-blocking clarify banner & tips', () => {
  beforeEach(() => {
    vi.mocked(UserData.fetchUserDetails).mockResolvedValue({
      success: true,
      kundli_added: true,
      queue_status: 'completed',
    });
    vi.mocked(UserData.createChat).mockResolvedValue({ id: 'chat-banner' });
    vi.mocked(UserData.isChatStreamEnabled).mockReturnValue(true);
    vi.mocked(UserData.isClarifyEnabled).mockReturnValue(true);
    vi.mocked(UserData.reviewClarifyQuestion).mockReset();
    vi.mocked(UserData.sendChatMessageStream).mockReset().mockResolvedValue({ answer: 'Reading reply', chatId: 'chat-banner' });
    vi.mocked(UserData.answerClarify).mockReset();
    vi.mocked(chatAPI.fetchAllChats).mockResolvedValue([]);
    vi.mocked(chatAPI.fetchChatMessages).mockResolvedValue([]);
    setSpeechRecognitionMock();
  });

  it('fast-passes proceed responses straight to ask-stream without showing any banner', async () => {
    vi.mocked(UserData.reviewClarifyQuestion).mockResolvedValue({
      action: 'proceed',
      runId: 'rev-1',
      reason: 'clear_technical_query',
    });

    render(<ChatSection user={mockUser} activeChatId={null} />);
    const input = await waitFor(() => {
      const el = screen.getByPlaceholderText(/Ask about work, money/i);
      expect(el).toBeEnabled();
      return el;
    });

    const user = userEvent.setup();
    await user.type(input, 'What is my dasha right now?');
    await user.click(screen.getByRole('button', { name: /^send$/i }));

    await waitFor(() => expect(UserData.sendChatMessageStream).toHaveBeenCalledTimes(1));
    expect(document.querySelector('[data-test-id="clarify-banner"]')).toBeNull();
    expect(vi.mocked(UserData.sendChatMessageStream).mock.calls[0]![3]).toMatchObject({
      clarify: false,
      clarifyContext: { runId: 'rev-1', dismissed: false, originalQuestion: 'What is my dasha right now?' },
    });
  });

  it('shows dismissible ClarifyBanner above textarea and streams unchanged question on Ignore & ask now', async () => {
    vi.mocked(UserData.reviewClarifyQuestion).mockResolvedValue({
      action: 'suggest',
      runId: 'rev-2',
      suggestion: 'Adding a timeframe (past or upcoming) will sharpen this reading.',
      chips: [
        { label: 'Past 2 years', append: 'over the past 2 years', slot: 'horizon', value: 'past_2y' },
        { label: 'Next 6 months', append: 'over the next 6 months', slot: 'horizon', value: '6m' },
      ],
    });

    render(<ChatSection user={mockUser} activeChatId={null} />);
    const input = await waitFor(() => {
      const el = screen.getByPlaceholderText(/Ask about work, money/i);
      expect(el).toBeEnabled();
      return el;
    });

    const user = userEvent.setup();
    await user.type(input, 'What does my future look like?');
    await user.click(screen.getByRole('button', { name: /^send$/i }));

    expect(await screen.findByText(/Quick tip before we read/i)).toBeInTheDocument();
    expect(input).toHaveValue('What does my future look like?');
    expect(UserData.sendChatMessageStream).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /Ignore & ask now/i }));
    await waitFor(() => expect(UserData.sendChatMessageStream).toHaveBeenCalledTimes(1));
    expect(UserData.reviewClarifyQuestion).toHaveBeenCalledTimes(1);
    expect(vi.mocked(UserData.sendChatMessageStream).mock.calls[0]![3]).toMatchObject({
      clarify: false,
      clarifyContext: { runId: 'rev-2', dismissed: true, originalQuestion: 'What does my future look like?' },
    });
  });

  it('sends originalQuestion plus selectedChips and addedContextText on Ask with details', async () => {
    vi.mocked(UserData.reviewClarifyQuestion).mockResolvedValue({
      action: 'suggest',
      runId: 'rev-3',
      suggestion: 'Pick a timeframe or add a brief detail below.',
      chips: [{ label: 'Past 2 years', append: 'over the past 2 years', slot: 'horizon', value: 'past_2y' }],
    });

    render(<ChatSection user={mockUser} activeChatId={null} />);
    const input = await waitFor(() => {
      const el = screen.getByPlaceholderText(/Ask about work, money/i);
      expect(el).toBeEnabled();
      return el;
    });

    const user = userEvent.setup();
    await user.type(input, 'Why has work felt heavy?');
    await user.click(screen.getByRole('button', { name: /^send$/i }));

    await screen.findByText(/Quick tip before we read/i);
    await user.click(screen.getByRole('button', { name: 'Past 2 years' }));
    await user.type(input, ' especially after my 2024 reorg');
    await user.click(screen.getByRole('button', { name: /Ask with details/i }));

    await waitFor(() => expect(UserData.sendChatMessageStream).toHaveBeenCalledTimes(1));
    expect(vi.mocked(UserData.sendChatMessageStream).mock.calls[0]![0]).toBe('Why has work felt heavy?');
    expect(vi.mocked(UserData.sendChatMessageStream).mock.calls[0]![3]).toMatchObject({
      clarify: false,
      clarifyContext: {
        runId: 'rev-3',
        dismissed: false,
        originalQuestion: 'Why has work felt heavy?',
        addedContextText: 'especially after my 2024 reorg',
        selectedChips: [{ slot: 'horizon', label: 'Past 2 years', value: 'past_2y' }],
      },
    });
  });

  it('renders collapsible How to ask tips that populate the textarea on click', async () => {
    render(<ChatSection user={mockUser} activeChatId={null} />);
    const input = await waitFor(() => {
      const el = screen.getByPlaceholderText(/Ask about work, money/i);
      expect(el).toBeEnabled();
      return el;
    });
    const details = document.querySelector('[data-test-id="chat-how-to-ask"]') as HTMLDetailsElement;
    expect(details).not.toBeNull();
    expect(details.open).toBe(false);

    const user = userEvent.setup();
    await user.click(screen.getByText(/How to ask for sharper readings/i));
    await user.click(screen.getByRole('button', { name: /Why was 2022/i }));
    expect(input).toHaveValue('Why was 2022 so challenging for my career?');
  });
});
