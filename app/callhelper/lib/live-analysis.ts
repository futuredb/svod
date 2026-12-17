import { shouldAnalyzeTurn } from "@/lib/insight-utils";
import { meaningfulMeetingMetadata } from "@/lib/meeting-context";
import type { ContextReadiness, MeetingDraft, TranscriptTurn } from "@/lib/types";

export const INSIGHT_REQUEST_MIN_INTERVAL_MS = 12_000;
export const INITIAL_ANALYSIS_WORDS = 40;
export const SEMANTIC_BATCH_WORDS = 40;
export const SEMANTIC_BOUNDARY_WORDS = 24;
export const DEMO_READINESS_MULTIPLIER = 5;
export const FOLLOWUP_PROMPT_BUDGET = {
  transcript: 4_000,
  priorTranscript: 2_000,
  memorySummary: 900,
  memorySignals: 14 * 180,
  documents: 2_000,
  previousInsights: 12 * 140,
  labelsAndJson: 800,
} as const;

const READINESS_WORD_TARGET = 160;
const READINESS_TURN_TARGET = 4;
const READINESS_TERM_TARGET = 24;
const NORMAL_MIN_WORDS = 120;
const NORMAL_MIN_TURNS = 3;

const TERM_STOP_WORDS = new Set([
  "а", "без", "будет", "бы", "был", "была", "были", "быть", "вам", "вас", "вот",
  "все", "для", "его", "еще", "же", "или", "как", "когда", "который", "ли", "мне",
  "можно", "мы", "надо", "нам", "нас", "не", "нет", "но", "ну", "они", "она", "оно",
  "по", "под", "при", "про", "просто", "сейчас", "так", "там", "тогда", "того", "тоже",
  "только", "уже", "хочу", "чтобы", "что", "это", "этого", "этой", "этот", "я",
]);

function normalize(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

/** Realtime transcription deltas are incremental, not full snapshots. */
export function appendTranscriptDelta(current: string, delta: string) {
  return `${current}${delta}`;
}

export function countWords(value: string) {
  return normalize(value).split(/\s+/u).filter(Boolean).length;
}

export function confirmedMeaningfulTurns(turns: TranscriptTurn[]) {
  return turns.filter((turn) => !turn.partial && shouldAnalyzeTurn(turn.text));
}

export function meaningfulTerms(turns: TranscriptTurn[]) {
  const terms = new Set<string>();
  for (const turn of confirmedMeaningfulTurns(turns)) {
    for (const term of turn.text.toLocaleLowerCase("ru").match(/[\p{L}\p{N}][\p{L}\p{N}-]*/gu) || []) {
      if (term.length >= 4 && !TERM_STOP_WORDS.has(term)) terms.add(term);
    }
  }
  return terms;
}

export function meaningfulUnitCount(turns: TranscriptTurn[]) {
  return confirmedMeaningfulTurns(turns).reduce((total, turn) => {
    const words = countWords(turn.text);
    const sentences = turn.text
      .split(/[.!?…]+(?:\s+|$)/u)
      .map((sentence) => sentence.trim())
      .filter((sentence) => countWords(sentence) >= 6).length;
    return total + Math.max(1, sentences, Math.ceil(words / 45));
  }, 0);
}

export function calculateContextReadiness(
  draft: MeetingDraft,
  turns: TranscriptTurn[],
  speechMultiplier = 1,
): ContextReadiness {
  const confirmed = confirmedMeaningfulTurns(turns);
  const wordCount = confirmed.reduce((total, turn) => total + countWords(turn.text), 0);
  const meaningfulTurns = meaningfulUnitCount(confirmed);
  const uniqueTerms = meaningfulTerms(confirmed).size;
  const effectiveWords = wordCount * speechMultiplier;
  const effectiveTurns = meaningfulTurns * speechMultiplier;
  const effectiveTerms = uniqueTerms * Math.sqrt(speechMultiplier);
  const hasConfirmedSpeech = wordCount > 0;
  const meaningfulAgenda = meaningfulMeetingMetadata(draft).agenda;
  const agendaBonus = hasConfirmedSpeech && meaningfulAgenda && countWords(meaningfulAgenda) >= 8 ? 0.05 : 0;
  const materialsBonus = hasConfirmedSpeech && draft.contextFiles?.some((file) => file.context.trim()) ? 0.1 : 0;
  const score = Math.min(1,
    0.7 * Math.min(effectiveWords / READINESS_WORD_TARGET, 1)
    + 0.2 * Math.min(effectiveTurns / READINESS_TURN_TARGET, 1)
    + 0.1 * Math.min(effectiveTerms / READINESS_TERM_TARGET, 1)
    + agendaBonus
    + materialsBonus,
  );
  const ready = score >= 0.85
    && effectiveWords >= NORMAL_MIN_WORDS
    && effectiveTurns >= NORMAL_MIN_TURNS;
  const progress = Math.min(1, score / 0.85);
  return {
    score,
    progress,
    wordCount,
    meaningfulTurns,
    uniqueTerms,
    ready,
    earlyEligible: effectiveWords >= INITIAL_ANALYSIS_WORDS,
    stage: ready ? "ready" : progress >= 0.48 ? "understanding" : "starting",
  };
}

export function turnsAfterCursor(turns: TranscriptTurn[], lastProcessedTurnId = "") {
  const confirmed = confirmedMeaningfulTurns(turns);
  if (!lastProcessedTurnId) return confirmed;
  const cursor = confirmed.findIndex((turn) => turn.id === lastProcessedTurnId);
  return cursor < 0 ? confirmed : confirmed.slice(cursor + 1);
}

export function recentContextBeforeCursor(
  turns: TranscriptTurn[],
  lastProcessedTurnId: string,
  maxChars: number = FOLLOWUP_PROMPT_BUDGET.priorTranscript,
) {
  if (!lastProcessedTurnId || maxChars <= 0) return [];
  const confirmed = confirmedMeaningfulTurns(turns);
  const cursor = confirmed.findIndex((turn) => turn.id === lastProcessedTurnId);
  if (cursor < 0) return [];

  const selected: TranscriptTurn[] = [];
  let used = 0;
  for (let index = cursor; index >= 0; index -= 1) {
    const turn = confirmed[index];
    const remaining = maxChars - used;
    if (remaining <= 0) break;
    if (turn.text.length > remaining) {
      if (!selected.length) selected.unshift({ ...turn, text: turn.text.slice(-remaining) });
      break;
    }
    selected.unshift(turn);
    used += turn.text.length;
  }
  return selected;
}

export function hasSemanticBoundary(turns: TranscriptTurn[]) {
  const confirmed = confirmedMeaningfulTurns(turns);
  if (!confirmed.length) return false;
  const latest = confirmed.at(-1)?.text.trim() || "";
  return /\?\s*$/u.test(latest)
    || /(?:^|[.!?]\s+)(?:итак|итого|резюмируя|теперь|дальше|перейд[её]м|отдельно|с другой стороны)(?:\s|[,.:;—-])/iu.test(latest)
    || /(?:^|\s)(?:решили|договорились|зафиксировали|главное противоречие|ключевой риск)(?:\s|[,.:;—-]|$)/iu.test(latest);
}

export function semanticBatchReason(
  turns: TranscriptTurn[],
  hasMemory: boolean,
  speechMultiplier = 1,
): "initial" | "size" | "boundary" | null {
  const confirmed = confirmedMeaningfulTurns(turns);
  const words = confirmed.reduce((total, turn) => total + countWords(turn.text), 0) * speechMultiplier;
  if (!hasMemory) {
    return words >= INITIAL_ANALYSIS_WORDS
      || (words >= SEMANTIC_BOUNDARY_WORDS && hasSemanticBoundary(confirmed))
      ? "initial"
      : null;
  }
  if (words >= SEMANTIC_BATCH_WORDS) return "size";
  if (words >= SEMANTIC_BOUNDARY_WORDS && hasSemanticBoundary(confirmed)) return "boundary";
  return null;
}
