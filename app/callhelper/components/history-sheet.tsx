"use client";

import { AnimatePresence, motion } from "motion/react";
import { BookmarkCheck, Check, MessageSquareText, Quote, X } from "lucide-react";
import { useState } from "react";
import type { Insight, LiveFact, TranscriptTurn } from "@/lib/types";

interface HistorySheetProps {
  open: boolean;
  insights: Insight[];
  facts: LiveFact[];
  turns: TranscriptTurn[];
  partialTranscript: string;
  onClose: () => void;
  onSelectInsight: (index: number) => void;
}

const categoryLabels: Record<Insight["category"], string> = {
  clarify: "Уточнить",
  risk: "Риск",
  decision: "Решение",
  metric: "Метрика",
  "next-step": "Следующий шаг",
  idea: "Идея",
  context: "Контекст",
};

const kindLabels: Record<NonNullable<Insight["kind"]>, string> = {
  question: "Вопрос",
  recommendation: "Рекомендация",
  observation: "Наблюдение",
};

const factLabels: Record<LiveFact["kind"], string> = {
  deadline: "Дедлайн",
  decision: "Решение",
  commitment: "Обязательство",
  constraint: "Ограничение",
  risk: "Риск",
};

export function HistorySheet({
  open,
  insights,
  facts,
  turns,
  partialTranscript,
  onClose,
  onSelectInsight,
}: HistorySheetProps) {
  const [tab, setTab] = useState<"facts" | "insights" | "transcript">("insights");

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="sheet-layer" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <button className="sheet-backdrop" type="button" onClick={onClose} aria-label="Закрыть историю" />
          <motion.section
            className="history-sheet"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 30, stiffness: 320 }}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.35 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 90 || info.velocity.y > 600) onClose();
            }}
            aria-modal="true"
            role="dialog"
            aria-label="История встречи"
          >
            <div className="sheet-handle" aria-hidden="true" />
            <header className="sheet-header">
              <div className="sheet-tabs" role="tablist" aria-label="Содержимое истории">
                <button type="button" role="tab" aria-selected={tab === "facts"} onClick={() => setTab("facts")}>Важное <span>{facts.length}</span></button>
                <button type="button" role="tab" aria-selected={tab === "insights"} onClick={() => setTab("insights")}>Подсказки <span>{insights.length}</span></button>
                <button type="button" role="tab" aria-selected={tab === "transcript"} onClick={() => setTab("transcript")}>Транскрипт <span>{turns.length}</span></button>
              </div>
              <button className="sheet-close" type="button" onClick={onClose} aria-label="Закрыть"><X size={21} /></button>
            </header>

            <div className="sheet-content">
              {tab === "facts" ? (
                facts.length ? (
                  <div className="fact-list">
                    {[...facts].reverse().map((fact) => (
                      <article className="fact-list__item" key={fact.id}>
                        <div className="insight-list__meta">
                          <span>{factLabels[fact.kind]}</span>
                          <time>{new Intl.DateTimeFormat("ru", { hour: "2-digit", minute: "2-digit" }).format(fact.createdAt)}</time>
                        </div>
                        <strong>{fact.title}</strong>
                        <p>{fact.detail}</p>
                        <blockquote><Quote size={14} />{fact.evidenceQuote}</blockquote>
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="empty-history"><BookmarkCheck size={28} /><strong>Пока нечего фиксировать</strong><p>Дедлайны, решения и обязательства появятся здесь сразу после того, как их явно произнесут.</p></div>
                )
              ) : tab === "insights" ? (
                insights.length ? (
                  <div className="insight-list">
                    {[...insights].reverse().map((insight, reverseIndex) => {
                      const index = insights.length - 1 - reverseIndex;
                      return (
                        <button
                          className="insight-list__item"
                          type="button"
                          key={insight.id}
                          onClick={() => { onSelectInsight(index); onClose(); }}
                        >
                          <div className="insight-list__meta">
                            <span>{kindLabels[insight.kind || "question"]} · {categoryLabels[insight.category]}</span>
                            <time>{new Intl.DateTimeFormat("ru", { hour: "2-digit", minute: "2-digit" }).format(insight.createdAt)}</time>
                          </div>
                          <strong>{insight.question}</strong>
                          <p>{insight.why}</p>
                          {insight.sourceTitle && <small className="insight-list__source">Источник: {insight.sourceTitle}</small>}
                          {insight.evidenceQuote && <blockquote><Quote size={14} />{insight.evidenceQuote}</blockquote>}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="empty-history"><MessageSquareText size={28} /><strong>Пока коплю контекст</strong><p>CallHelper пропускает пересказы и общие советы — здесь появятся только новые сильные мысли.</p></div>
                )
              ) : (
                <div className="transcript-list" aria-live="polite">
                  {turns.map((turn) => (
                    <p key={turn.id}>
                      <Check size={15} />
                      <span>{turn.speakerId && <strong className="transcript-speaker">{turn.speakerId}</strong>}{turn.text}</span>
                    </p>
                  ))}
                  {partialTranscript && <p className="transcript-list__partial"><span className="typing-dot" /> <span>{partialTranscript}</span></p>}
                  {!turns.length && !partialTranscript && <div className="empty-history"><MessageSquareText size={28} /><strong>Пока тихо</strong><p>Подтверждённый текст появится после первой реплики.</p></div>}
                </div>
              )}
            </div>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
