import type { MeetingContextFile } from "@/lib/types";

export const MAX_CONTEXT_FILES = 5;
export const MAX_CONTEXT_FILE_SIZE = 20 * 1024 * 1024;
export const MAX_CONTEXT_CHARS_PER_FILE = 8_000;
export const MAX_MEETING_CONTEXT_CHARS = 18_000;

const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export const CONTEXT_FILE_ACCEPT = Object.keys(MIME_BY_EXTENSION)
  .map((extension) => `.${extension}`)
  .join(",");

export const ALLOWED_CONTEXT_MIME_TYPES = new Set(Object.values(MIME_BY_EXTENSION));

export function safeContextFileName(value: string) {
  const cleaned = value
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}._ -]+/gu, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  return cleaned || "document.txt";
}

export function contextFileMimeType(name: string, provided = "") {
  const normalizedProvided = provided.split(";", 1)[0].toLocaleLowerCase();
  if (ALLOWED_CONTEXT_MIME_TYPES.has(normalizedProvided)) return normalizedProvided;
  const extension = name.split(".").pop()?.toLocaleLowerCase() || "";
  return MIME_BY_EXTENSION[extension] || "";
}

export function contextBlobPath(contextId: string, fileId: string, name: string) {
  return `contexts/${contextId}/${fileId}-${safeContextFileName(name)}`;
}

export function formatContextFiles(files: MeetingContextFile[] | undefined) {
  if (!files?.length) return "";
  const perFileLimit = Math.floor(MAX_MEETING_CONTEXT_CHARS / files.length);
  return files
    .map((file) => `### ${file.name}\n${file.context.trim().slice(0, perFileLimit)}`)
    .join("\n\n")
    .slice(0, MAX_MEETING_CONTEXT_CHARS);
}

const SEARCH_STOP_WORDS = new Set([
  "будет", "были", "встречи", "для", "как", "который", "можно", "нужно", "просто",
  "сейчас", "так", "только", "уже", "чтобы", "что", "этого", "этой", "это",
]);

function searchTerms(value: string) {
  return new Set((value.toLocaleLowerCase("ru").match(/[\p{L}\p{N}-]+/gu) || [])
    .filter((term) => term.length >= 4 && !SEARCH_STOP_WORDS.has(term)));
}

export function selectRelevantContext(
  files: MeetingContextFile[] | undefined,
  query: string,
  maxChars = 2_000,
) {
  if (!files?.length) return "";
  const queryTerms = searchTerms(query);
  const fragments = files.flatMap((file) => file.context
    .split(/\n{2,}|(?<=[.!?])\s+/u)
    .map((text) => text.trim())
    .filter(Boolean)
    .map((text, index) => {
      const terms = searchTerms(text);
      const overlap = [...terms].filter((term) => queryTerms.has(term)).length;
      return { file: file.name, text, index, overlap };
    }))
    .sort((left, right) => right.overlap - left.overlap || left.index - right.index);

  const selected: string[] = [];
  let used = 0;
  for (const fragment of fragments) {
    if (selected.length && fragment.overlap === 0) break;
    const line = `[${fragment.file}] ${fragment.text}`;
    if (used + line.length > maxChars) continue;
    selected.push(line);
    used += line.length;
  }
  return selected.join("\n").slice(0, maxChars);
}

export function formatFileSize(value: number) {
  if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} КБ`;
  return `${(value / (1024 * 1024)).toFixed(1)} МБ`;
}
