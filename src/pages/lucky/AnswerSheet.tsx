/**
 * Wireframes 8 & 10: Docked answer panel above the AskBar.
 * Shows the plain respectful answer first, one focused MuhurtaCard (at most 5 rows),
 * optional "Remember this", collapsible "Why?" rule provenance, "Open day", and pre-tap quota confirmation.
 */
import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { saveBeginning, type AskReply, type MuhurtaCard } from '../../lib/panchangApi';
import { Marker, TimePill } from './panchangParts';

export interface AnswerSheetReply extends AskReply {
  q: string;
  timedOut?: boolean;
}

export interface AnswerSheetProps {
  asking: boolean;
  reply: AnswerSheetReply | null;
  onClose: () => void;
  onShow: (s: NonNullable<AskReply['show']>) => void;
  onChat: () => void;
  onConfirmQuota: () => void;
}

const closeBtn = 'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-transparent text-white/60 hover:text-white transition-colors';

export default function AnswerSheet({ asking, reply, onClose, onShow, onChat, onConfirmQuota }: AnswerSheetProps) {
  const [whyOpen, setWhyOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [remembered, setRemembered] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    setWhyOpen(false);
    setSaving(false);
    setRemembered(false);
    setSaveError(null);
  }, [reply]);

  if (!asking && !reply) return null;

  const remember = async () => {
    if (!reply?.rememberOffer || saving || remembered) return;
    setSaving(true);
    setSaveError(null);
    try {
      await saveBeginning(reply.rememberOffer);
      setRemembered(true);
      window.dispatchEvent(new CustomEvent('happy:beginning-saved'));
    } catch {
      setSaveError('That window could not be saved right now.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="mb-3 rounded-2xl border border-white/10 glass p-4 shadow-xl"
      role="status"
      aria-live="polite"
      data-testid="ask-reply"
    >
      {asking && !reply ? (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-medium text-white/80">Consulting the Panchang…</p>
          <button type="button" aria-label="Close the answer" onClick={onClose} className={closeBtn}>
            <X size={18} aria-hidden />
          </button>
        </div>
      ) : reply ? (
        <div className="space-y-3">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="truncate text-sm text-white/60">You: {reply.q}</p>
              {reply.timedOut && (
                <p className="text-xs text-amber-200" data-testid="ask-fallback-note">
                  The full reply reached the 10-second limit, so a rule-based Panchang answer is shown.
                </p>
              )}
              <p className="max-h-36 overflow-y-auto leading-relaxed text-white">{reply.say}</p>
            </div>
            <button type="button" aria-label="Close the answer" onClick={onClose} className={closeBtn}>
              <X size={18} aria-hidden />
            </button>
          </div>

          {reply.confirmQuotaRequired && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/40 bg-amber-500/10 px-3.5 py-2.5" data-testid="quota-confirm-box">
              <p className="text-sm text-amber-100">
                {reply.quotaNotice?.line ?? 'This question uses 1 of your monthly questions.'}
              </p>
              <button
                type="button"
                onClick={onConfirmQuota}
                className="min-h-[44px] rounded-full bg-amber-500 px-4 text-sm font-semibold text-black"
              >
                Use 1 question
              </button>
            </div>
          )}

          {!reply.confirmQuotaRequired && reply.quotaNotice?.line && (reply.tier === 'ai' || reply.quotaNotice.uses === 1) && (
            <p className="inline-flex rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-white/60" data-testid="quota-notice-badge">
              {reply.quotaNotice.line}
            </p>
          )}

          {reply.card && <CardView card={reply.card} />}

          {(reply.rememberOffer || reply.show || reply.handoff || (reply.why && reply.why.length > 0)) && (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {reply.rememberOffer && (
                remembered ? (
                  <span className="inline-flex min-h-[44px] items-center rounded-full border border-emerald-400/40 bg-emerald-500/10 px-4 text-sm font-medium text-emerald-300" data-testid="remembered-badge">
                    Remembered for Aaj
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void remember()}
                    className="min-h-[44px] rounded-full border border-amber-400 bg-amber-500/15 px-4 text-sm font-medium text-amber-200 disabled:opacity-50"
                  >
                    {saving ? 'Remembering…' : 'Remember this'}
                  </button>
                )
              )}

              {reply.show && (
                <button
                  type="button"
                  onClick={() => onShow(reply.show!)}
                  className="min-h-[44px] rounded-full border border-white/15 bg-white/5 px-4 text-sm font-medium text-white/90 hover:bg-white/10"
                >
                  Open day
                </button>
              )}

              {reply.handoff && (
                <button
                  type="button"
                  onClick={onChat}
                  className="min-h-[44px] px-2 text-sm font-medium text-amber-300 underline underline-offset-4"
                >
                  Open the full reading
                </button>
              )}

              {reply.why && reply.why.length > 0 && (
                <button
                  type="button"
                  aria-expanded={whyOpen}
                  onClick={() => setWhyOpen((v) => !v)}
                  className="ml-auto inline-flex min-h-[44px] items-center gap-1 px-2 text-sm font-medium text-amber-300 underline underline-offset-4"
                >
                  Why?
                  {whyOpen ? <ChevronUp size={16} aria-hidden /> : <ChevronDown size={16} aria-hidden />}
                </button>
              )}
            </div>
          )}

          {saveError && (
            <p role="alert" className="text-sm text-red-300">
              {saveError}
            </p>
          )}

          {whyOpen && reply.why && reply.why.length > 0 && (
            <ul className="space-y-2 border-t border-white/10 pt-3 text-sm" data-testid="ask-why-list">
              {reply.why.map((w, i) => (
                <li key={`${w.name}-${i}`} className="space-y-0.5">
                  <p className="font-medium text-white/90">{w.name}</p>
                  <p className="text-white/70">{w.detail}</p>
                  <p className="text-xs text-white/50">{w.source}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}

function CardView({ card }: { card: MuhurtaCard }) {
  const rows = card.rows.slice(0, 5);
  return (
    <section
      className="rounded-xl border border-white/10 bg-white/5 p-3.5"
      data-testid="muhurta-card"
      data-card-kind={card.kind}
      aria-label={card.title}
    >
      <div className="mb-2">
        <h3 className="font-semibold text-white">{card.title}</h3>
        {card.subtitle && <p className="text-sm text-white/60">{card.subtitle}</p>}
      </div>
      {rows.length > 0 && (
        <ul className="divide-y divide-white/10">
          {rows.map((r, i) => (
            <li key={`${r.label}-${i}`} className="flex flex-wrap items-start justify-between gap-2 py-2 first:pt-0 last:pb-0">
              <div className="flex min-w-0 flex-1 items-start gap-2.5">
                <Marker shubh={r.shubh} />
                <div className="min-w-0">
                  <p className="font-medium text-white/90">{r.label}</p>
                  {r.detail && <p className="text-xs text-white/60">{r.detail}</p>}
                </div>
              </div>
              <TimePill shubh={r.shubh}>{r.timeText}</TimePill>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
