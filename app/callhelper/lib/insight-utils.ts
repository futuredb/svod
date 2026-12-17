import type { Insight, InsightQuality, LiveFact } from "@/lib/types";

export const MIN_INSIGHT_DISPLAY_MS = 8_000;
export const MIN_PUBLISHED_INSIGHT_INTERVAL_MS = 20_000;
export const PENDING_INSIGHT_TTL_MS = 90_000;

const STOP_WORDS = new Set([
  "будет", "нужно", "можно", "этого", "этой", "который", "какой", "какая",
  "какие", "сейчас", "тогда", "чтобы", "свою", "себя", "прямо", "именно",
  "кто", "эту", "этот", "перед",
]);

function canonicalWord(word: string) {
  if (/^(ответствен|владел|назнач|возьм)/.test(word)) return "owner";
  if (/^(когда|срок|дедлайн|времен)/.test(word)) return "deadline";
  if (/^(критери|метрик|успех|результат)/.test(word)) return "metric";
  if (/^(огранич|риск|проблем)/.test(word)) return "risk";
  if (/^(аудитор|пользоват)/.test(word)) return "audience";
  if (/^(решен|выбор|альтернатив)/.test(word)) return "decision";
  if (/^(голос|voice)/.test(word)) return "voice";
  if (/^(виньет|сценар)/.test(word)) return "scenario";
  if (/^(пилот|эксперимент|тестир|провер)/.test(word)) return "experiment";
  if (/^(прототип|макет|эмулят|fake|фейк)/.test(word)) return "prototype";
  if (/^(терминал|эквайр)/.test(word)) return "terminal";
  if (/^(оверле|overlay|слой)/.test(word)) return "overlay";
  if (/^(дашборд|интерфейс|ui$)/.test(word)) return "interface";
  if (/^(агрегир|обезлич|аноним)/.test(word)) return "anonymized";
  if (/^(подтверж|кнопк)/.test(word)) return "confirmation";
  if (/^(релиз|запуск|выкат)/.test(word)) return "launch";
  if (/^(онборд|onboard|активац)/.test(word)) return "onboarding";
  if (/^(доступ|прав|permission)/.test(word)) return "access-control";
  if (/^задач/.test(word)) return "task";
  return word.length > 6 ? word.slice(0, 6) : word;
}

function words(value: string) {
  return new Set(
    value
      .toLocaleLowerCase("ru")
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter((word) => word.length > 2 && !STOP_WORDS.has(word))
      .map(canonicalWord),
  );
}

export function insightQualityScore(quality: InsightQuality) {
  return (quality.specificity + quality.novelty + quality.usefulness) / 3;
}

export function passesInsightQuality(quality: InsightQuality, early: boolean) {
  if (early) {
    return quality.specificity >= 0.85
      && quality.novelty >= 0.85
      && quality.usefulness >= 0.85
      && insightQualityScore(quality) >= 0.9;
  }
  return quality.specificity >= 0.57
    && quality.novelty >= 0.57
    && quality.usefulness >= 0.57
    && insightQualityScore(quality) >= 0.69;
}

function semanticTopics(value: string) {
  const normalized = value.toLocaleLowerCase("ru");
  const topics = new Set<string>();
  const rules: [RegExp, string][] = [
    [/ответствен|владел|назнач|возьм/, "owner"],
    [/релиз|запуск|выпуск|выкат/, "launch"],
    [/когда|срок|дедлайн|времен/, "deadline"],
    [/критери|метрик|успех|результат/, "metric"],
    [/огранич|риск|проблем|сбой/, "risk"],
    [/аудитор|пользоват|клиент/, "audience"],
    [/решен|выбор|альтернатив/, "decision"],
    [/объ.м|scope|границ|войти в/, "scope"],
    [/голос|voice/, "voice"],
    [/виньет|сценар|бриф/, "scenario"],
    [/пилот|эксперимент|a\/?b|рандомиз|тестир|протестир/, "experiment"],
    [/сегмент|когорт/, "segment"],
    [/прототип|макет|эмулят|fake|фейк/, "prototype"],
    [/терминал|эквайр/, "terminal"],
    [/оверле|overlay|голосов\w*\s+слой/, "overlay"],
    [/дашборд|интерфейс|\bui\b/, "interface"],
    [/агрегир|обезлич|аноним|сыры\w*\s+данн/, "anonymized-data"],
    [/подтверж|однослов|кнопк/, "confirmation"],
    [/рол(?:ей|и|ями)?\s+доступ\w*|прав(?:а|ами)?\s+доступ\w*|access control|permission/, "access-control"],
    [/онборд|onboard|активац/, "onboarding"],
    [/read[- ]?only|только\s+чтени|режим\w*\s+чтени/, "read-only"],
    [/еженедель|ритуал/, "recurring-ritual"],
    [/отч[её]т|report/, "report"],
  ];
  for (const [pattern, topic] of rules) {
    if (pattern.test(normalized)) topics.add(topic);
  }
  if (
    topics.has("terminal")
    && (topics.has("prototype") || topics.has("voice") || topics.has("overlay"))
  ) {
    topics.add("terminal-interaction-prototype");
  }
  if (topics.has("interface") && topics.has("anonymized-data")) {
    topics.add("private-data-interface");
  }
  if (topics.has("voice") && topics.has("confirmation")) {
    topics.add("voice-confirmation");
  }
  return topics;
}

export function similarity(left: string, right: string) {
  const a = words(left);
  const b = words(right);
  if (!a.size && !b.size) return 1;
  const intersection = [...a].filter((word) => b.has(word)).length;
  const union = new Set([...a, ...b]).size;
  const jaccard = union ? intersection / union : 0;
  const containment = Math.min(a.size, b.size) ? intersection / Math.min(a.size, b.size) : 0;
  return Math.max(jaccard, containment * 0.86);
}

interface AddedValueCandidate extends Pick<Insight, "question" | "why" | "evidenceQuote"> {
  addedValue: string;
  alreadyStated: boolean;
}

const ECHO_FRAME_PATTERN = /^(?:да|верно|соглас\w*|действительно|точно|стоит|можно|было бы|хорошая идея|полезно|важно)(?:\s|[,.:;!?—-]|$)/iu;
const ACTION_ECHO_FRAME_PATTERN = /^(?:сдела(?:ть|йте)|добав(?:ить|ьте)|использова(?:ть|йте)|провес(?:ти|дите)|запус(?:тить|тите)|вынес(?:ти|ите)|перенес(?:ти|ите)|сверну(?:ть|ите)|показыва(?:ть|йте)|зафиксирова(?:ть|йте)|подготови(?:ть|ьте))(?:\s|[,.:;!?—-]|$)/iu;
const ANALYTICAL_VALUE_PATTERN = /(?:если.+(?:то|иначе)|иначе|из-за|поэтому|вместо|завис|противореч|компромисс|trade[- ]?off|альтернатив|параллел|одноврем|сравн.+(?:с|между)|до того как|при условии|не ответит|не позволит|привед|блокир|меняет решение)/iu;
const VAGUE_VALUE_PATTERN = /^(?:это )?(?:добавляет конкретик|помогает лучше понять|развивает мысль|уточняет идею|делает обсуждение|предлагает следующий шаг|важно для обсуждения)/iu;
const INCOMPLETE_END_PATTERN = /(?:[,;:/—-]|(?:^|\s)(?:а|и|или|но|что|чтобы|если|когда|потому|поскольку|который|которая|которые|как|в|во|на|для|с|со|из|к|ко|по|о|об|от|до|при|через|между))$/iu;

export function isInsightComplete(candidate: Pick<Insight, "question" | "why">) {
  return [
    [candidate.question.trim(), 160],
    [candidate.why.trim(), 140],
  ].every(([value, limit]) => {
    const text = String(value);
    if (!text || text.length > Number(limit) || INCOMPLETE_END_PATTERN.test(text)) return false;
    // A response that consumes the whole schema budget without punctuation is
    // usually a sentence cut by the model to satisfy maxLength.
    return text.length < Number(limit) - 2 || /[.!?…»)]$/u.test(text);
  });
}

export function isSurfaceLevelEcho(candidate: AddedValueCandidate, transcriptContext: string) {
  if (candidate.alreadyStated) return true;
  const segments = transcriptContext
    .split(/\n+|(?<=[.!?…])\s+/u)
    .map((segment) => segment.replace(/^\[[^\]]+\]\s*/u, "").trim())
    .filter((segment) => segment.length >= 8);
  const evidence = candidate.evidenceQuote?.trim() || "";
  const questionEcho = segments.reduce(
    (maximum, segment) => Math.max(maximum, similarity(candidate.question, segment)),
    0,
  );
  const valueComparison = evidence ? [evidence, ...segments] : segments;
  const valueEcho = valueComparison.reduce(
    (maximum, segment) => Math.max(maximum, similarity(candidate.addedValue, segment)),
    0,
  );
  const contextWords = words(transcriptContext);
  const candidateWords = words(`${candidate.question} ${candidate.why} ${candidate.addedValue}`);
  const primaryCandidateWords = words(`${candidate.question} ${candidate.why}`);
  const novelWords = [...candidateWords].filter((word) => !contextWords.has(word));
  const contextCoverage = primaryCandidateWords.size
    ? [...primaryCandidateWords].filter((word) => contextWords.has(word)).length / primaryCandidateWords.size
    : 1;
  const candidateTopics = semanticTopics(`${candidate.question} ${candidate.why} ${candidate.addedValue}`);
  const contextTopics = semanticTopics(transcriptContext);
  const repeatsOnlyKnownTopics = candidateTopics.size >= 2
    && [...candidateTopics].every((topic) => contextTopics.has(topic));
  const hasAnalyticalValue = ANALYTICAL_VALUE_PATTERN.test(
    `${candidate.question} ${candidate.why} ${candidate.addedValue}`,
  );
  if (valueEcho >= 0.72) return true;
  if (questionEcho >= 0.62 && !hasAnalyticalValue) return true;
  if (questionEcho >= 0.78 && novelWords.length < 3 && !hasAnalyticalValue) return true;
  if (ECHO_FRAME_PATTERN.test(candidate.question.trim()) && questionEcho >= 0.42) return true;
  if (ACTION_ECHO_FRAME_PATTERN.test(candidate.question.trim()) && questionEcho >= 0.3 && !hasAnalyticalValue) return true;
  if (VAGUE_VALUE_PATTERN.test(candidate.addedValue.trim())) return true;
  if (repeatsOnlyKnownTopics && !hasAnalyticalValue) return true;
  if (contextCoverage >= 0.72 && !hasAnalyticalValue) return true;
  return novelWords.length < 2 && !hasAnalyticalValue;
}

export function isDuplicateInsight(candidate: Pick<Insight, "question">, existing: Insight[]) {
  return isDuplicateInsightText(candidate.question, existing.map((item) => item.question));
}

export function isDuplicateInsightText(candidate: string, existing: string[]) {
  const candidateTopics = semanticTopics(candidate);
  const mechanismPatterns = [
    /(?=.*(?:пилот|ручн|feature[- ]?flag))(?=.*(?:рол\S*|прав\S*)\s+доступ)/iu,
    /(?=.*(?:параллел|одноврем))(?=.*(?:онборд|onboard|активац))(?=.*(?:пилот|эксперимент|a\/?b))/iu,
    /(?=.*(?:назнач|ответствен|владел))(?=.*(?:запуск|релиз))/iu,
  ];
  return existing.some((item) => {
    if (similarity(candidate, item) >= 0.62) return true;
    if (mechanismPatterns.some((pattern) => pattern.test(candidate) && pattern.test(item))) return true;
    const itemTopics = semanticTopics(item);
    const sharedTopics = [...candidateTopics].filter((topic) => itemTopics.has(topic));
    if (sharedTopics.length >= 3) return true;

    const candidateWords = words(candidate);
    const itemWords = words(item);
    const sharedWords = [...candidateWords].filter((word) => itemWords.has(word));
    const distinctiveShared = sharedWords.filter((word) => ![
      "decision", "risk", "metric", "task", "experiment", "prototype",
    ].includes(word));
    return sharedWords.includes("experiment") && distinctiveShared.length >= 1;
  });
}

function concreteMarkers(value: string) {
  return new Set(value.toLocaleLowerCase("ru").match(/\d+(?:[.:/-]\d+)*|понедельник\w*|вторник\w*|сред\w*|четверг\w*|пятниц\w*|суббот\w*|воскресень\w*|январ\w*|феврал\w*|март\w*|апрел\w*|ма[йяею]\w*|июн\w*|июл\w*|август\w*|сентябр\w*|октябр\w*|ноябр\w*|декабр\w*/giu) || []);
}

export function isDuplicateLiveFact(
  candidate: Pick<LiveFact, "title" | "detail">,
  existing: Pick<LiveFact, "title" | "detail">[],
) {
  const candidateText = `${candidate.title} ${candidate.detail}`;
  const candidateMarkers = concreteMarkers(candidateText);
  return existing.some((item) => {
    const itemText = `${item.title} ${item.detail}`;
    const itemMarkers = concreteMarkers(itemText);
    if (
      (candidateMarkers.size || itemMarkers.size)
      && (candidateMarkers.size !== itemMarkers.size
        || [...candidateMarkers].some((marker) => !itemMarkers.has(marker)))
    ) return false;
    return similarity(candidateText, itemText) >= (candidateMarkers.size ? 0.4 : 0.66);
  });
}

export function isEvidenceGrounded(evidence: string | null, recentTranscript: string) {
  if (!evidence?.trim()) return false;
  const normalizedEvidence = evidence.toLocaleLowerCase("ru").replace(/\s+/g, " ").trim();
  const normalizedTranscript = recentTranscript.toLocaleLowerCase("ru").replace(/\s+/g, " ").trim();
  if (normalizedTranscript.includes(normalizedEvidence)) return true;

  const evidenceWords = words(normalizedEvidence);
  const transcriptWords = words(normalizedTranscript);
  if (!evidenceWords.size) return false;
  const overlap = [...evidenceWords].filter((word) => transcriptWords.has(word)).length;
  return overlap / evidenceWords.size >= 0.7;
}

export function hasUnsupportedConcreteDetail(text: string, recentTranscript: string) {
  const markerPattern = /(?:\d+(?:[.,:]\d+)?|понедельник\w*|вторник\w*|сред\w*|четверг\w*|пятниц\w*|суббот\w*|воскресень\w*|январ\w*|феврал\w*|март\w*|апрел\w*|ма[йяею]\w*|июн\w*|июл\w*|август\w*|сентябр\w*|октябр\w*|ноябр\w*|декабр\w*)/giu;
  const transcript = recentTranscript.toLocaleLowerCase("ru");
  const markers = text.toLocaleLowerCase("ru").match(markerPattern) || [];
  return markers.some((marker) => !transcript.includes(marker));
}

const PROJECT_HYGIENE_PATTERN = /(?:кто\s+(?:будет\s+)?(?:владельц|отвеча|ответствен)|назнач(?:ьте|ить)\s+(?:владельц|ответствен)|ка(?:кой|кие|кая)\s+(?:срок|дедлайн|метрик|риск|аудитор)|когда\s+(?:срок|дедлайн|релиз)|зафиксиру(?:йте|ем)\s+(?:срок|метрик|владельц))/iu;
const PROJECT_HYGIENE_WORDS = new Set([
  "owner", "deadline", "metric", "risk", "audience", "кто", "какой", "какие", "какая",
  "назнач", "зафикс", "отвеча", "владел", "ответс", "срок", "дедлайн", "метрик", "риск",
  "аудито", "нужно", "будет", "этого", "проект", "задача", "встреч",
]);

function contextualWords(value: string) {
  return [...words(value)].filter((word) => !PROJECT_HYGIENE_WORDS.has(word));
}

export function isGenericProjectHygiene(
  candidate: Pick<Insight, "question" | "why" | "evidenceQuote">,
  recentTranscript: string,
) {
  if (!PROJECT_HYGIENE_PATTERN.test(`${candidate.question} ${candidate.why}`)) return false;
  const transcriptWords = words(`${candidate.evidenceQuote || ""} ${recentTranscript}`);
  const anchored = new Set(
    contextualWords(`${candidate.question} ${candidate.why}`)
      .filter((word) => transcriptWords.has(word)),
  );
  return anchored.size < 2;
}

export function isExceptionalEarlyInsight(
  insight: Pick<Insight, "priority" | "category" | "why">,
) {
  if (insight.priority !== "high" || !["risk", "decision", "clarify"].includes(insight.category)) {
    return false;
  }
  return /(?:иначе|из-за|поэтому|привед|сорв|блокир|потер|не позволит|риску|меняет|влияет|зависит|противореч)/iu.test(insight.why);
}

export function choosePendingInsight(current: Insight | null, candidate: Insight, now = Date.now()) {
  const active = freshPendingInsight(current, now);
  if (!active) return candidate;
  return (candidate.qualityScore || 0) > (active.qualityScore || 0) ? candidate : active;
}

export function freshPendingInsight(candidate: Insight | null, now = Date.now()) {
  return candidate && now - candidate.createdAt <= PENDING_INSIGHT_TTL_MS ? candidate : null;
}

export function canPublishInsight(lastPublishedAt: number, now = Date.now()) {
  return !lastPublishedAt || now - lastPublishedAt >= MIN_PUBLISHED_INSIGHT_INTERVAL_MS;
}

export function shouldAnalyzeTurn(text: string) {
  const normalized = text.trim();
  if (normalized.length < 12) return false;
  const filler = /^(да|нет|угу|ага|понятно|хорошо|окей|ладно)[.!?\s]*$/i;
  return !filler.test(normalized);
}
