import React, { useEffect, useRef, useState } from 'react';
import { Send, User, Sparkles, Star, Mic, Square, Loader2 } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import type { Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ShriGaneshAvatar } from '../../components/ShriGaneshAvatar';
import { askWaitMessage } from './chatWaitCopy';
import type { UiMessage } from './chatThreadUtils';
import type { ReadingProgress } from './readingProgress';
import ReadingStagesPanel from './ReadingStagesPanel';
import HeaderSlot from '../../components/HeaderSlot';
import { QUESTION_LOCATION_ASK_TEXT } from './useQuestionLocation';
import ClarifyCard from './ClarifyCard';
import ClarifyBanner from './ClarifyBanner';
import { ASK_TIP_EXAMPLES, INPUT_PLACEHOLDER, isNearBottom, type ClarifyBannerState } from './readingUi';
import type { ClarifyBannerChip } from '../UserData';
import type { QuestionLocationStatus } from './useQuestionLocation';

/** "Part 2 of 4: Finances" above an answer that is one part of a multi-part question. */
const PartHeader: React.FC<{ text: string }> = ({ text }) => (
  <p className="not-prose mb-1 text-xs font-semibold uppercase tracking-wide text-purple-300" data-test-id="answer-part-header">
    {text}
  </p>
);

/** Understanding line for a reading-engine answer (the stages live in ReadingStagesPanel). */
const ReadingProgressView: React.FC<{ progress?: ReadingProgress }> = ({ progress }) => {
  if (!progress?.understood) return null;
  return (
    <div className="not-prose mb-3 flex flex-col gap-2" data-test-id="reading-progress" aria-live="polite">
      <p className="text-sm italic text-gray-300 leading-snug" data-test-id="reading-understood">
        {progress.understood}
      </p>
    </div>
  );
};

/** Swipe/drag horizontal scroll for wide markdown tables and long text on phones only. */
const MOBILE_OVERFLOW_X =
  'max-[699px]:overflow-x-auto max-[699px]:overscroll-x-contain max-[699px]:[-webkit-overflow-scrolling:touch]';

const aiMarkdownComponents: Components = {
  table: ({ children, ...props }) => (
    <div className={`my-6 ${MOBILE_OVERFLOW_X}`}>
      <table {...props} className="max-[699px]:w-max max-[699px]:min-w-full min-[700px]:w-full">
        {children}
      </table>
    </div>
  ),
  img: ({ src, alt }) =>
    typeof src === 'string' && src.startsWith('https://') ? (
      <img
        src={src}
        alt={alt ?? ''}
        className="max-h-64 max-w-full rounded-lg object-contain my-4 border border-white/20"
        loading="lazy"
        referrerPolicy="no-referrer"
      />
    ) : null,
};

export interface ChatMainAreaProps {
  messages: UiMessage[];
  streamingMessageId: string | null;
  isTyping: boolean;
  askElapsedSec: number;
  historyLoading: boolean;
  inputText: string;
  setInputText: (v: string) => void;
  onSend: () => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
  quickQuestions: string[];
  isListening: boolean;
  isSupported: boolean;
  permissionDenied: boolean;
  onStartListening: () => void;
  onStopListening: () => void;
  inputDisabled: boolean;
  /** Shown in place of the input row, when no more questions can be asked. */
  inputBlockedCard?: React.ReactNode;
  /** Clarify agent card handlers (docs/reading-engine/17) */
  clarifyBusy?: boolean;
  onClarifyAnswer?: (messageId: string, runId: string, value: string, viaChip: boolean) => void;
  onClarifyConfirm?: (messageId: string, runId: string) => void;
  onClarifyChange?: (messageId: string) => void;
  onClarifySkip?: (messageId: string, runId: string) => void;
  /** Non-blocking inline clarify helper banner rendered directly above the prompt textarea (docs/reading-engine/98). */
  clarifyBanner?: ClarifyBannerState | null;
  selectedBannerChips?: ClarifyBannerChip[];
  reviewBusy?: boolean;
  onToggleBannerChip?: (chip: ClarifyBannerChip) => void;
  onBannerApply?: () => void;
  onBannerIgnore?: () => void;
  onBannerSafetyAnswer?: (value: string) => void;
  onBannerOptOutSession?: () => void;
  /** True when the user opted out of clarifying tips for this chat thread. */
  clarifySessionOptOut?: boolean;
  /** Re-enable clarifying tips for this chat thread. */
  onRestoreClarifyTips?: () => void;
  /** Brief calm reassurance shown while a high-urgency reading streams (zero banner). */
  urgencyAck?: string | null;
  /** Where readings are cast from: the browser's location this session, or the birth place (server docs 28 §4). */
  questionLocationStatus?: QuestionLocationStatus;
  /** Ask the browser for location again. */
  onChangeQuestionLocation?: () => void;
  /** Sits beside the messages, between the header and the prompt bar. */
  rightPanel?: React.ReactNode;
  placeholder?: string;
}

const ChatMainArea: React.FC<ChatMainAreaProps> = ({
  messages,
  streamingMessageId,
  isTyping,
  askElapsedSec,
  historyLoading,
  inputText,
  setInputText,
  onSend,
  onKeyDown,
  quickQuestions,
  isListening,
  isSupported,
  permissionDenied,
  onStartListening,
  onStopListening,
  inputDisabled,
  inputBlockedCard,
  clarifyBusy = false,
  onClarifyAnswer,
  onClarifyConfirm,
  onClarifyChange,
  onClarifySkip,
  clarifyBanner = null,
  selectedBannerChips = [],
  reviewBusy = false,
  onToggleBannerChip,
  onBannerApply,
  onBannerIgnore,
  onBannerSafetyAnswer,
  onBannerOptOutSession,
  clarifySessionOptOut = false,
  onRestoreClarifyTips,
  urgencyAck = null,
  questionLocationStatus,
  onChangeQuestionLocation,
  rightPanel,
  placeholder,
}) => {
  const showQuickQuestions = messages.length <= 1 && !historyLoading;

  // Follow new text only while the reader is near the bottom; otherwise offer a "New text" pill (review §3.2)
  const listRef = useRef<HTMLDivElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const nearBottomRef = useRef(true);
  const [hasNewBelow, setHasNewBelow] = useState(false);
  const lastSender = messages[messages.length - 1]?.sender;
  const lastText = messages[messages.length - 1]?.text ?? '';
  // After the person sends a question the page goes to the end once; the answer that follows does not pull it further, so
  // the start of the answer stays where it appeared and can be read at once. A different conversation starts fresh.
  const holdRef = useRef(false);
  const firstMessageId = messages[0]?.id;
  useEffect(() => {
    holdRef.current = false;
  }, [firstMessageId]);
  useEffect(() => {
    if (lastSender === 'user') {
      endRef.current?.scrollIntoView?.({ block: 'end' });
      setHasNewBelow(false);
      holdRef.current = true;
      return;
    }
    if (holdRef.current) return;
    if (nearBottomRef.current) {
      endRef.current?.scrollIntoView?.({ block: 'end' });
      setHasNewBelow(false);
    } else {
      setHasNewBelow(true);
    }
  }, [messages.length, lastSender, lastText]);
  // the box grows with what is typed, up to its max height; the buttons sit inside it, so there is no drag handle
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const tipsRef = useRef<HTMLDetailsElement | null>(null);
  const hasEditedBannerDraft =
    clarifyBanner?.kind === 'suggest' && inputText.trim() !== clarifyBanner.originalQuestion.trim();
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    if (el.scrollHeight > 0) el.style.height = `${el.scrollHeight + 2}px`;
  }, [inputText]);
  const onListScroll = () => {
    const el = listRef.current;
    if (!el) return;
    nearBottomRef.current = isNearBottom(el);
    if (nearBottomRef.current) setHasNewBelow(false);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col min-w-0" data-test-id="chat-main-area">
      <div className="relative flex min-h-0 flex-1 overflow-hidden" data-test-id="chat-main-area-body">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div
        ref={listRef}
        onScroll={onListScroll}
        className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-4 space-y-4"
        data-test-id="chat-main-area-messages"
      >
        {historyLoading && (
          <div
            className="absolute inset-0 z-10 flex items-center justify-center bg-black/30 backdrop-blur-[2px]"
            data-test-id="chat-main-area-history-loading"
            aria-busy="true"
            aria-live="polite"
          >
            <Loader2 className="w-10 h-10 text-purple-400 animate-spin" aria-hidden />
          </div>
        )}
        {messages.map((message) =>
          message.sender === 'system' ? (
            <div key={message.id} className="py-2" data-test-id="chat-main-area-system-message">
              <hr className="border-white/20 my-2" />
              <p className="text-center text-sm text-gray-400">{message.text}</p>
            </div>
          ) : (
            <div
              key={message.id}
              data-test-id="chat-main-area-message-row"
              data-message-sender={message.sender}
              className={`flex w-full ${message.sender === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`flex items-start space-x-2 ${
                  message.sender === 'user'
                    ? 'max-w-[70%] flex-row-reverse space-x-reverse'
                    : 'w-full max-w-full min-[700px]:w-[97%] min-[700px]:max-w-[97%]'
                }`}
              >
                {message.sender === 'user' ? (
                  <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 bg-gradient-to-r from-blue-600 to-purple-600">
                    <User className="w-4 h-4 text-white" />
                  </div>
                ) : (
                  <ShriGaneshAvatar className="h-8 w-8" />
                )}

                <div
                  className={message.sender === 'user' ? 'min-w-0' : 'flex min-w-0 flex-1 flex-col gap-2'}
                  data-test-id="chat-main-area-message-column"
                >
                  {message.sender === 'ai' && !message.clarify && (
                    <ReadingStagesPanel progress={message.progress} working={message.id === streamingMessageId} />
                  )}
                  <div
                    data-test-id="chat-main-area-message-bubble"
                    className={`rounded-2xl p-4 min-w-0 ${MOBILE_OVERFLOW_X} ${
                      message.sender === 'user'
                        ? 'prose prose-invert max-w-none bg-gradient-to-r from-blue-600 to-purple-600 text-white break-words'
                        : message.id === streamingMessageId && !message.text.trim()
                          ? 'bg-white/10 backdrop-blur-sm border border-white/20 text-white'
                          : 'prose prose-invert max-w-none bg-white/10 backdrop-blur-sm border border-white/20 text-white break-words prose-p:mb-4 prose-p:mt-0 prose-headings:scroll-mt-4 prose-h2:mt-10 prose-h2:mb-3 prose-h3:mt-8 prose-h3:mb-2 prose-ul:my-4 prose-ol:my-4 prose-li:my-1 prose-table:my-0 prose-th:px-3 prose-th:py-2 prose-td:px-3 prose-td:py-2 prose-table:border-collapse prose-th:border prose-th:border-white/25 prose-td:border prose-td:border-white/15 prose-hr:my-8 prose-img:my-4 min-[700px]:prose-table:my-6'
                    }`}
                  >
                    {message.sender === 'ai' && message.clarify && message.id !== streamingMessageId ? (
                      <div className="not-prose" data-test-id="chat-main-area-clarify">
                        <ClarifyCard
                          view={message.clarify}
                          busy={clarifyBusy}
                          onChip={(value) => message.clarify && message.clarify.type !== 'declined' && onClarifyAnswer?.(message.id, message.clarify.runId, value, true)}
                          onText={(text) => message.clarify && message.clarify.type !== 'declined' && onClarifyAnswer?.(message.id, message.clarify.runId, text, false)}
                          onConfirm={() => message.clarify && message.clarify.type !== 'declined' && onClarifyConfirm?.(message.id, message.clarify.runId)}
                          onChange={() => onClarifyChange?.(message.id)}
                          onSkip={onClarifySkip && message.clarify.type === 'clarify' ? () => message.clarify && message.clarify.type !== 'declined' && onClarifySkip(message.id, message.clarify.runId) : undefined}
                        />
                      </div>
                    ) : message.sender === 'ai' ? (
                      message.id === streamingMessageId && !message.text.trim() ? (
                        <div className="not-prose flex flex-col gap-2" aria-live="polite">
                          {message.partHeader && <PartHeader text={message.partHeader} />}
                          <ReadingProgressView progress={message.progress} />
                          <div className="flex space-x-2" aria-hidden>
                            <div className="w-2 h-2 bg-purple-400 rounded-full animate-bounce" />
                            <div
                              className="w-2 h-2 bg-purple-400 rounded-full animate-bounce"
                              style={{ animationDelay: '0.1s' }}
                            />
                            <div
                              className="w-2 h-2 bg-purple-400 rounded-full animate-bounce"
                              style={{ animationDelay: '0.2s' }}
                            />
                          </div>
                          <p className="text-sm text-gray-200 leading-snug">{askWaitMessage(askElapsedSec)}</p>
                        </div>
                      ) : (
                        <>
                          {message.partHeader && <PartHeader text={message.partHeader} />}
                          <ReadingProgressView progress={message.progress} />
                          <ReactMarkdown remarkPlugins={[remarkGfm]} components={aiMarkdownComponents}>
                            {message.text}
                          </ReactMarkdown>
                        </>
                      )
                    ) : (
                      <p className="leading-relaxed">{message.text}</p>
                    )}
                    <p
                      className={`text-xs mt-2 ${
                        message.sender === 'user' ? 'text-blue-200' : 'text-gray-400'
                      }`}
                    >
                      {message.timestamp}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )
        )}

        {isTyping && !streamingMessageId && (
          <div
            className="flex justify-start w-full"
            data-test-id="chat-main-area-typing-indicator"
            aria-busy="true"
            aria-live="polite"
          >
            <div className="flex items-start space-x-2 w-full max-w-full min-[700px]:w-[97%] min-[700px]:max-w-[97%]">
              <ShriGaneshAvatar className="h-8 w-8" />
              <div
                className={`flex-1 min-w-0 bg-white/10 backdrop-blur-sm border border-white/20 rounded-2xl p-4 ${MOBILE_OVERFLOW_X}`}
              >
                <div className="flex flex-col gap-2">
                  <div className="flex space-x-2 flex-shrink-0" aria-hidden>
                    <div className="w-2 h-2 bg-purple-400 rounded-full animate-bounce" />
                    <div
                      className="w-2 h-2 bg-purple-400 rounded-full animate-bounce"
                      style={{ animationDelay: '0.1s' }}
                    />
                    <div
                      className="w-2 h-2 bg-purple-400 rounded-full animate-bounce"
                      style={{ animationDelay: '0.2s' }}
                    />
                  </div>
                  <p className="text-sm text-gray-200 leading-snug break-words">
                    {askWaitMessage(askElapsedSec)}
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
        {showQuickQuestions && (
          <div className="pb-2" data-test-id="chat-main-area-quick-questions">
            <h3 className="text-white font-medium mb-3 flex items-center">
              <Sparkles className="w-4 h-4 text-purple-400 mr-2" />
              Quick Questions to Get Started:
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {quickQuestions.map((question, index) => (
                <button
                  key={index}
                  type="button"
                  data-test-id="chat-main-area-quick-question-button"
                  onClick={() => setInputText(question)}
                  className="text-left p-3 bg-white/5 hover:bg-white/10 rounded-lg border border-white/10 text-gray-300 hover:text-white transition-all duration-300 text-sm"
                >
                  {question}
                </button>
              ))}
            </div>
          </div>
        )}
        <div ref={endRef} data-test-id="chat-main-area-end" />
        {hasNewBelow && (
          <button
            type="button"
            data-test-id="chat-main-area-new-text"
            onClick={() => {
              endRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' });
              nearBottomRef.current = true;
              setHasNewBelow(false);
            }}
            className="sticky bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-amber-500/90 px-3 py-1 text-xs font-medium text-slate-900 shadow"
          >
            ↓ New text
          </button>
        )}
      </div>


      </div>
      {rightPanel}
      </div>

      <div
        className="shrink-0 bg-black/30 backdrop-blur-md border-t border-white/10 px-3 py-2"
        data-test-id="chat-main-area-input-footer"
      >
        {isListening && (
          <p
            className="text-xs text-purple-300 mb-2 flex items-center gap-1"
            data-test-id="chat-main-area-listening-status"
            aria-live="polite"
          >
            <span className="inline-block w-2 h-2 rounded-full bg-red-500 animate-pulse" aria-hidden />
            Listening...
          </p>
        )}
        {questionLocationStatus === 'asking' && (
          <p role="status" data-test-id="chat-main-area-location-note" className="mb-1.5 px-2 text-center text-xs text-purple-200">
            {QUESTION_LOCATION_ASK_TEXT}
          </p>
        )}
        {inputBlockedCard ? (
          inputBlockedCard
        ) : (
        <>
        {clarifyBanner && onToggleBannerChip && onBannerApply && onBannerIgnore && onBannerSafetyAnswer && (
          <ClarifyBanner
            banner={clarifyBanner}
            selectedChips={selectedBannerChips}
            hasEditedDraft={hasEditedBannerDraft}
            busy={clarifyBusy || reviewBusy}
            onToggleChip={onToggleBannerChip}
            onApply={onBannerApply}
            onIgnore={onBannerIgnore}
            onSafetyAnswer={onBannerSafetyAnswer}
            onOptOutSession={onBannerOptOutSession}
          />
        )}
        {urgencyAck && !clarifyBanner && (
          <p
            role="status"
            aria-live="polite"
            data-test-id="clarify-urgency-ack"
            className="mb-1.5 flex items-center gap-1.5 rounded-lg border border-amber-300/25 bg-amber-400/10 px-3 py-1.5 text-xs text-amber-100"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
            <span>{urgencyAck}</span>
          </p>
        )}
        {clarifySessionOptOut && !clarifyBanner && onRestoreClarifyTips && (
          <div className="mb-1.5 flex items-center">
            <button
              type="button"
              data-test-id="clarify-opt-out-pill"
              onClick={onRestoreClarifyTips}
              className="inline-flex min-h-[28px] max-sm:min-h-[44px] items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs text-slate-300 hover:border-amber-300/40 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 transition-colors"
            >
              <span>Clarify tips off</span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-amber-300 underline underline-offset-2">Turn on</span>
            </button>
          </div>
        )}
        {!clarifyBanner && (
          <details
            ref={tipsRef}
            data-test-id="chat-how-to-ask"
            className="mb-1.5 text-xs text-slate-400"
          >
            <summary className="inline-flex cursor-pointer select-none items-center gap-1 rounded px-1 py-0.5 text-slate-400 hover:text-slate-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-400">
              How to ask for sharper readings
            </summary>
            <div className="mt-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-slate-300">
              <p className="leading-snug">
                Include a topic and timeframe (past, present, or upcoming), or ask a direct chart question like your current dasha.
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {ASK_TIP_EXAMPLES.map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    data-test-id={`chat-tip-example-${ex.id}`}
                    onClick={() => {
                      setInputText(ex.prompt);
                      if (tipsRef.current) tipsRef.current.open = false;
                      inputRef.current?.focus();
                    }}
                    className="rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-left text-[11px] text-slate-200 hover:border-purple-400/50 hover:bg-purple-500/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-400"
                  >
                    <span className="font-semibold text-purple-300">{ex.tag}:</span> {ex.prompt}
                  </button>
                ))}
              </div>
            </div>
          </details>
        )}
        <div className="relative min-w-0" data-test-id="chat-main-area-input-row">
          <textarea
            ref={inputRef}
            data-test-id="chat-main-area-input"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={placeholder ?? INPUT_PLACEHOLDER}
            className="block w-full min-h-[4rem] max-h-60 resize-none overflow-y-auto bg-white/10 border border-white/20 rounded-xl py-2 pl-3 pr-28 sm:pr-24 text-white leading-relaxed placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent transition-colors duration-300"
            rows={2}
            disabled={inputDisabled || reviewBusy}
          />
          <div className="pointer-events-none absolute right-3 top-2 hidden sm:block">
            <Star className="h-4 w-4 text-purple-400" />
          </div>
          {/* on the box's bottom row, below the star */}
          <div className="absolute bottom-2 right-2 flex items-center gap-1">
            {isListening ? (
              <button
                type="button"
                data-test-id="chat-main-area-stop-listening-button"
                onClick={onStopListening}
                aria-label="Stop listening"
                className="flex h-11 w-11 items-center justify-center sm:h-auto sm:w-auto sm:p-1.5 rounded-lg bg-red-500/90 hover:bg-red-500 text-white focus:outline-none focus:ring-2 focus:ring-red-400 transition-all"
              >
                <Square className="w-4 h-4 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                data-test-id="chat-main-area-mic-button"
                onClick={onStartListening}
                disabled={!isSupported || inputDisabled || reviewBusy}
                aria-label={
                  !isSupported
                    ? 'Microphone unavailable'
                    : permissionDenied
                      ? 'Microphone access denied; click to try again'
                      : 'Start voice input'
                }
                title={
                  !isSupported
                    ? 'Voice input not supported in this browser'
                    : permissionDenied
                      ? 'Microphone access denied; click to try again'
                      : 'Start voice input'
                }
                className="flex h-11 w-11 items-center justify-center sm:h-auto sm:w-auto sm:p-1.5 rounded-lg bg-white/10 text-white hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-purple-500 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-300"
              >
                <Mic className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              data-test-id="chat-main-area-send-button"
              onClick={onSend}
              disabled={!inputText.trim() || inputDisabled || reviewBusy || clarifyBanner?.kind === 'safety_gate'}
              aria-label={reviewBusy ? 'Checking question' : 'Send'}
              className="flex h-11 w-11 items-center justify-center sm:h-auto sm:w-auto sm:p-1.5 bg-gradient-to-r from-purple-600 to-pink-600 rounded-lg text-white hover:from-purple-700 hover:to-pink-700 focus:outline-none focus:ring-2 focus:ring-purple-500 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-300"
            >
              {reviewBusy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Send className="w-4 h-4" />}
            </button>
          </div>
        </div>
        </>
        )}

        {/* "Use my location" sits in the header (the page's, or the General Reading modal's), not in this footer */}
        <HeaderSlot>
          <span className="text-xs text-gray-400">
              {questionLocationStatus && (
                <span data-test-id="chat-main-area-question-location">
                  {(questionLocationStatus === 'granted' || questionLocationStatus === 'asking') && (
                    <span data-test-id="chat-main-area-question-location-status">
                      {questionLocationStatus === 'granted' ? 'Using your current location' : 'Checking your location…'}
                    </span>
                  )}
                  {onChangeQuestionLocation && questionLocationStatus !== 'asking' && (
                    <>
                      {questionLocationStatus === 'granted' && ' · '}
                      <button
                        type="button"
                        data-test-id="chat-main-area-question-location-change"
                        onClick={onChangeQuestionLocation}
                        className="rounded text-purple-300 underline underline-offset-2 hover:text-purple-200 focus:outline-none focus:ring-2 focus:ring-purple-500"
                      >
                        {questionLocationStatus === 'granted' ? 'Change' : 'Use my location'}
                      </button>
                    </>
                  )}
                </span>
              )}
          </span>
        </HeaderSlot>
      </div>
    </div>
  );
};

export default ChatMainArea;
