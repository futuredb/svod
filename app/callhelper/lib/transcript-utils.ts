import { meaningfulMeetingMetadata } from "@/lib/meeting-context";
import type { MeetingDraft } from "@/lib/types";

const PROMPT_ECHO_MARKERS = [
  "офлайн рабочая встреча",
  "язык преимущественно русский",
  "возможны английские продуктовые",
  "тема:",
  "повестка:",
  "термины распознавания:",
  "контекст встречи:",
];

function comparable(value: string) {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase("ru")
    .replace(/[^\p{L}\p{N}+#]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isMetadataEcho(text: string, metadataValue: string) {
  const candidate = comparable(text);
  const metadata = comparable(metadataValue);
  if (!candidate || !metadata) return false;
  if (candidate === metadata) return true;

  const candidateWords = candidate.split(" ");
  const metadataWords = metadata.split(" ");
  if (metadataWords.length === 1) {
    return candidateWords.length <= 3 && candidateWords.every((word) => word === metadataWords[0]);
  }
  if (candidateWords.length > metadataWords.length + 2) return false;

  const candidateSet = new Set(candidateWords);
  const metadataSet = new Set(metadataWords);
  const metadataCoverage = [...metadataSet].filter((word) => candidateSet.has(word)).length / metadataSet.size;
  const candidateCoverage = [...candidateSet].filter((word) => metadataSet.has(word)).length / candidateSet.size;
  return metadataCoverage >= 0.8 && candidateCoverage >= 0.8;
}

export function isTranscriptionPromptEcho(text: string, draft?: MeetingDraft) {
  const normalized = comparable(text);
  const matches = PROMPT_ECHO_MARKERS.filter((marker) => normalized.includes(comparable(marker))).length;
  const markerEcho = matches >= 2
    || normalized.startsWith("офлайн рабочая встреча")
    || normalized.startsWith("термины распознавания")
    || normalized.startsWith("контекст встречи");
  if (markerEcho || !draft) return markerEcho;

  const metadata = meaningfulMeetingMetadata(draft);
  return [metadata.title, metadata.agenda]
    .filter((value): value is string => Boolean(value))
    .some((value) => isMetadataEcho(text, value));
}
