"use client";

import { Check, CloudUpload, FileAudio, RotateCcw, Sparkles } from "lucide-react";
import { motion } from "motion/react";
import { ReactiveOrb } from "@/components/reactive-orb";
import type { ProcessingStage } from "@/lib/types";

interface ProcessingScreenProps {
  title: string;
  stage: ProcessingStage;
  error: string | null;
  onRetry: () => void;
  onBack: () => void;
}

const stages: { id: ProcessingStage; label: string; description: string; icon: typeof Check }[] = [
  { id: "saving", label: "Сохраняю запись", description: "Собираю локальные фрагменты", icon: FileAudio },
  { id: "uploading", label: "Загружаю аудио", description: "Во временное приватное хранилище", icon: CloudUpload },
  { id: "transcribing", label: "Распознаю спикеров", description: "Строю полную транскрипцию", icon: RotateCcw },
  { id: "analyzing", label: "Готовлю выжимку", description: "Решения, действия, риски и роли", icon: Sparkles },
];

export function ProcessingScreen({ title, stage, error, onRetry, onBack }: ProcessingScreenProps) {
  const currentIndex = stages.findIndex((item) => item.id === stage);

  return (
    <main className="processing-shell">
      <div className="processing-visual"><ReactiveOrb level={0.18} state="processing" /></div>
      <section className="processing-panel">
        <p className="eyebrow">{error ? "Обработка остановилась" : "Встреча завершена"}</p>
        <h1>{error ? "Запись осталась на устройстве" : "Собираю результат"}</h1>
        <p className="processing-title">{title}</p>

        {error ? (
          <div className="processing-error" role="alert">
            <strong>Не получилось завершить обработку</strong>
            <p>{error}</p>
            <div className="confirm-actions">
              <button type="button" onClick={onBack}>На главный экран</button>
              <button className="primary-button" type="button" onClick={onRetry}><RotateCcw size={18} /> Повторить</button>
            </div>
          </div>
        ) : (
          <ol className="processing-steps">
            {stages.map((item, index) => {
              const Icon = item.icon;
              const status = index < currentIndex ? "done" : index === currentIndex ? "active" : "pending";
              return (
                <motion.li
                  key={item.id}
                  className={`processing-step processing-step--${status}`}
                  initial={{ opacity: 0, x: 8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: index * 0.06 }}
                >
                  <span className="processing-step__icon">{status === "done" ? <Check size={18} /> : <Icon size={18} />}</span>
                  <span><strong>{item.label}</strong><small>{item.description}</small></span>
                  {status === "active" && <span className="processing-pulse" />}
                </motion.li>
              );
            })}
          </ol>
        )}

        {!error && <p className="processing-hint">Не закрывайте приложение. Для длинной встречи обработка может занять несколько минут.</p>}
      </section>
    </main>
  );
}
