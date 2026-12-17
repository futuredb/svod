"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowDown, ChevronLeft, ChevronRight, CircleStop, History, WifiOff, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { HistorySheet } from "@/components/history-sheet";
import { LiveHistorySidebar } from "@/components/live-history-sidebar";
import { ReactiveOrb } from "@/components/reactive-orb";
import { MIN_INSIGHT_DISPLAY_MS } from "@/lib/insight-utils";
import type {
  ConnectionState,
  ContextReadiness,
  Insight,
  LiveFact,
  LiveAnalysisState,
  LiveInsightStats,
  TranscriptTurn,
} from "@/lib/types";

interface LiveScreenProps {
  meetingId: string;
  title: string;
  startedAt: number;
  connectionState: ConnectionState;
  audioLevel: number;
  insights: Insight[];
  facts: LiveFact[];
  turns: TranscriptTurn[];
  partialTranscript: string;
  contextReadiness: ContextReadiness;
  analysisState: LiveAnalysisState;
  insightStats: LiveInsightStats;
  warning: string | null;
  onEnd: () => void;
}

const statusLabels: Record<ConnectionState, string> = {
  idle: "Готовлюсь",
  connecting: "Подключаюсь",
  connected: "Слушаю",
  reconnecting: "Переподключаюсь",
  offline: "Нет сети",
  demo: "Слушаю · Demo",
  error: "Только запись",
};

const insightKindLabels: Record<NonNullable<Insight["kind"]>, string> = {
  question: "Можно спросить сейчас",
  recommendation: "Рекомендация",
  observation: "Обратите внимание",
};

const factKindLabels: Record<LiveFact["kind"], string> = {
  deadline: "Дедлайн",
  decision: "Решение",
  commitment: "Обязательство",
  constraint: "Ограничение",
  risk: "Риск",
};

function formatElapsed(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  return hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`
    : `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

export function LiveScreen({
  meetingId,
  title,
  startedAt,
  connectionState,
  audioLevel,
  insights,
  facts,
  turns,
  partialTranscript,
  contextReadiness,
  analysisState,
  insightStats,
  warning,
  onEnd,
}: LiveScreenProps) {
  const [displayIndex, setDisplayIndex] = useState(-1);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [now, setNow] = useState(startedAt);
  const reducedMotion = useReducedMotion();
  const shownAtRef = useRef(startedAt);
  const previousLengthRef = useRef(0);
  const autoStoppedRef = useRef(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  const elapsed = now - startedAt;
  useEffect(() => {
    if (elapsed >= 90 * 60 * 1000 && !autoStoppedRef.current) {
      autoStoppedRef.current = true;
      onEnd();
    }
  }, [elapsed, onEnd]);

  useEffect(() => {
    const previousLength = previousLengthRef.current;
    previousLengthRef.current = insights.length;
    if (!insights.length || insights.length === previousLength) return;
    if (previousLength === 0) {
      setDisplayIndex(0);
      shownAtRef.current = Date.now();
      return;
    }

    const wasViewingNewest = displayIndex === previousLength - 1;
    if (!wasViewingNewest) return;
    const wait = Math.max(0, MIN_INSIGHT_DISPLAY_MS - (Date.now() - shownAtRef.current));
    const timer = window.setTimeout(() => {
      setDisplayIndex(insights.length - 1);
      shownAtRef.current = Date.now();
    }, wait);
    return () => window.clearTimeout(timer);
  }, [displayIndex, insights.length]);

  const newestIndex = insights.length - 1;
  // Render the first/newest insight immediately. The synchronization effect
  // above preserves the timed history behavior, but the visible content must
  // never depend on that effect having already committed.
  const effectiveDisplayIndex = displayIndex >= 0 && displayIndex <= newestIndex
    ? displayIndex
    : newestIndex;
  const current = effectiveDisplayIndex >= 0 ? insights[effectiveDisplayIndex] : null;
  const latestFact = facts.at(-1) || null;
  const pending = effectiveDisplayIndex >= 0 ? Math.max(0, newestIndex - effectiveDisplayIndex) : 0;

  const older = () => {
    setDisplayIndex(Math.max(0, effectiveDisplayIndex - 1));
    shownAtRef.current = Date.now();
  };
  const newer = () => {
    setDisplayIndex(Math.min(newestIndex, effectiveDisplayIndex + 1));
    shownAtRef.current = Date.now();
  };
  const toNewest = () => {
    setDisplayIndex(newestIndex);
    shownAtRef.current = Date.now();
  };

  const disconnected = ["offline", "reconnecting", "error"].includes(connectionState);
  const selectInsight = (index: number) => {
    setDisplayIndex(index);
    shownAtRef.current = Date.now();
  };
  const readinessLabel = {
    starting: "Слушаю начало разговора",
    understanding: "Уже понимаю тему",
    ready: "Контекста достаточно. Жду действительно полезный момент",
  }[contextReadiness.stage];
  const waitingDescription = insightStats.lastDecision === "degraded"
    ? "Последний анализ не завершился. Новые реплики сохранены — попробую снова со следующим фрагментом."
    : insightStats.attempts > 0
      ? `Проверено смысловых фрагментов: ${insightStats.attempts}. Продолжаю искать конкретную новую мысль.`
      : "Контекст готов. Следующий смысловой фрагмент сразу отправится на анализ.";
  const readyContent = {
    queued: {
      kicker: "Новый фрагмент готов",
      title: "Готовлю новый анализ",
      description: "Собрал новый смысловой фрагмент и скоро сверю его со всей встречей.",
    },
    analyzing: {
      kicker: "CallHelper анализирует",
      title: "Ищу сильную мысль",
      description: "Сверяю новые реплики с контекстом и отбрасываю простые повторы.",
    },
    waiting: {
      kicker: "Контекст собран",
      title: "Анализ работает",
      description: waitingDescription,
    },
    collecting: null,
  }[analysisState];

  return (
    <main className="live-shell" data-meeting-id={meetingId}>
      <LiveHistorySidebar
        title={title}
        insights={insights}
        facts={facts}
        turns={turns}
        partialTranscript={partialTranscript}
        selectedIndex={effectiveDisplayIndex}
        onSelectInsight={selectInsight}
      />
      <header className="live-header">
        <div className="live-status">
          <span className="live-mic-orb" data-state={connectionState}>
            <ReactiveOrb level={audioLevel} state={connectionState} compact minimal />
          </span>
          <div><strong>{statusLabels[connectionState]}</strong><span>{formatElapsed(elapsed)}</span></div>
        </div>
        <p className="live-title">{title}</p>
        <button className="end-button" type="button" onClick={() => setConfirmEnd(true)}><CircleStop size={17} /> Завершить</button>
      </header>

      {elapsed >= 85 * 60 * 1000 && <div className="time-warning">Через {Math.max(1, 90 - Math.floor(elapsed / 60_000))} мин запись завершится автоматически</div>}
      {disconnected && <div className="connection-warning"><WifiOff size={16} /> Локальная запись продолжается. Подсказки вернутся после подключения.</div>}
      {warning && <div className="connection-warning connection-warning--error">{warning}</div>}

      <motion.section
        className="live-stage"
        drag
        dragConstraints={{ left: 0, right: 0, top: 0, bottom: 0 }}
        dragElastic={0.1}
        onDragEnd={(_, info) => {
          if (info.offset.y < -72 || info.velocity.y < -550) setSheetOpen(true);
          else if (info.offset.x > 72 || info.velocity.x > 550) older();
          else if (info.offset.x < -72 || info.velocity.x < -550) newer();
        }}
      >
        <div className={`live-focus ${latestFact ? "live-focus--with-fact" : ""}`}>
          <AnimatePresence initial={false} mode="popLayout">
            {latestFact && (
              <motion.article
                className="live-fact"
                key={latestFact.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
                aria-live="polite"
              >
                <p className="live-fact__kicker">Важно сейчас · {factKindLabels[latestFact.kind]}</p>
                <h2>{latestFact.title}</h2>
                <p>{latestFact.detail}</p>
              </motion.article>
            )}
          </AnimatePresence>

          <AnimatePresence mode="wait">
            {current ? (
              <motion.div
                className="suggestion"
                key={current.id}
                initial={{ opacity: 0, y: 9, filter: "blur(3px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, y: -7, filter: "blur(2px)" }}
                transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
              >
                <p className="suggestion__kicker">{insightKindLabels[current.kind || "question"]}</p>
                <h1>{current.question}</h1>
                <p className="suggestion__why">{current.why}</p>
                {current.sourceUrl && (
                  <a
                    className="suggestion__source"
                    href={current.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    onPointerDown={(event) => event.stopPropagation()}
                  >
                    {current.sourceTitle || "Открыть источник"}
                  </a>
                )}
              </motion.div>
            ) : (
              <motion.div className="suggestion suggestion--waiting" key={readyContent ? analysisState : "collecting"} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <p className="suggestion__kicker">{readyContent?.kicker || "CallHelper слушает"}</p>
                <h1>{readyContent?.title || "Коплю контекст"}</h1>
                {readyContent ? (
                  <div className={`context-active context-active--${analysisState}`} role="status" aria-live="polite">
                    <span /><span /><span />
                  </div>
                ) : (
                  <div
                    className="context-readiness"
                    role="progressbar"
                    aria-label="Готовность контекста встречи"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(contextReadiness.progress * 100)}
                  >
                    <motion.span
                      animate={{ scaleX: contextReadiness.progress }}
                      initial={false}
                      transition={reducedMotion
                        ? { duration: 0 }
                        : { type: "spring", stiffness: 72, damping: 19, mass: 0.7 }}
                    />
                  </div>
                )}
                <p className="suggestion__why">{readyContent?.description || readinessLabel}</p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.section>

      <footer className="live-footer">
        {pending > 0 ? <button className="new-insights" type="button" onClick={toNewest}>К новым · +{pending}</button> : <span className="footer-spacer" />}
        {insights.length > 1 && <div className="suggestion-nav">
          <button type="button" onClick={older} disabled={effectiveDisplayIndex <= 0} aria-label="Более старая подсказка"><ChevronLeft size={22} /></button>
          <span>{insights.length ? `${effectiveDisplayIndex + 1} / ${insights.length}` : "0 / 0"}</span>
          <button type="button" onClick={newer} disabled={effectiveDisplayIndex < 0 || effectiveDisplayIndex >= newestIndex} aria-label="Более новая подсказка"><ChevronRight size={22} /></button>
        </div>}
        <button className="history-trigger" type="button" onClick={() => setSheetOpen(true)} aria-label="История встречи">
          <History size={18} /><span>История</span><ArrowDown size={16} />
        </button>
      </footer>

      {partialTranscript && <p className="partial-caption" aria-live="polite">«{partialTranscript}»</p>}

      <HistorySheet
        open={sheetOpen}
        insights={insights}
        facts={facts}
        turns={turns}
        partialTranscript={partialTranscript}
        onClose={() => setSheetOpen(false)}
        onSelectInsight={selectInsight}
      />

      <AnimatePresence>
        {confirmEnd && (
          <motion.div className="confirm-layer" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.div className="confirm-dialog" initial={{ opacity: 0, scale: 0.96, y: 8 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98 }} role="dialog" aria-modal="true" aria-labelledby="confirm-title">
              <button className="sheet-close" type="button" onClick={() => setConfirmEnd(false)} aria-label="Закрыть"><X size={20} /></button>
              <p className="eyebrow">Завершить встречу</p>
              <h2 id="confirm-title">Перейти к транскрибации?</h2>
              <p>Локальная запись остановится, затем начнётся обработка полного разговора.</p>
              <div className="confirm-actions">
                <button type="button" onClick={() => setConfirmEnd(false)}>Продолжить слушать</button>
                <button className="primary-button" type="button" onClick={onEnd}>Завершить и обработать</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
