"use client";

import { AnimatePresence, motion } from "motion/react";
import { BookmarkCheck, Check, MessageSquareText } from "lucide-react";
import { useState } from "react";
import type { Insight, LiveFact, TranscriptTurn } from "@/lib/types";

interface LiveHistorySidebarProps {
  title: string;
  insights: Insight[];
  facts: LiveFact[];
  turns: TranscriptTurn[];
  partialTranscript: string;
  selectedIndex: number;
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

export function LiveHistorySidebar({
  title,
  insights,
  facts,
  turns,
  partialTranscript,
  selectedIndex,
  onSelectInsight,
}: LiveHistorySidebarProps) {
  const [tab, setTab] = useState<"facts" | "insights" | "transcript">("insights");

  return (
    <aside className="live-sidebar" aria-label="История встречи">
      <header className="live-sidebar__header">
        <p>{title}</p>
        <div className="live-sidebar__tabs" role="tablist" aria-label="История встречи">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "facts"}
            onClick={() => setTab("facts")}
          >
            Важное <span>{facts.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "insights"}
            onClick={() => setTab("insights")}
          >
            Подсказки <span>{insights.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "transcript"}
            onClick={() => setTab("transcript")}
          >
            Транскрипт <span>{turns.length}</span>
          </button>
        </div>
      </header>

      <div className="live-sidebar__content">
        {tab === "facts" ? (
          facts.length ? (
            <div className="live-sidebar__list">
              <AnimatePresence initial={false}>
                {[...facts].reverse().map((fact) => (
                  <motion.article
                    className="live-sidebar__fact"
                    key={fact.id}
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.22 }}
                  >
                    <div className="live-sidebar__meta">
                      <span>{factLabels[fact.kind]}</span>
                      <time>{new Intl.DateTimeFormat("ru", { hour: "2-digit", minute: "2-digit" }).format(fact.createdAt)}</time>
                    </div>
                    <strong>{fact.title}</strong>
                    <p>{fact.detail}</p>
                  </motion.article>
                ))}
              </AnimatePresence>
            </div>
          ) : (
            <div className="live-sidebar__empty">
              <BookmarkCheck size={24} />
              <strong>Пока нечего фиксировать</strong>
              <p>Здесь сразу появятся явно названные дедлайны, решения и обязательства.</p>
            </div>
          )
        ) : tab === "insights" ? (
          insights.length ? (
            <div className="live-sidebar__list">
              <AnimatePresence initial={false}>
                {[...insights].reverse().map((insight, reverseIndex) => {
                  const index = insights.length - 1 - reverseIndex;
                  const selected = index === selectedIndex;
                  return (
                    <motion.button
                      className="live-sidebar__item"
                      data-selected={selected || undefined}
                      type="button"
                      key={insight.id}
                      onClick={() => onSelectInsight(index)}
                      aria-current={selected ? "true" : undefined}
                      initial={{ opacity: 0, y: -8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.22 }}
                    >
                      <div className="live-sidebar__meta">
                        <span>{kindLabels[insight.kind || "question"]} · {categoryLabels[insight.category]}</span>
                        <time>{new Intl.DateTimeFormat("ru", { hour: "2-digit", minute: "2-digit" }).format(insight.createdAt)}</time>
                      </div>
                      <strong>{insight.question}</strong>
                      <p>{insight.why}</p>
                      {insight.sourceTitle && <small>Источник: {insight.sourceTitle}</small>}
                    </motion.button>
                  );
                })}
              </AnimatePresence>
            </div>
          ) : (
            <div className="live-sidebar__empty">
              <MessageSquareText size={24} />
              <strong>Пока без подсказок</strong>
              <p>CallHelper намеренно копит контекст, пропускает повторы и покажет только новую полезную мысль.</p>
            </div>
          )
        ) : (
          <div className="live-sidebar__transcript" aria-live="polite">
            {turns.map((turn) => (
              <p key={turn.id}>
                <Check size={14} />
                <span>{turn.speakerId && <strong className="transcript-speaker">{turn.speakerId}</strong>}{turn.text}</span>
              </p>
            ))}
            {partialTranscript && (
              <p className="live-sidebar__partial"><span className="typing-dot" /><span>{partialTranscript}</span></p>
            )}
            {!turns.length && !partialTranscript && (
              <div className="live-sidebar__empty">
                <MessageSquareText size={24} />
                <strong>Пока тихо</strong>
                <p>Подтверждённый текст появится после первой реплики.</p>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
