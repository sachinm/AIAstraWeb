import React, { useState, useEffect, useRef, useCallback } from 'react';
import { MessagesSquare, Plus } from 'lucide-react';
import { track } from '../../lib/events';
import {
  sendChatMessage,
  sendChatMessageStream,
  isChatStreamEnabled,
  isClarifyEnabled,
  reviewClarifyQuestion,
  answerClarify,
  confirmClarifyStream,
  fetchUserDetails,
  createChat,
  type ClarifyBannerChip,
  type ClarifyClientContext,
} from '../UserData';
import {
  SUBJECT_CHIPS,
  shouldSendOnKey,
  toClarifyView,
  loadSidebarPrefs,
  saveSidebarPrefs,
  browserTimeZone,
  LOCATION_CRITERION,
  type ClarifyBannerState,
} from './readingUi';
import { fetchAllChats, fetchChatMessages, setChatPinned } from './chatAPI';
import ChatRightSidebar from './ChatRightSidebar';
import ChatLeftSidebarLayout from './ChatLeftSidebarLayout';
import ChatSidebar from './ChatSidebar';
import { createPortal } from 'react-dom';
import { useLeftRail } from '../../components/SideNav';
import ChatMainArea from './ChatMainArea';
import { useSpeechRecognition } from './useSpeechRecognition';
import { useQuestionLocation } from './useQuestionLocation';
import { applyReadingEvent, nextPartsOf, type NextPart } from './readingProgress';
import { trackChatQuestionSent } from '../../lib/analytics';
import { createTokenDeltaFlusher } from './tokenFlusher';
import { useMe, usePlan, useRefreshMe } from '../../Auth/ProfileGate';
import { isExhausted, QuotaExhaustedError } from '../../lib/billing';
import { useAiUnavailable } from '../../lib/aiStatus';
import UpgradeCard from '../../components/UpgradeCard';
import ChartProgress from '../../components/ChartProgress';
import LoadingVeil from '../../components/LoadingVeil';
import {
  MAX_SIDEBAR_CHATS,
  mapApiMessagesToUi,
  chatToSidebarRow,
  snippetFromQuestion,
  WELCOME_TEXT_INITIAL,
  WELCOME_TEXT_NEW_THREAD,
  type UiMessage,
  type SidebarChatRow,
} from './chatThreadUtils';

interface User {
  name: string;
}

interface ChatSectionProps {
  user: User;
  activeChatId: string | null;
  /** docs/reading-engine/51: the conversation category new chats are filed under (default General Reading) */
  category?: string;
  /** the subject the reading is specialised to when opened from a board (a FRAMES subject id) */
  focus?: string;
  placeholder?: string;
  /** inside the Ask modal: start a new conversation in the category, hide the kundli sidebar */
  embedded?: boolean;
}

const POLL_INTERVAL_MS = 3000;

const ChatSection: React.FC<ChatSectionProps> = ({ user: _user, activeChatId, category = 'general', focus, placeholder, embedded = false }) => {
  const me = useMe();
  const refreshMe = useRefreshMe();
  const { plan, setPlan, refreshPlan } = usePlan();
  const [kundliReady, setKundliReady] = useState<boolean | null>(null);
  const pollIdRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [askElapsedSec, setAskElapsedSec] = useState(0);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  // sidebars remember open/closed per device (chat-interface-review §3.3)
  const [isSidebarOpen, setIsSidebarOpen] = useState(() => loadSidebarPrefs({ leftOpen: false, rightOpen: false }).leftOpen);
  const [isRightSidebarOpen, setIsRightSidebarOpen] = useState(() => loadSidebarPrefs({ leftOpen: false, rightOpen: false }).rightOpen);
  const [clarifyBusy, setClarifyBusy] = useState(false);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [pendingBanner, setPendingBanner] = useState<ClarifyBannerState | null>(null);
  const [selectedBannerChips, setSelectedBannerChips] = useState<ClarifyBannerChip[]>([]);
  const [clarifySessionOptOut, setClarifySessionOptOut] = useState(false);
  const [urgencyAck, setUrgencyAck] = useState<string | null>(null);
  const reviewInFlightRef = useRef(false);
  useEffect(() => {
    saveSidebarPrefs({ leftOpen: isSidebarOpen, rightOpen: isRightSidebarOpen });
  }, [isSidebarOpen, isRightSidebarOpen]);
  const [activeChat, setActiveChat] = useState<string | null>(activeChatId ?? null);
  const [chats, setChats] = useState<SidebarChatRow[]>([]);
  const [chatCreationDone, setChatCreationDone] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const inputTextAtSpeechStartRef = useRef('');
  const mountedRef = useRef(true);
  /** Bumped by every new question: a running multi-part chain stops when the person asks something else. */
  const partsRunRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const onTranscript = useCallback((transcript: string) => {
    const base = inputTextAtSpeechStartRef.current;
    setInputText(base + (base && transcript ? ' ' : '') + transcript);
  }, []);

  const {
    isListening,
    isSupported,
    permissionDenied,
    startListening,
    stopListening,
  } = useSpeechRecognition({ onTranscript });

  // Where the question is asked (prashna chart): asked once per session, after the first question is sent.
  const {
    status: questionLocationStatus,
    ensureLocation,
    currentLocation,
    reask: reaskLocation,
  } = useQuestionLocation();

  const handleStartListening = useCallback(() => {
    inputTextAtSpeechStartRef.current = inputText;
    startListening();
  }, [inputText, startListening]);

  const loadChatHistory = useCallback(async (chatId: string) => {
    setHistoryLoading(true);
    setStreamingMessageId(null);
    try {
      const rows = await fetchChatMessages(chatId);
      if (!mountedRef.current) return;
      setMessages(mapApiMessagesToUi(rows));
      if (rows.length > 0) {
        const last = rows[rows.length - 1];
        const snippet = snippetFromQuestion(last.question);
        setChats((prev) =>
          prev.map((c) => (c.id === chatId ? { ...c, lastMessage: snippet, timestamp: 'Now' } : c))
        );
      }
    } finally {
      if (mountedRef.current) setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        const details = await fetchUserDetails();
        if (cancelled) return;
        const ready = Boolean(
          details.success && details.kundli_added === true && details.queue_status === 'completed'
        );
        setKundliReady(ready);
        if (ready && pollIdRef.current) {
          clearInterval(pollIdRef.current);
          pollIdRef.current = null;
        }
      } catch {
        // the server could not be reached: keep what we knew and let the poll retry. Saying the chart is being
        // generated here was wrong (it showed whenever the API blinked).
      }
    };
    check();
    pollIdRef.current = setInterval(check, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      if (pollIdRef.current) {
        clearInterval(pollIdRef.current);
        pollIdRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (kundliReady !== true || chatCreationDone) return;
    let cancelled = false;
    (async () => {
      let all: Awaited<ReturnType<typeof fetchAllChats>>;
      try {
        all = embedded ? [] : await fetchAllChats();
      } catch {
        if (cancelled) return;
        try {
          const { id } = await createChat(category);
          if (cancelled) return;
          const row: SidebarChatRow = {
            id,
            name: 'New Conversation',
            lastMessage: 'Chat started',
            timestamp: 'Now',
            category,
          };
          setChats([row]);
          setActiveChat(id);
          setMessages([
            {
              id: '1',
              text: WELCOME_TEXT_INITIAL,
              sender: 'ai',
              timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            },
          ]);
        } catch {
          // leave messages empty
        }
        if (mountedRef.current) setChatCreationDone(true);
        return;
      }
      if (cancelled) return;
      const slice = all.slice(0, MAX_SIDEBAR_CHATS);
      if (slice.length > 0) {
        setChats(slice.map(chatToSidebarRow));
        const firstId = slice[0].id;
        setActiveChat(firstId);
        try {
          await loadChatHistory(firstId);
        } catch {
          if (mountedRef.current) setMessages(mapApiMessagesToUi([]));
        }
        if (cancelled) return;
        setChatCreationDone(true);
      } else {
        try {
          const { id } = await createChat(category);
          if (cancelled) return;
          const row: SidebarChatRow = {
            id,
            name: 'New Conversation',
            lastMessage: 'Chat started',
            timestamp: 'Now',
            category,
          };
          setChats([row]);
          setActiveChat(id);
          setMessages([
            {
              id: '1',
              text: WELCOME_TEXT_INITIAL,
              sender: 'ai',
              timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            },
          ]);
          setChatCreationDone(true);
        } catch {
          if (mountedRef.current) setChatCreationDone(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [kundliReady, chatCreationDone, loadChatHistory]);

  useEffect(() => {
    const handleResize = () => {};

    const handleClickOutside = (event: MouseEvent) => {
      if (
        window.innerWidth < 768 &&
        sidebarRef.current &&
        !sidebarRef.current.contains(event.target as Node)
      ) {
        setIsSidebarOpen(false);
      }
    };

    window.addEventListener('resize', handleResize);
    document.addEventListener('mousedown', handleClickOutside);

    return () => {
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  useEffect(() => {
    if (!isTyping) {
      setAskElapsedSec(0);
      return;
    }
    setAskElapsedSec(0);
    const id = window.setInterval(() => {
      setAskElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isTyping]);

  const updateSidebarPreview = useCallback((threadId: string | null, questionPreview: string) => {
    if (!threadId) return;
    const preview = questionPreview.length > 80 ? `${questionPreview.slice(0, 80)}…` : questionPreview;
    setChats((prev) =>
      prev.map((c) =>
        c.id === threadId ? { ...c, lastMessage: preview, timestamp: 'Now' } : c
      )
    );
  }, []);

  /** Labels the first answer once the server says how many parts the question has. */
  const labelFirstPart = (messageId: string, parts: NextPart[]) =>
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId ? { ...m, partHeader: `Part 1 of ${parts.length + 1}: ${m.progress?.subjects?.[0] ?? 'your first question'}` } : m
      )
    );

  /**
   * Answers the remaining parts of a multi-part question one after another. Each part is its own reading on the server
   * (fresh budget, own run, own message). The server's `next` event after each part says what is left, so the chain
   * ends when nothing is left, on an error, or when the person asks something else.
   */
  const continueParts = async (question: string, first: NextPart[], chatId: string | null) => {
    const run = partsRunRef.current;
    const total = first.length + 1;
    let pending = first;
    let index = 2;
    let thread = chatId;
    while (pending.length && mountedRef.current && partsRunRef.current === run) {
      const [part, ...rest] = pending;
      const id = `${Date.now()}-part-${part.id}`;
      let next: NextPart[] = [];
      setMessages((prev) => [
        ...prev,
        {
          id,
          text: '',
          sender: 'ai',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          partHeader: `Part ${index} of ${Math.max(total, index)}: ${part.label}`,
        },
      ]);
      setIsTyping(true);
      setStreamingMessageId(id);
      const flusher = createTokenDeltaFlusher({
        intervalMs: 50,
        onFlush: (chunk) => {
          if (!mountedRef.current || !chunk) return;
          setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, text: m.text + chunk } : m)));
        },
      });
      try {
        const { answer, chatId: cid } = await sendChatMessageStream(
          question,
          thread,
          (delta) => {
            if (!mountedRef.current || !delta) return;
            flusher.push(delta);
          },
          {
            focus: { subject: part.id, parts: rest.map((p) => p.id) },
            location: currentLocation(),
            onEvent: (ev) => {
              if (!mountedRef.current) return;
              if (ev.type === 'usage') {
                if (ev.usage) setPlan(ev.usage);
                return;
              }
              if (ev.type === 'next') next = nextPartsOf(ev);
              setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, progress: applyReadingEvent(m.progress, ev) } : m)));
            },
          }
        );
        flusher.flushSync();
        thread = cid || thread;
        if (mountedRef.current) {
          if (thread) setActiveChat(thread);
          setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, text: answer } : m)));
        }
      } catch (err) {
        flusher.flushSync();
        if (mountedRef.current) {
          if (err instanceof QuotaExhaustedError && err.usage) setPlan(err.usage);
          const msg = err instanceof Error ? err.message : 'Something went wrong';
          setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, text: m.text || msg } : m)));
        }
        break;
      } finally {
        flusher.dispose();
        if (mountedRef.current) {
          setStreamingMessageId(null);
          setIsTyping(false);
        }
      }
      pending = next;
      index += 1;
    }
  };

  /** Runs a reading stream (or non-streaming GraphQL ask) and appends the user + AI bubbles. */
  const executeReading = async (
    displayQuestion: string,
    opts?: { clarifyContext?: ClarifyClientContext; legacyClarify?: boolean }
  ) => {
    const trimmed = displayQuestion.trim();
    if (!trimmed) return;
    partsRunRef.current += 1; // a new question stops any multi-part chain still running
    let continueFrom: { chatId: string | null; parts: NextPart[] } | null = null;

    trackChatQuestionSent(trimmed);

    const threadIdAtSend = activeChat;

    const userMessage: UiMessage = {
      id: Date.now().toString(),
      text: trimmed,
      sender: 'user',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInputText('');
    setIsTyping(true);
    setStreamingMessageId(null);

    const ts = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    let streamPlaceholderId: string | null = null;
    let flusher: ReturnType<typeof createTokenDeltaFlusher> | null = null;

    try {
      if (isChatStreamEnabled()) {
        const location = await ensureLocation();
        const aiPlaceholderId = (Date.now() + 1).toString();
        streamPlaceholderId = aiPlaceholderId;
        setStreamingMessageId(aiPlaceholderId);
        setMessages((prev) => [...prev, { id: aiPlaceholderId, text: '', sender: 'ai', timestamp: ts }]);
        let nextParts: NextPart[] = [];
        flusher = createTokenDeltaFlusher({
          intervalMs: 50,
          onFlush: (chunk) => {
            if (!mountedRef.current || !chunk) return;
            setMessages((prev) =>
              prev.map((m) => (m.id === aiPlaceholderId ? { ...m, text: m.text + chunk } : m))
            );
          },
        });
        const { answer, chatId, clarifyingRunId } = await sendChatMessageStream(
          userMessage.text,
          activeChat,
          (delta) => {
            if (!mountedRef.current || !delta) return;
            flusher?.push(delta);
          },
          {
            clarify: opts?.legacyClarify === true,
            ...(opts?.clarifyContext ? { clarifyContext: opts.clarifyContext } : {}),
            ...(focus ? { focus: { subject: focus, parts: [] } } : {}),
            location,
            onEvent: (ev) => {
              if (!mountedRef.current) return;
              if (ev.type === 'usage') {
                if (ev.usage) setPlan(ev.usage);
                return;
              }
              if (ev.type === 'next') {
                nextParts = nextPartsOf(ev);
                if (nextParts.length) labelFirstPart(aiPlaceholderId, nextParts);
              }
              const view = toClarifyView(ev as Record<string, unknown>);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id !== aiPlaceholderId ? m : view ? { ...m, clarify: view, clarifyQuestion: trimmed } : { ...m, progress: applyReadingEvent(m.progress, ev) }
                )
              );
            },
          }
        );
        flusher.flushSync();
        if (clarifyingRunId) return; // legacy card fallback
        if (mountedRef.current) {
          if (chatId) setActiveChat(chatId);
          setMessages((prev) =>
            prev.map((m) => (m.id === aiPlaceholderId ? { ...m, text: answer } : m))
          );
          updateSidebarPreview(chatId || threadIdAtSend, trimmed);
          if (nextParts.length) continueFrom = { chatId: chatId || threadIdAtSend, parts: nextParts };
        }
      } else {
        const aiText = await sendChatMessage(userMessage.text, activeChat);
        const aiResponse: UiMessage = {
          id: (Date.now() + 1).toString(),
          text: aiText,
          sender: 'ai',
          timestamp: ts,
        };
        setMessages((prev) => [...prev, aiResponse]);
        updateSidebarPreview(threadIdAtSend, trimmed);
        void refreshPlan();
      }
    } catch (err) {
      flusher?.flushSync();
      if (err instanceof QuotaExhaustedError) {
        // no answer is coming: the question goes back in the box, and the upgrade card takes the input's place
        if (mountedRef.current) {
          if (err.usage) setPlan(err.usage);
          else void refreshPlan();
          setMessages((prev) => prev.filter((m) => m.id !== userMessage.id && m.id !== streamPlaceholderId));
          setInputText(trimmed);
        }
        return;
      }
      const msg = err instanceof Error ? err.message : 'Unknown error';
      if (streamPlaceholderId && mountedRef.current) {
        setMessages((prev) =>
          prev.map((m) => (m.id === streamPlaceholderId ? { ...m, text: m.text || msg } : m))
        );
      } else if (mountedRef.current) {
        const errorMessage: UiMessage = {
          id: (Date.now() + 2).toString(),
          text: msg,
          sender: 'ai',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        setMessages((prev) => [...prev, errorMessage]);
      }
    } finally {
      flusher?.dispose();
      if (mountedRef.current) {
        setStreamingMessageId(null);
        setIsTyping(false);
        setUrgencyAck(null);
      }
    }
    // the other parts of the question, one after another (only after this answer's stream has fully closed)
    if (continueFrom) await continueParts(trimmed, continueFrom.parts, continueFrom.chatId);
  };

  const handleToggleBannerChip = useCallback(
    (chip: ClarifyBannerChip) => {
      setSelectedBannerChips((prev) => {
        const exists = prev.some((c) => c.slot === chip.slot && c.value === chip.value);
        if (exists) return prev.filter((c) => !(c.slot === chip.slot && c.value === chip.value));
        // When purpose-explicit questions are present, allow 1 chip per question without clobbering sibling questions
        if (pendingBanner?.kind === 'suggest' && pendingBanner.questions?.length) {
          const owner = pendingBanner.questions.find((q) =>
            q.chips.some((qc) => qc.slot === chip.slot && qc.value === chip.value)
          );
          if (owner) {
            return [
              ...prev.filter(
                (c) => !owner.chips.some((qc) => qc.slot === c.slot && qc.value === c.value)
              ),
              chip,
            ];
          }
        }
        // Replace same-slot chip so e.g. picking "Past 2 years" swaps out "Next 6 months" cleanly
        return [...prev.filter((c) => c.slot !== chip.slot), chip];
      });
    },
    [pendingBanner]
  );

  /** "Ignore & ask now" / "Skip all & answer now": dismiss banner and skip the entire set immediately. */
  const handleBannerIgnore = useCallback(() => {
    if (!pendingBanner || pendingBanner.kind !== 'suggest') return;
    const {
      runId,
      originalQuestion,
      questionType,
      questionSubtype,
      flowRoute,
      decomposedQuestions,
    } = pendingBanner;
    setPendingBanner(null);
    setSelectedBannerChips([]);
    setUrgencyAck(null);
    void executeReading(originalQuestion, {
      clarifyContext: {
        ...(runId ? { runId } : {}),
        dismissed: true,
        skipAll: true,
        originalQuestion,
        ...(questionType ? { questionType } : {}),
        ...(questionSubtype ? { questionSubtype } : {}),
        ...(flowRoute ? { flowRoute } : {}),
        ...(decomposedQuestions?.length ? { decomposedQuestions } : {}),
      },
    });
  }, [pendingBanner]);

  /** "Answer with details" / "Confirm & answer all": keep original question primary and send selected chips + extra detail. */
  const handleBannerApply = useCallback(() => {
    if (!pendingBanner || pendingBanner.kind !== 'suggest') return;
    const {
      runId,
      originalQuestion,
      questionType,
      questionSubtype,
      flowRoute,
      decomposedQuestions,
      questions,
    } = pendingBanner;
    const chips = selectedBannerChips;
    const currentDraft = inputText.trim();
    const origTrimmed = originalQuestion.trim();
    let addedContextText: string | undefined;
    if (currentDraft && currentDraft !== origTrimmed) {
      if (currentDraft.toLowerCase().startsWith(origTrimmed.toLowerCase())) {
        const suffix = currentDraft.slice(origTrimmed.length).replace(/^[\s,—–:-]+/, '').trim();
        if (suffix) addedContextText = suffix;
      } else {
        addedContextText = currentDraft;
      }
    }
    const answeredQuestions =
      questions && questions.length > 0 && chips.length > 0
        ? questions
            .map((q) => {
              const matched = chips.find((sel) =>
                q.chips.some((qc) => qc.slot === sel.slot && qc.value === sel.value)
              );
              if (!matched) return null;
              return {
                id: q.id,
                slot: matched.slot,
                question: q.question,
                answer: matched.label,
              };
            })
            .filter(
              (item): item is { id: string; slot: string; question: string; answer: string } =>
                item !== null
            )
        : [];
    setPendingBanner(null);
    setSelectedBannerChips([]);
    setUrgencyAck(null);
    void executeReading(origTrimmed, {
      clarifyContext: {
        ...(runId ? { runId } : {}),
        dismissed: false,
        originalQuestion: origTrimmed,
        ...(addedContextText ? { addedContextText } : {}),
        ...(chips.length
          ? { selectedChips: chips.map((c) => ({ slot: c.slot, label: c.label, value: c.value })) }
          : {}),
        ...(questionType ? { questionType } : {}),
        ...(questionSubtype ? { questionSubtype } : {}),
        ...(flowRoute ? { flowRoute } : {}),
        ...(decomposedQuestions?.length ? { decomposedQuestions } : {}),
        ...(answeredQuestions.length ? { answeredQuestions } : {}),
      },
    });
  }, [pendingBanner, selectedBannerChips, inputText]);

  /** "Don't ask clarifying questions in this chat": opt out for this session and answer immediately. */
  const handleOptOutSession = useCallback(() => {
    setClarifySessionOptOut(true);
    if (!pendingBanner || pendingBanner.kind !== 'suggest') return;
    const { runId, originalQuestion } = pendingBanner;
    setPendingBanner(null);
    setSelectedBannerChips([]);
    setUrgencyAck(null);
    void executeReading(originalQuestion, {
      clarifyContext: {
        ...(runId ? { runId } : {}),
        dismissed: true,
        skipAll: true,
        sessionOptOut: true,
        originalQuestion,
      },
    });
  }, [pendingBanner]);

  /** Non-dismissible `child_age` safety gate inside the inline banner. */
  const handleBannerSafetyAnswer = useCallback(async (value: string) => {
    if (!pendingBanner || pendingBanner.kind !== 'safety_gate') return;
    const { runId, originalQuestion } = pendingBanner;
    setClarifyBusy(true);
    try {
      const res = await answerClarify(runId, value, true);
      if (!mountedRef.current) return;
      setPendingBanner(null);
      setSelectedBannerChips([]);
      if (res.type === 'declined') {
        const ts = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        setInputText('');
        setMessages((prev) => [
          ...prev,
          { id: Date.now().toString(), text: originalQuestion, sender: 'user', timestamp: ts },
          { id: (Date.now() + 1).toString(), text: res.reply, sender: 'ai', timestamp: ts },
        ]);
        return;
      }
      await executeReading(originalQuestion, {
        clarifyContext: {
          runId,
          dismissed: false,
          originalQuestion,
          childAge: 'adult',
        },
      });
    } catch (err) {
      if (mountedRef.current) {
        setPendingBanner(null);
        const ts = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        setMessages((prev) => [
          ...prev,
          { id: Date.now().toString(), text: err instanceof Error ? err.message : 'Something went wrong', sender: 'ai', timestamp: ts },
        ]);
      }
    } finally {
      if (mountedRef.current) setClarifyBusy(false);
    }
  }, [pendingBanner]);

  const handleSendMessage = async () => {
    if (pendingBanner) {
      if (pendingBanner.kind === 'safety_gate') return;
      const hasEdits = inputText.trim() !== pendingBanner.originalQuestion.trim();
      const isCompound = (pendingBanner.decomposedQuestions?.length ?? 0) >= 2;
      if (selectedBannerChips.length > 0 || hasEdits || isCompound) handleBannerApply();
      else handleBannerIgnore();
      return;
    }
    const trimmed = inputText.trim();
    if (!trimmed || reviewInFlightRef.current) return;
    setUrgencyAck(null);

    // Non-blocking inline Clarify review (docs/reading-engine/98)
    if (isChatStreamEnabled() && isClarifyEnabled() && !focus) {
      if (clarifySessionOptOut) {
        await executeReading(trimmed, {
          clarifyContext: {
            dismissed: true,
            skipAll: true,
            sessionOptOut: true,
            originalQuestion: trimmed,
          },
        });
        return;
      }
      reviewInFlightRef.current = true;
      setReviewBusy(true);
      try {
        const review = await reviewClarifyQuestion(trimmed);
        if (!mountedRef.current) return;
        if (review.action === 'declined') {
          const ts = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          setInputText('');
          setMessages((prev) => [
            ...prev,
            { id: Date.now().toString(), text: trimmed, sender: 'user', timestamp: ts },
            { id: (Date.now() + 1).toString(), text: review.reply, sender: 'ai', timestamp: ts },
          ]);
          return;
        }
        if (review.action === 'safety_gate') {
          setPendingBanner({
            kind: 'safety_gate',
            runId: review.runId,
            originalQuestion: trimmed,
            criterion: review.criterion,
            question: review.question,
            chips: review.chips,
          });
          setSelectedBannerChips([]);
          return;
        }
        if (review.action === 'suggest') {
          setPendingBanner({
            kind: 'suggest',
            runId: review.runId,
            originalQuestion: trimmed,
            suggestion: review.suggestion,
            chips: review.chips,
            ...(review.reflection ? { reflection: review.reflection } : {}),
            ...(review.confirmPrompt ? { confirmPrompt: review.confirmPrompt } : {}),
            ...(review.decomposedQuestions?.length ? { decomposedQuestions: review.decomposedQuestions } : {}),
            ...(review.questions?.length ? { questions: review.questions } : {}),
            ...(review.questionType ? { questionType: review.questionType } : {}),
            ...(review.questionSubtype ? { questionSubtype: review.questionSubtype } : {}),
            ...(review.flowRoute ? { flowRoute: review.flowRoute } : {}),
          });
          setSelectedBannerChips([]);
          return;
        }
        // `proceed`: immediately stream without showing any banner
        if (review.ackLine) setUrgencyAck(review.ackLine);
        setReviewBusy(false);
        reviewInFlightRef.current = false;
        await executeReading(trimmed, {
          clarifyContext: {
            ...(review.runId ? { runId: review.runId } : {}),
            dismissed: false,
            originalQuestion: trimmed,
            ...(review.urgency ? { urgency: review.urgency } : {}),
            ...(review.questionType ? { questionType: review.questionType } : {}),
            ...(review.questionSubtype ? { questionSubtype: review.questionSubtype } : {}),
            ...(review.flowRoute ? { flowRoute: review.flowRoute } : {}),
            ...(review.decomposedQuestions?.length ? { decomposedQuestions: review.decomposedQuestions } : {}),
          },
        });
        return;
      } catch (err) {
        if (err instanceof QuotaExhaustedError) {
          if (mountedRef.current) {
            if (err.usage) setPlan(err.usage);
            else void refreshPlan();
          }
          return;
        }
        // Fail open to direct reading if review threw unexpectedly
        setReviewBusy(false);
        reviewInFlightRef.current = false;
        await executeReading(trimmed);
        return;
      } finally {
        reviewInFlightRef.current = false;
        if (mountedRef.current) setReviewBusy(false);
      }
    }

    await executeReading(trimmed);
  };

  // Enter sends, Shift+Enter is a new line (chat-interface-review §3.4)
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (shouldSendOnKey(e as unknown as { key: string; shiftKey: boolean; nativeEvent: { isComposing?: boolean } })) {
      e.preventDefault();
      void handleSendMessage();
    }
  };

  const setClarify = (messageId: string, view: UiMessage['clarify'] | undefined) =>
    setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, clarify: view } : m)));

  /** A chip or typed answer to the clarify agent. */
  const handleClarifyAnswer = async (messageId: string, runId: string, value: string, viaChip: boolean) => {
    setClarifyBusy(true);
    // the "Where are you living now?" answer carries the browser's timezone
    const current = messages.find((m) => m.id === messageId)?.clarify;
    const tz = current?.type === 'clarify' && current.criterion === LOCATION_CRITERION ? browserTimeZone() : undefined;
    try {
      const next = tz ? await answerClarify(runId, value, viaChip, { tz }) : await answerClarify(runId, value, viaChip);
      if (!mountedRef.current) return;
      const view = toClarifyView(next as unknown as Record<string, unknown>);
      if (view) setClarify(messageId, view);
    } catch (err) {
      if (mountedRef.current) setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, clarify: undefined, text: err instanceof Error ? err.message : 'Something went wrong' } : m)));
    } finally {
      if (mountedRef.current) setClarifyBusy(false);
    }
  };

  /** "Yes, read it" (or "Skip & ask as is"): stream the reading into the same message. */
  const handleClarifyConfirm = async (messageId: string, runId: string, skip = false) => {
    const question = messages.find((m) => m.id === messageId)?.clarifyQuestion ?? '';
    partsRunRef.current += 1;
    let nextParts: NextPart[] = [];
    let continueFrom: { chatId: string | null; parts: NextPart[] } | null = null;
    setClarify(messageId, undefined);
    setIsTyping(true);
    setStreamingMessageId(messageId);
    const flusher = createTokenDeltaFlusher({
      intervalMs: 50,
      onFlush: (chunk) => {
        if (!mountedRef.current || !chunk) return;
        setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, text: m.text + chunk } : m)));
      },
    });
    try {
      const { answer, chatId } = await confirmClarifyStream(
        runId,
        activeChat,
        (delta) => {
          if (!mountedRef.current || !delta) return;
          flusher.push(delta);
        },
        {
          ...(skip ? { skip: true } : {}),
          location: currentLocation(),
          onEvent: (ev) => {
            if (!mountedRef.current) return;
            if (ev.type === 'usage') {
              if (ev.usage) setPlan(ev.usage);
              return;
            }
            if (ev.type === 'next') {
              nextParts = nextPartsOf(ev);
              if (nextParts.length) labelFirstPart(messageId, nextParts);
            }
            setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, progress: applyReadingEvent(m.progress, ev) } : m)));
          },
        }
      );
      flusher.flushSync();
      if (mountedRef.current && chatId) {
        setActiveChat(chatId);
        setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, text: answer } : m)));
        updateSidebarPreview(chatId, question);
        if (nextParts.length) continueFrom = { chatId, parts: nextParts };
      }
    } catch (err) {
      flusher.flushSync();
      if (mountedRef.current) {
        if (err instanceof QuotaExhaustedError) {
          if (err.usage) setPlan(err.usage);
          else void refreshPlan();
        }
        setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, text: m.text || (err instanceof Error ? err.message : 'Something went wrong') } : m)));
      }
    } finally {
      flusher.dispose();
      if (mountedRef.current) {
        setStreamingMessageId(null);
        setIsTyping(false);
      }
    }
    // "love first" was confirmed: now the other parts, one after another
    if (continueFrom) await continueParts(question, continueFrom.parts, continueFrom.chatId);
  };

  /** "Change": put the question back in the input so the person can rephrase it. */
  const handleClarifyChange = (messageId: string) => {
    const question = messages.find((m) => m.id === messageId)?.clarifyQuestion ?? '';
    setClarify(messageId, undefined);
    setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, text: 'Okay, edit your question below.' } : m)));
    setInputText(question);
  };

  const handleNewChat = async () => {
    setPendingBanner(null);
    setSelectedBannerChips([]);
    setClarifySessionOptOut(false);
    setUrgencyAck(null);
    try {
      const { id } = await createChat(category);
      const newChat: SidebarChatRow = {
        id,
        name: 'New Conversation',
        lastMessage: 'Chat started',
        timestamp: 'Now',
        category,
      };
      setChats((prev) => [newChat, ...prev].slice(0, MAX_SIDEBAR_CHATS));
      setActiveChat(id);
      setMessages([
        {
          id: 'new-chat-divider',
          text: 'New conversation started',
          sender: 'system',
          timestamp: '',
        },
        {
          id: '1',
          text: WELCOME_TEXT_NEW_THREAD,
          sender: 'ai',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
      if (window.innerWidth < 768) {
        setIsSidebarOpen(false);
      }
    } catch {
      const fallbackId = Date.now().toString();
      setChats((prev) =>
        [{ id: fallbackId, name: 'New Conversation', lastMessage: 'Chat started', timestamp: 'Now', category }, ...prev].slice(
          0,
          MAX_SIDEBAR_CHATS
        )
      );
      setActiveChat(fallbackId);
      setMessages([
        {
          id: 'new-chat-divider',
          text: 'New conversation started',
          sender: 'system',
          timestamp: '',
        },
        {
          id: '1',
          text: WELCOME_TEXT_NEW_THREAD,
          sender: 'ai',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
      if (window.innerWidth < 768) setIsSidebarOpen(false);
    }
  };

  const handleChatSelect = (chatId: string) => {
    if (isTyping || streamingMessageId || historyLoading || !chatCreationDone) return;
    if (chatId !== activeChat) {
      setPendingBanner(null);
      setSelectedBannerChips([]);
      setClarifySessionOptOut(false);
      setUrgencyAck(null);
      setActiveChat(chatId);
      void loadChatHistory(chatId);
    }
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setIsSidebarOpen(false);
    }
  };

  // subject chips replace the old quick questions (no remedies or mantras, which the app does not answer)
  const quickQuestions = SUBJECT_CHIPS.map((c) => c.question);

  // On the chat page the conversations live in the app's one left rail (Sachin, 2026-11-05); General Reading's modal
  // and the embedded board chats keep their own list.
  const leftRail = useLeftRail();
  const railSlot = !embedded ? leftRail?.slot ?? null : null;

  const togglePin = (chatId: string, pinned: boolean) => {
    setChats((prev) => prev.map((c) => (c.id === chatId ? { ...c, pinned } : c)));
    track('chip_select', 'chat', pinned ? 'pin' : 'unpin');
    void setChatPinned(chatId, pinned).then((ok) => {
      if (!ok) setChats((prev) => prev.map((c) => (c.id === chatId ? { ...c, pinned: !pinned } : c)));
    });
  };

  const chatListDisabled = isTyping || !!streamingMessageId || historyLoading || !chatCreationDone;
  const mainBusy = historyLoading || !chatCreationDone;
  const aiDown = useAiUnavailable();
  const inputDisabled = isTyping || mainBusy || aiDown;

  if (kundliReady === null || kundliReady === false) {
    return (
      <div
        role="status"
        aria-live="polite"
        data-test-id="birth-chart-generating-overlay"
        className="flex min-h-0 flex-1 items-center justify-center bg-gradient-to-br from-slate-900 via-purple-900/20 to-slate-900 px-4"
      >
        {/* the loading veil; while the chart is still being built its progress card (stage, count, Retry) sits over it */}
        <LoadingVeil
          fullScreen
          testId="chat-wait"
          note={kundliReady === false && !me?.chart ? 'We’re calculating your planetary placements, divisional charts and dasha periods. Chat opens as soon as it is ready.' : undefined}
          foreground={
            kundliReady === false && me?.chart ? (
              <div className="mx-auto w-full max-w-md rounded-2xl border border-purple-400/30 bg-slate-900/95 p-6 text-center text-white shadow-2xl backdrop-blur-md">
                <ChartProgress chart={me.chart} onUpdated={() => void refreshMe()} />
              </div>
            ) : undefined
          }
        >
          <div className="h-full min-h-[18rem] w-full" />
        </LoadingVeil>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
    <div className="relative flex min-h-0 flex-1">
      {isSidebarOpen && typeof window !== 'undefined' && window.innerWidth < 768 && (
        <div
          className="fixed inset-0 bg-black/60 z-40 md:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {railSlot ? (
        createPortal(
          leftRail?.open || leftRail?.drawer ? (
            <ChatSidebar
              variant="rail"
              chats={chats}
              activeChatId={activeChat}
              onChatSelect={handleChatSelect}
              onNewChat={handleNewChat}
              onClose={() => leftRail.setOpen(false)}
              onOpenInfoPanel={() => {
                leftRail?.setDrawer(false);
                setIsSidebarOpen(false);
                setIsRightSidebarOpen(true);
              }}
              chatListDisabled={chatListDisabled}
              onTogglePin={togglePin}
            />
          ) : (
            <div className="flex flex-col items-center gap-2 p-2" data-testid="rail-conversations-icons">
              <button type="button" onClick={handleNewChat} title="New conversation" aria-label="Start new conversation" className="flex h-11 w-11 items-center justify-center rounded-xl bg-purple-600/80 text-white hover:bg-purple-600">
                <Plus className="h-5 w-5" aria-hidden="true" />
              </button>
              <button type="button" onClick={() => leftRail?.setOpen(true)} title="Conversations" aria-label="Show conversations" className="flex h-11 w-11 items-center justify-center rounded-xl text-white/70 hover:bg-white/10 hover:text-white">
                <MessagesSquare className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          ),
          railSlot
        )
      ) : (
        <ChatLeftSidebarLayout
          sidebarRef={sidebarRef}
          isSidebarOpen={isSidebarOpen}
          setIsSidebarOpen={setIsSidebarOpen}
          handleNewChat={handleNewChat}
          chats={chats}
          activeChatId={activeChat}
          onChatSelect={handleChatSelect}
          onClose={() => setIsSidebarOpen(false)}
          chatListDisabled={chatListDisabled}
          onTogglePin={(chatId, pinned) => {
            setChats((prev) => prev.map((c) => (c.id === chatId ? { ...c, pinned } : c)));
            track('chip_select', 'chat', pinned ? 'pin' : 'unpin');
            void setChatPinned(chatId, pinned).then((ok) => {
              if (!ok) setChats((prev) => prev.map((c) => (c.id === chatId ? { ...c, pinned: !pinned } : c)));
            });
          }}
        />
        )}

      <ChatMainArea
        messages={messages}
        streamingMessageId={streamingMessageId}
        isTyping={isTyping}
        askElapsedSec={askElapsedSec}
        historyLoading={mainBusy}
        inputText={inputText}
        setInputText={setInputText}
        onSend={() => void handleSendMessage()}
        onKeyDown={handleKeyDown}
        quickQuestions={quickQuestions}
        isListening={isListening}
        isSupported={isSupported}
        permissionDenied={permissionDenied}
        onStartListening={handleStartListening}
        onStopListening={stopListening}
        inputDisabled={inputDisabled}
        inputBlockedCard={plan && isExhausted(plan) && !isTyping ? <UpgradeCard plan={plan} /> : undefined}
        clarifyBusy={clarifyBusy}
        onClarifyAnswer={(id, runId, value, viaChip) => void handleClarifyAnswer(id, runId, value, viaChip)}
        onClarifyConfirm={(id, runId) => void handleClarifyConfirm(id, runId, false)}
        onClarifySkip={(id, runId) => void handleClarifyConfirm(id, runId, true)}
        onClarifyChange={handleClarifyChange}
        clarifyBanner={pendingBanner}
        selectedBannerChips={selectedBannerChips}
        reviewBusy={reviewBusy}
        onToggleBannerChip={handleToggleBannerChip}
        onBannerApply={handleBannerApply}
        onBannerIgnore={handleBannerIgnore}
        onBannerSafetyAnswer={(value) => void handleBannerSafetyAnswer(value)}
        onBannerOptOutSession={handleOptOutSession}
        clarifySessionOptOut={clarifySessionOptOut}
        onRestoreClarifyTips={() => setClarifySessionOptOut(false)}
        urgencyAck={urgencyAck}
        questionLocationStatus={questionLocationStatus}
        onChangeQuestionLocation={() => void reaskLocation()}
        placeholder={placeholder}
        rightPanel={embedded ? undefined : <ChatRightSidebar isOpen={isRightSidebarOpen} onOpenChange={setIsRightSidebarOpen} />}
      />
    </div>
    </div>
  );
};

export default ChatSection;
