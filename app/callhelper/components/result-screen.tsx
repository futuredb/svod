"use client";

import {
  ArrowLeft,
  Check,
  Clipboard,
  Download,
  MessageSquareText,
  Plus,
  Quote,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Target,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";
import { INFERRED_ROLE_OPTIONS, getRoleLabel } from "@/lib/roles";
import type { ActionItem, MeetingResult } from "@/lib/types";

interface ResultScreenProps {
  result: MeetingResult;
  onResultChange: (result: MeetingResult) => void;
  onBack: () => void;
  onNew: () => void;
  onRetryProcessing?: () => void;
}

function formatDuration(milliseconds: number) {
  const minutes = Math.max(1, Math.round(milliseconds / 60_000));
  return minutes >= 60 ? `${Math.floor(minutes / 60)} ч ${minutes % 60} мин` : `${minutes} мин`;
}

function timestamp(seconds: number) {
  const value = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
}

function markdown(result: MeetingResult, transcriptOnly = false) {
  const roleBySpeaker = new Map(result.participants.map((participant) => [participant.speakerId, participant.inferredRole]));
  const transcript = result.segments
    .map((segment) => `[${timestamp(segment.start)}] ${segment.speakerId} · ${roleBySpeaker.get(segment.speakerId) || "Роль не определена"}: ${segment.text}`)
    .join("\n\n");
  if (transcriptOnly) return `# ${result.title} — транскрипция\n\n${transcript}`;

  const bullets = (items: string[]) => items.length ? items.map((item) => `- ${item}`).join("\n") : "- Не зафиксировано";
  const actions = result.summary.actionItems.length
    ? result.summary.actionItems.map((item) => `- ${item.text}${item.ownerRole ? ` — ${item.ownerRole}` : ""}`).join("\n")
    : "- Не зафиксировано";

  return `# ${result.title}\n\n## Коротко\n${bullets(result.summary.overview)}\n\n## Для вашей роли\n${bullets(result.summary.forYourRole)}\n\n## Решения\n${bullets(result.summary.decisions)}\n\n## Действия\n${actions}\n\n## Риски\n${bullets(result.summary.risks)}\n\n## Открытые вопросы\n${bullets(result.summary.openQuestions)}\n\n## Транскрипция\n${transcript}`;
}

export function ResultScreen({ result, onResultChange, onBack, onNew, onRetryProcessing }: ResultScreenProps) {
  const [tab, setTab] = useState<"summary" | "transcript">("summary");
  const [speakerFilter, setSpeakerFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [copied, setCopied] = useState(false);
  const roleBySpeaker = useMemo(
    () => new Map(result.participants.map((participant) => [participant.speakerId, participant.inferredRole])),
    [result.participants],
  );

  const updateRole = (speakerId: string, inferredRole: string) => {
    onResultChange({
      ...result,
      participants: result.participants.map((participant) =>
        participant.speakerId === speakerId ? { ...participant, inferredRole, confidence: 1, evidence: "Исправлено пользователем" } : participant,
      ),
      segments: result.segments.map((segment) =>
        segment.speakerId === speakerId ? { ...segment, inferredRole } : segment,
      ),
      summary: {
        ...result.summary,
        actionItems: result.summary.actionItems.map((item) =>
          item.ownerSpeakerId === speakerId ? { ...item, ownerRole: inferredRole } : item,
        ),
      },
    });
  };

  const copy = async (transcriptOnly = false) => {
    await navigator.clipboard.writeText(markdown(result, transcriptOnly));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1_800);
  };

  const download = () => {
    const blob = new Blob([markdown(result)], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${result.title.replace(/[^\p{L}\p{N}-]+/gu, "-").toLowerCase() || "meeting"}.md`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const availableRoles = [...new Set(result.participants.map((participant) => participant.inferredRole))];
  const filteredSegments = result.segments.filter((segment) => {
    const role = roleBySpeaker.get(segment.speakerId) || "Роль не определена";
    return (speakerFilter === "all" || segment.speakerId === speakerFilter)
      && (roleFilter === "all" || role === roleFilter);
  });
  const groupedActions = [...result.summary.actionItems.reduce((groups, item) => {
    const owner = item.ownerRole || item.ownerSpeakerId || "Владелец не определён";
    groups.set(owner, [...(groups.get(owner) || []), item]);
    return groups;
  }, new Map<string, ActionItem[]>())];

  return (
    <main className="result-shell">
      <header className="result-header">
        <button className="text-button" type="button" onClick={onBack}><ArrowLeft size={18} /> Встречи</button>
        <div className="result-actions">
          <button className="text-button" type="button" onClick={() => copy(tab === "transcript")}><Clipboard size={17} /> {copied ? "Скопировано" : "Копировать"}</button>
          <button className="text-button" type="button" onClick={download}><Download size={17} /> Markdown</button>
          <button className="primary-button primary-button--small" type="button" onClick={onNew}><Plus size={18} /> Новая встреча</button>
        </div>
      </header>

      <section className="result-hero">
        <p className="eyebrow">Итог встречи</p>
        <h1>{result.title}</h1>
        <div className="result-meta">
          <span>{new Intl.DateTimeFormat("ru", { day: "numeric", month: "long", year: "numeric" }).format(result.startedAt)}</span>
          <span>{formatDuration(result.durationMs)}</span>
          <span>Ваша роль: {getRoleLabel(result.userRole, result.customRole)}</span>
          {result.isDraftTranscript && <span className="draft-badge">Черновая транскрипция</span>}
        </div>
        {result.isDraftTranscript && onRetryProcessing && (
          <button className="draft-retry" type="button" onClick={onRetryProcessing}>
            <RotateCcw size={17} /> Повторить финальную транскрибацию
          </button>
        )}
      </section>

      <nav className="result-tabs" aria-label="Результат встречи">
        <button type="button" aria-current={tab === "summary"} onClick={() => setTab("summary")}>Выжимка</button>
        <button type="button" aria-current={tab === "transcript"} onClick={() => setTab("transcript")}>Транскрипт <span>{result.segments.length}</span></button>
      </nav>

      {tab === "summary" ? (
        <div className="result-content">
          <section className="summary-lead">
            <div className="summary-icon"><Sparkles size={21} /></div>
            <div><h2>Коротко</h2>{result.summary.overview.map((item) => <p key={item}>{item}</p>)}</div>
          </section>

          <section className="role-focus">
            <p className="eyebrow"><Target size={15} /> Для вашей роли</p>
            <h2>{getRoleLabel(result.userRole, result.customRole)}</h2>
            <ul>{result.summary.forYourRole.map((item) => <li key={item}>{item}</li>)}</ul>
          </section>

          <div className="summary-columns">
            <SummaryBlock icon={<Check size={19} />} title="Решения" items={result.summary.decisions} empty="Явных решений не зафиксировано" />
            <SummaryBlock icon={<ShieldAlert size={19} />} title="Риски" items={result.summary.risks} empty="Явных рисков не зафиксировано" />
            <SummaryBlock icon={<MessageSquareText size={19} />} title="Открытые вопросы" items={result.summary.openQuestions} empty="Открытых вопросов не осталось" />
            <SummaryBlock icon={<Quote size={19} />} title="Цитаты" items={result.summary.quotes} empty="Ключевые цитаты не выделены" quotes />
          </div>

          <section className="actions-section">
            <div className="section-heading"><div><p className="eyebrow">После встречи</p><h2>Действия</h2></div><Target size={22} /></div>
            {groupedActions.length ? groupedActions.map(([owner, items]) => (
              <div className="action-group" key={owner}>
                <h3>{owner}</h3>
                {items.map((item, index) => (
                  <div className="action-row" key={`${item.text}-${index}`}><span>{String(index + 1).padStart(2, "0")}</span><strong>{item.text}</strong><small>{item.ownerSpeakerId || owner}</small></div>
                ))}
              </div>
            )) : <p className="empty-inline">Конкретных действий не зафиксировано.</p>}
          </section>

          <section className="participants-section">
            <div className="section-heading"><div><p className="eyebrow">Автоматически</p><h2>Участники и роли</h2></div><Users size={22} /></div>
            <div className="participants-list">
              {result.participants.map((participant) => (
                <div className="participant-row" key={participant.speakerId}>
                  <span className="participant-avatar">{participant.speakerId.slice(0, 2).toUpperCase()}</span>
                  <div><strong>{participant.speakerId}</strong><p>{participant.evidence}</p></div>
                  <label><span>{Math.round(participant.confidence * 100)}% уверенности</span><select value={participant.inferredRole} onChange={(event) => updateRole(participant.speakerId, event.target.value)}>{[...new Set([...INFERRED_ROLE_OPTIONS, participant.inferredRole])].map((role) => <option key={role}>{role}</option>)}</select></label>
                </div>
              ))}
            </div>
          </section>
        </div>
      ) : (
        <section className="transcript-page">
          <header>
            <div><p className="eyebrow">Полная запись</p><h2>Транскрипция</h2></div>
            <div className="transcript-filters">
              <label className="speaker-filter"><span>Спикер</span><select value={speakerFilter} onChange={(event) => setSpeakerFilter(event.target.value)}><option value="all">Все участники</option>{result.participants.map((participant) => <option key={participant.speakerId} value={participant.speakerId}>{participant.speakerId} · {participant.inferredRole}</option>)}</select></label>
              <label className="speaker-filter"><span>Роль</span><select value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)}><option value="all">Все роли</option>{availableRoles.map((role) => <option key={role}>{role}</option>)}</select></label>
            </div>
          </header>
          <div className="final-transcript">
            {filteredSegments.map((segment) => (
              <article key={segment.id}>
                <time>{timestamp(segment.start)}</time>
                <div><p className="speaker-line"><strong>{segment.speakerId}</strong><span>{roleBySpeaker.get(segment.speakerId) || "Роль не определена"}</span></p><p>{segment.text}</p></div>
              </article>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}

function SummaryBlock({ icon, title, items, empty, quotes = false }: { icon: React.ReactNode; title: string; items: string[]; empty: string; quotes?: boolean }) {
  return (
    <section className={`summary-block ${quotes ? "summary-block--quotes" : ""}`}>
      <div className="summary-block__heading">{icon}<h2>{title}</h2></div>
      {items.length ? <ul>{items.map((item) => <li key={item}>{quotes ? `«${item.replace(/[«»]/g, "") }»` : item}</li>)}</ul> : <p className="empty-inline">{empty}</p>}
    </section>
  );
}
