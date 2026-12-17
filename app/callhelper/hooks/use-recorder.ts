"use client";

import { useCallback, useRef, useState } from "react";
import { saveAudioChunk } from "@/lib/db";

const PREFERRED_MIME_TYPES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/ogg;codecs=opus",
];

function supportedMimeType() {
  if (typeof MediaRecorder === "undefined") return "";
  return PREFERRED_MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type)) || "";
}

export function useRecorder() {
  const recorderRef = useRef<MediaRecorder | null>(null);
  const meetingIdRef = useRef("");
  const sequenceRef = useRef(0);
  const writesRef = useRef<Promise<void>[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startRecording = useCallback((stream: MediaStream, meetingId: string) => {
    if (typeof MediaRecorder === "undefined") {
      throw new Error("Этот браузер не поддерживает запись встречи");
    }

    const mimeType = supportedMimeType();
    const recorder = new MediaRecorder(stream, {
      ...(mimeType ? { mimeType } : {}),
      audioBitsPerSecond: 32_000,
    });
    meetingIdRef.current = meetingId;
    sequenceRef.current = 0;
    writesRef.current = [];
    setError(null);

    recorder.ondataavailable = (event) => {
      if (!event.data.size) return;
      const write = saveAudioChunk({
        meetingId: meetingIdRef.current,
        sequence: sequenceRef.current++,
        createdAt: Date.now(),
        mimeType: recorder.mimeType || mimeType || "audio/webm",
        blob: event.data,
      }).catch((cause) => {
        setError(cause instanceof Error ? cause.message : "Не удалось сохранить часть записи");
        throw cause;
      });
      writesRef.current.push(write);
    };

    recorder.onerror = () => setError("Запись остановилась из-за ошибки браузера");
    recorder.start(10_000);
    recorderRef.current = recorder;
    setIsRecording(true);
  }, []);

  const stopRecording = useCallback(async () => {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === "inactive") {
      await Promise.allSettled(writesRef.current);
      setIsRecording(false);
      return;
    }

    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        resolve();
      };
      const timeout = window.setTimeout(finish, 3_000);
      recorder.addEventListener("stop", finish, { once: true });
      // Flush the last sub-10-second fragment before stopping. Some mobile
      // Chromium builds occasionally omit the stop event when a WebRTC peer
      // sharing the track has just closed, so the timeout preserves recovery.
      try {
        if (recorder.state === "recording") recorder.requestData();
        recorder.stop();
      } catch {
        finish();
      }
    });
    await Promise.all(writesRef.current);
    recorderRef.current = null;
    setIsRecording(false);
  }, []);

  return { isRecording, error, startRecording, stopRecording };
}
