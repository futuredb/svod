export const ALLOWED_AUDIO_MIME_TYPES = [
  "audio/webm",
  "audio/ogg",
  "audio/mp4",
  "audio/mpeg",
] as const;

export function normalizeAudioMimeType(value?: string | null) {
  const baseType = value?.split(";", 1)[0]?.trim().toLowerCase();
  return ALLOWED_AUDIO_MIME_TYPES.includes(baseType as (typeof ALLOWED_AUDIO_MIME_TYPES)[number])
    ? baseType as (typeof ALLOWED_AUDIO_MIME_TYPES)[number]
    : "audio/webm";
}
