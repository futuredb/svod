import {projectBase} from '../scope';
"use client";

import { upload } from "@vercel/blob/client";
import { FileText, LoaderCircle, Paperclip, X } from "lucide-react";
import { useRef, useState } from "react";
import {
  CONTEXT_FILE_ACCEPT,
  MAX_CONTEXT_FILES,
  MAX_CONTEXT_FILE_SIZE,
  contextBlobPath,
  contextFileMimeType,
  formatFileSize,
} from "@/lib/context-files";
import type { MeetingContextFile } from "@/lib/types";

interface ContextFileFieldProps {
  files: MeetingContextFile[];
  onChange: (files: MeetingContextFile[]) => void;
}

interface ContextSession {
  contextId: string;
  contextToken: string;
}

async function responseJson<T>(response: Response) {
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || "Не удалось обработать документ");
  return data;
}

export function ContextFileField({ files, onChange }: ContextFileFieldProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const sessionRef = useRef<ContextSession | null>(null);
  const [loadingName, setLoadingName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const ensureSession = async () => {
    if (sessionRef.current) return sessionRef.current;
    const contextId = crypto.randomUUID();
    const response = await fetch(projectBase+"/api/context/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contextId }),
    });
    const data = await responseJson<{ contextToken: string }>(response);
    sessionRef.current = { contextId, contextToken: data.contextToken };
    return sessionRef.current;
  };

  const extractFile = async (file: File, fileId: string) => {
    const session = await ensureSession();
    const mimeType = contextFileMimeType(file.name, file.type);
    const normalizedFile = file.type === mimeType
      ? file
      : new File([file], file.name, { type: mimeType });
    const basePayload = {
      contextId: session.contextId,
      contextToken: session.contextToken,
      fileId,
      fileName: file.name,
      fileSize: file.size,
      fileType: mimeType,
    };

    const uploaded = await upload(
      contextBlobPath(session.contextId, fileId, file.name),
      normalizedFile,
      {
        access: "private",
        handleUploadUrl: projectBase+"/api/context/upload",
        clientPayload: JSON.stringify({
          ...basePayload,
          fileName: file.name,
        }),
        contentType: mimeType,
      },
    );
    const response = await fetch(projectBase+"/api/context/extract", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...basePayload, blobUrl: uploaded.url }),
    });

    const data = await responseJson<{ context: string }>(response);
    return data.context;
  };

  const selectFiles = async (selected: FileList | null) => {
    if (!selected?.length || loadingName) return;
    setError(null);
    let next = [...files];
    const available = Math.max(0, MAX_CONTEXT_FILES - next.length);
    const incoming = [...selected].slice(0, available);
    if (!available) {
      setError(`Можно прикрепить не больше ${MAX_CONTEXT_FILES} файлов`);
      return;
    }

    for (const file of incoming) {
      const mimeType = contextFileMimeType(file.name, file.type);
      if (!mimeType) {
        setError(`Формат «${file.name}» пока не поддерживается`);
        continue;
      }
      if (file.size > MAX_CONTEXT_FILE_SIZE) {
        setError(`«${file.name}» больше 20 МБ`);
        continue;
      }
      if (next.some((item) => item.name === file.name && item.size === file.size)) continue;

      setLoadingName(file.name);
      try {
        const id = crypto.randomUUID();
        const context = await extractFile(file, id);
        next = [...next, { id, name: file.name.slice(0, 120), size: file.size, context }];
        onChange(next);
      } catch (nextError) {
        setError(nextError instanceof Error ? nextError.message : `Не удалось прочитать «${file.name}»`);
      } finally {
        setLoadingName("");
      }
    }
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <section className="context-field" aria-labelledby="context-field-title">
      <div className="context-field__heading">
        <div>
          <span id="context-field-title">Материалы встречи <em>необязательно</em></span>
          <p>ИИ заранее прочитает документы и будет учитывать их во время разговора.</p>
        </div>
        <label className="context-add" aria-disabled={Boolean(loadingName) || files.length >= MAX_CONTEXT_FILES}>
          {loadingName ? <LoaderCircle className="context-spinner" size={17} /> : <Paperclip size={17} />}
          <span>{loadingName ? "Читаю…" : "Прикрепить"}</span>
          <input
            ref={inputRef}
            type="file"
            accept={CONTEXT_FILE_ACCEPT}
            multiple
            disabled={Boolean(loadingName) || files.length >= MAX_CONTEXT_FILES}
            onChange={(event) => void selectFiles(event.target.files)}
          />
        </label>
      </div>

      {(files.length > 0 || loadingName) && (
        <div className="context-file-list" aria-live="polite">
          {files.map((file) => (
            <div className="context-file" key={file.id}>
              <FileText size={17} />
              <span><strong>{file.name}</strong><small>{formatFileSize(file.size)} · контекст готов</small></span>
              <button
                type="button"
                onClick={() => onChange(files.filter((item) => item.id !== file.id))}
                aria-label={`Убрать ${file.name}`}
              >
                <X size={16} />
              </button>
            </div>
          ))}
          {loadingName && (
            <div className="context-file context-file--loading">
              <LoaderCircle className="context-spinner" size={17} />
              <span><strong>{loadingName}</strong><small>Извлекаю важный контекст…</small></span>
            </div>
          )}
        </div>
      )}
      {error && <p className="context-field__error" role="alert">{error}</p>}
      <small className="context-field__note">PDF, Word, PowerPoint, Excel и текст · до 20 МБ · максимум 5 файлов</small>
    </section>
  );
}
