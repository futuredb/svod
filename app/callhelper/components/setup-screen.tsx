import {ChevronRight, Clock3, History, RotateCcw, Trash2} from "lucide-react";
import type {StoredMeeting} from "@/lib/types";

interface SetupScreenProps {
  onStart: () => void;
  isStarting: boolean;
  error: string | null;
  meetings: StoredMeeting[];
  recoverable: {meeting: StoredMeeting; chunkCount: number}[];
  onRecover: (meeting: StoredMeeting) => void;
  onOpenResult: (meeting: StoredMeeting) => void;
  onDeleteMeeting: (meetingId: string) => void;
}

function formatDate(value: number) {
  return new Intl.DateTimeFormat("ru", {day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}).format(value);
}

export function SetupScreen({onStart,isStarting,error,meetings,recoverable,onRecover,onOpenResult,onDeleteMeeting}:SetupScreenProps){
  return (
    <main className="setup-shell">
      <section className="recent-section">
        <h1>{isStarting ? "Подключаем микрофон…" : error ? "Запись не началась" : "Встречи проекта"}</h1>
        {error && <p className="form-error" role="alert">{error}</p>}
        {isStarting ? <p role="status">Если браузер запросит доступ к микрофону, разрешите его для начала записи.</p>
          : <button className="primary-button" onClick={onStart}>{error ? "Повторить запуск" : "Записать встречу"}</button>}
      </section>
      {!isStarting && recoverable.length > 0 && (
        <section className="recovery-section" aria-labelledby="recovery-title">
          <div>
            <p className="eyebrow">Запись сохранилась</p>
            <h2 id="recovery-title">Можно продолжить обработку</h2>
          </div>
          <div className="history-list">
            {recoverable.map(({ meeting, chunkCount }) => (
              <div className="history-row history-row--recovery" key={meeting.id}>
                <RotateCcw size={19} />
                <div><strong>{meeting.draft.title}</strong><span>{formatDate(meeting.startedAt)} · {chunkCount} фрагментов</span></div>
                <button type="button" onClick={() => onRecover(meeting)}>Обработать</button>
                <button className="icon-button" type="button" onClick={() => onDeleteMeeting(meeting.id)} aria-label="Удалить запись"><Trash2 size={18} /></button>
              </div>
            ))}
          </div>
        </section>
      )}

      {!isStarting && meetings.some((meeting) => meeting.result) && (
        <section className="recent-section" aria-labelledby="recent-title">
          <div className="section-heading">
            <div><p className="eyebrow">На этом устройстве</p><h2 id="recent-title">Недавние встречи</h2></div>
            <History size={22} />
          </div>
          <div className="history-list">
            {meetings.filter((meeting) => meeting.result).slice(0, 8).map((meeting) => (
              <div className="history-row" key={meeting.id}>
                <Clock3 size={19} />
                <button className="history-row__main" type="button" onClick={() => onOpenResult(meeting)}>
                  <span><strong>{meeting.draft.title}</strong><small>{formatDate(meeting.startedAt)}</small></span>
                  <ChevronRight size={19} />
                </button>
                <button className="icon-button" type="button" onClick={() => onDeleteMeeting(meeting.id)} aria-label="Удалить встречу"><Trash2 size={18} /></button>
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
