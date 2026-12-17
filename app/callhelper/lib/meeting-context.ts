import type { MeetingDraft } from "@/lib/types";

const PLACEHOLDER_PHRASES = new Set([
  "test",
  "testing",
  "тест",
  "тест тест",
  "demo",
  "демо",
  "123",
  "12345",
  "qwerty",
  "asdf",
  "без названия",
  "новая встреча",
  "рабочая встреча",
  "встреча команды",
  "тестовая встреча",
  "meeting",
  "call",
  "созвон",
  "звонок",
  "встреча",
  "митинг",
]);

const NON_CONTEXT_WORDS = new Set([
  "call", "demo", "meeting", "test", "testing", "без", "будем", "будет", "встреча",
  "встречи", "демо", "для", "звонок", "как", "команды", "митинг", "новая", "обсудим",
  "обсудить", "повестка", "поговорим", "поговорить", "про", "рабочая", "сегодня", "созвон",
  "тест", "тестовая", "тестовый", "что", "это",
]);

const DOMAIN_WORDS = new Set([
  "api", "backend", "frontend", "gpt", "ios", "kpi", "llm", "mvp", "okr", "pwa",
  "sql", "ui", "ux", "vad", "webrtc",
]);

function normalize(value: string) {
  return value.normalize("NFKC").replace(/\s+/g, " ").trim();
}

function normalizedKey(value: string) {
  return normalize(value)
    .toLocaleLowerCase("ru")
    .replace(/[.!?,:;_—–-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(value: string) {
  return (normalize(value).match(/[\p{L}\p{N}][\p{L}\p{N}+#._-]{1,39}/gu) || [])
    .map((token) => token.replace(/[._-]+$/gu, ""))
    .filter(Boolean);
}

function isKeyboardMash(token: string) {
  if (/^(?:qwerty|asdf|zxcv|йцукен|фыва|ячсм)/iu.test(token)) return true;
  if (/^(.)\1{3,}$/iu.test(token)) return true;
  if (/^[A-ZА-ЯЁ]{2,10}$/u.test(token)) return false;
  return /^[a-z]{5,}$/u.test(token) && !/[aeiouy]/u.test(token);
}

function isUsefulToken(token: string) {
  const lower = token.toLocaleLowerCase("ru").replace(/^[-_.]+|[-_.]+$/gu, "");
  if (!lower || /^\d+$/u.test(lower) || NON_CONTEXT_WORDS.has(lower)) return false;
  if (isKeyboardMash(token)) return false;
  return lower.length >= 3 || /^[A-ZА-ЯЁ]{2,10}$/u.test(token);
}

export function isMeaningfulMeetingText(value: string) {
  const cleaned = normalize(value);
  if (!cleaned) return false;
  const key = normalizedKey(cleaned);
  if (!key || PLACEHOLDER_PHRASES.has(key)) return false;
  if (/^встреча\s*[·•—–-]\s*\d/iu.test(cleaned)) return false;
  if (!/[\p{L}]/u.test(cleaned)) return false;
  const tokens = tokenize(cleaned);
  if (!tokens.length || tokens.every((token) => !isUsefulToken(token))) return false;
  const normalizedTokens = tokens.map((token) => token.toLocaleLowerCase("ru"));
  return new Set(normalizedTokens).size > 1 || !isKeyboardMash(tokens[0]);
}

export function meaningfulMeetingMetadata(draft: MeetingDraft) {
  const title = normalize(draft.title);
  const agenda = normalize(draft.agenda);
  return {
    title: isMeaningfulMeetingText(title) ? title : null,
    agenda: isMeaningfulMeetingText(agenda) ? agenda : null,
  };
}

function documentTerm(token: string) {
  const lower = token.toLocaleLowerCase("ru");
  if (!isUsefulToken(token)) return false;
  return DOMAIN_WORDS.has(lower)
    || /^[A-ZА-ЯЁ]{2,10}$/u.test(token)
    || /[a-zа-яё][A-ZА-ЯЁ]/u.test(token)
    || /[\d+#._-]/u.test(token);
}

export function buildTranscriptionKeywords(draft: MeetingDraft, maxKeywords = 18) {
  const metadata = meaningfulMeetingMetadata(draft);
  const candidates: string[] = [];
  for (const value of [metadata.title, metadata.agenda]) {
    if (!value) continue;
    // The recognizer only needs literal vocabulary hints. Feeding every word
    // from a title makes ordinary phrases look like audio and causes prompt
    // echoes such as the meeting title appearing in the transcript.
    candidates.push(...tokenize(value).filter(documentTerm));
  }
  for (const file of draft.contextFiles || []) {
    const nameWithoutExtension = file.name.replace(/\.[^.]+$/u, "");
    candidates.push(...tokenize(nameWithoutExtension).filter(isUsefulToken));
    candidates.push(...tokenize(file.context).filter(documentTerm));
  }

  const unique = new Map<string, string>();
  for (const candidate of candidates) {
    const key = candidate.toLocaleLowerCase("ru");
    if (!unique.has(key)) unique.set(key, candidate);
    if (unique.size >= maxKeywords) break;
  }
  return [...unique.values()];
}

export function automaticMeetingTitle(timestamp = Date.now()) {
  const formatted = new Intl.DateTimeFormat("ru", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(timestamp);
  return `Встреча · ${formatted}`;
}

export function withAutomaticMeetingTitle(draft: MeetingDraft, timestamp = Date.now()): MeetingDraft {
  return {
    ...draft,
    title: normalize(draft.title) || automaticMeetingTitle(timestamp),
    agenda: normalize(draft.agenda),
  };
}
