import {projectBase} from '../scope';
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DEMO_TURNS } from "@/lib/demo";
import { appendTranscriptDelta } from "@/lib/live-analysis";
import { realtimeCommitReason } from "@/lib/realtime-chunking";
import { isTranscriptionPromptEcho } from "@/lib/transcript-utils";
import type {
  ConnectionState,
  MeetingDraft,
  RealtimeSessionResponse,
  TranscriptTurn,
} from "@/lib/types";

interface StartOptions {
  meetingId: string;
  draft: MeetingDraft;
  stream: MediaStream;
  onTurn: (turn: TranscriptTurn) => void;
  onPartial: (text: string) => void;
  onMeetingToken: (token: string) => void;
  onSession?: (session: RealtimeSessionResponse) => void;
}

export function useRealtimeTranscription() {
  const [connectionState, setConnectionState] = useState<ConnectionState>("idle");
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const timersRef = useRef<number[]>([]);
  const optionsRef = useRef<StartOptions | null>(null);
  const partialsRef = useRef(new Map<string, string>());
  const itemOrderRef = useRef(new Map<string, number>());
  const itemTimingRef = useRef(new Map<string, { startMs?: number; endMs?: number }>());
  const activeSpeechStartRef = useRef<number | undefined>(undefined);
  const pendingSpeechTimingRef = useRef<{ startMs?: number; endMs?: number } | null>(null);
  const nextItemOrderRef = useRef(0);
  const speakerLabelsRef = useRef(new Map<string, string>());
  const stoppedRef = useRef(true);
  const reconnectTimerRef = useRef<number | null>(null);
  const manualCommitTimerRef = useRef<number | null>(null);
  const manualCommitPendingRef = useRef(false);
  const manualSegmentStartedAtRef = useRef(0);
  const connectRef = useRef<(options: StartOptions, reconnecting?: boolean) => Promise<void>>(async () => undefined);

  const visiblePartial = useCallback((draft: MeetingDraft) => {
    const partials = [...partialsRef.current.values()];
    for (let index = partials.length - 1; index >= 0; index -= 1) {
      if (!isTranscriptionPromptEcho(partials[index], draft)) return partials[index];
    }
    return "";
  }, []);

  const closePeer = useCallback(() => {
    if (manualCommitTimerRef.current !== null) window.clearTimeout(manualCommitTimerRef.current);
    manualCommitTimerRef.current = null;
    manualCommitPendingRef.current = false;
    manualSegmentStartedAtRef.current = 0;
    peerRef.current?.close();
    peerRef.current = null;
    partialsRef.current.clear();
    itemTimingRef.current.clear();
    activeSpeechStartRef.current = undefined;
    pendingSpeechTimingRef.current = null;
    speakerLabelsRef.current.clear();
  }, []);

  const clearTimers = useCallback(() => {
    for (const timer of timersRef.current) window.clearTimeout(timer);
    timersRef.current = [];
    if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
    reconnectTimerRef.current = null;
  }, []);

  const connect = useCallback(
    async (options: StartOptions, reconnecting = false) => {
      closePeer();
      if (stoppedRef.current) return;
      if (reconnecting) options.onPartial("");
      setConnectionState(reconnecting ? "reconnecting" : "connecting");

      const tokenResponse = await fetch(projectBase+"/api/realtime/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ meetingId: options.meetingId, draft: options.draft }),
      });
      if (!tokenResponse.ok) throw new Error("Не удалось создать сессию распознавания");
      const session = (await tokenResponse.json()) as RealtimeSessionResponse;
      options.onSession?.(session);
      options.onMeetingToken(session.meetingToken);

      if (session.demo || !session.value) {
        setConnectionState("demo");
        if (!reconnecting) {
          DEMO_TURNS.forEach((text, index) => {
            const timer = window.setTimeout(() => {
              if (stoppedRef.current) return;
              options.onPartial(text.slice(0, Math.max(12, Math.round(text.length * 0.62))));
              const completion = window.setTimeout(() => {
                options.onPartial("");
                options.onTurn({
                  id: `demo-turn-${index}`,
                  text,
                  createdAt: Date.now(),
                });
              }, 850);
              timersRef.current.push(completion);
            }, 2_800 + index * 6_200);
            timersRef.current.push(timer);
          });
        }
        return;
      }

      const peer = new RTCPeerConnection();
      peerRef.current = peer;
      const track = options.stream.getAudioTracks()[0];
      if (!track) throw new Error("Микрофон не передаёт аудио");
      peer.addTrack(track, options.stream);

      const dataChannel = peer.createDataChannel("oai-events");
      const latestBufferedPartial = () => [...partialsRef.current.values()].at(-1)?.trim() || "";
      const scheduleManualCommit = () => {
        if (!session.manualCommit || manualCommitTimerRef.current !== null) return;
        manualCommitTimerRef.current = window.setTimeout(() => {
          manualCommitTimerRef.current = null;
          if (
            stoppedRef.current
            || peerRef.current !== peer
            || dataChannel.readyState !== "open"
            || manualCommitPendingRef.current
          ) return;

          const partial = latestBufferedPartial();
          if (!partial) return;
          const startedAt = manualSegmentStartedAtRef.current || Date.now();
          manualSegmentStartedAtRef.current = startedAt;
          const reason = realtimeCommitReason(partial, Date.now() - startedAt);
          if (!reason) {
            scheduleManualCommit();
            return;
          }

          manualCommitPendingRef.current = true;
          manualSegmentStartedAtRef.current = Date.now();
          dataChannel.send(JSON.stringify({ type: "input_audio_buffer.commit" }));
        }, 1_000);
      };
      dataChannel.addEventListener("open", () => {
        setConnectionState("connected");
        scheduleManualCommit();
      });
      dataChannel.addEventListener("message", (message) => {
        try {
          const event = JSON.parse(message.data) as {
            type?: string;
            item_id?: string;
            delta?: string;
            transcript?: string;
            id?: string;
            text?: string;
            speaker?: string;
            start?: number;
            end?: number;
            audio_start_ms?: number;
            audio_end_ms?: number;
            error?: { message?: string };
          };
          if (event.type === "input_audio_buffer.committed" && event.item_id) {
            if (!itemOrderRef.current.has(event.item_id)) {
              itemOrderRef.current.set(event.item_id, nextItemOrderRef.current);
              nextItemOrderRef.current += 1;
            }
            if (pendingSpeechTimingRef.current) {
              itemTimingRef.current.set(event.item_id, pendingSpeechTimingRef.current);
              pendingSpeechTimingRef.current = null;
            }
          }
          if (event.type === "input_audio_buffer.speech_started") {
            activeSpeechStartRef.current = event.audio_start_ms;
          }
          if (event.type === "input_audio_buffer.speech_stopped") {
            pendingSpeechTimingRef.current = {
              startMs: activeSpeechStartRef.current,
              endMs: event.audio_end_ms,
            };
            activeSpeechStartRef.current = undefined;
          }
          if (event.type === "conversation.item.input_audio_transcription.delta") {
            const itemId = event.item_id || "active";
            const partial = appendTranscriptDelta(
              partialsRef.current.get(itemId) || "",
              event.delta || "",
            );
            partialsRef.current.set(itemId, partial);
            if (!manualSegmentStartedAtRef.current) manualSegmentStartedAtRef.current = Date.now();
            const reason = realtimeCommitReason(
              partial,
              Date.now() - manualSegmentStartedAtRef.current,
            );
            if (
              session.manualCommit
              && reason
              && !manualCommitPendingRef.current
              && dataChannel.readyState === "open"
            ) {
              if (manualCommitTimerRef.current !== null) {
                window.clearTimeout(manualCommitTimerRef.current);
                manualCommitTimerRef.current = null;
              }
              manualCommitPendingRef.current = true;
              manualSegmentStartedAtRef.current = Date.now();
              dataChannel.send(JSON.stringify({ type: "input_audio_buffer.commit" }));
            } else {
              scheduleManualCommit();
            }
            options.onPartial(visiblePartial(options.draft));
          }
          if (
            event.type === "conversation.item.input_audio_transcription.segment"
            && event.text?.trim()
            && event.speaker
          ) {
            const rawSpeaker = event.speaker;
            if (!speakerLabelsRef.current.has(rawSpeaker)) {
              speakerLabelsRef.current.set(rawSpeaker, `Спикер ${speakerLabelsRef.current.size + 1}`);
            }
            const text = event.text.trim();
            if (!isTranscriptionPromptEcho(text, options.draft)) {
              options.onTurn({
                id: event.id || `${event.item_id || "segment"}-${event.start ?? Date.now()}`,
                text,
                speakerId: speakerLabelsRef.current.get(rawSpeaker),
                createdAt: Date.now(),
                order: nextItemOrderRef.current,
                startMs: event.start === undefined ? undefined : event.start * 1_000,
                endMs: event.end === undefined ? undefined : event.end * 1_000,
              });
              nextItemOrderRef.current += 1;
            }
          }
          if (event.type === "conversation.item.input_audio_transcription.completed") {
            partialsRef.current.delete(event.item_id || "active");
            options.onPartial(visiblePartial(options.draft));
            const text = event.transcript?.trim();
            const itemId = event.item_id || crypto.randomUUID();
            const order = itemOrderRef.current.get(itemId) ?? nextItemOrderRef.current;
            const timing = itemTimingRef.current.get(itemId);
            if (!itemOrderRef.current.has(itemId)) nextItemOrderRef.current += 1;
            itemOrderRef.current.delete(itemId);
            itemTimingRef.current.delete(itemId);
            const segmentEventsProvideTranscript = session.transcriptionModel === "gpt-4o-transcribe-diarize";
            if (text && !segmentEventsProvideTranscript && !isTranscriptionPromptEcho(text, options.draft)) {
              options.onTurn({
                id: itemId,
                text,
                createdAt: Date.now(),
                order,
                startMs: timing?.startMs,
                endMs: timing?.endMs,
              });
            }
            manualCommitPendingRef.current = false;
            if (latestBufferedPartial()) scheduleManualCommit();
          }
          if (event.type === "error") {
            const emptyCommit = event.error?.message?.toLocaleLowerCase().includes("buffer")
              && event.error.message.toLocaleLowerCase().includes("empty");
            if (emptyCommit) {
              manualCommitPendingRef.current = false;
              manualSegmentStartedAtRef.current = Date.now();
              scheduleManualCommit();
            } else {
              console.warn("Realtime transcription error", event.error?.message);
            }
          }
        } catch {
          // Ignore malformed vendor events and keep the audio connection alive.
        }
      });

      peer.addEventListener("connectionstatechange", () => {
        if (stoppedRef.current) return;
        if (peer.connectionState === "connected") setConnectionState("connected");
        if (["failed", "disconnected"].includes(peer.connectionState)) {
          setConnectionState(navigator.onLine ? "reconnecting" : "offline");
          reconnectTimerRef.current = window.setTimeout(() => {
            if (!stoppedRef.current && optionsRef.current && navigator.onLine) {
              void connectRef.current(optionsRef.current, true).catch(() => setConnectionState("error"));
            }
          }, 2_000);
        }
      });

      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      const sdpResponse = await fetch("https://api.openai.com/v1/realtime/calls", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.value}`,
          "Content-Type": "application/sdp",
        },
        body: offer.sdp,
      });
      if (!sdpResponse.ok) throw new Error("OpenAI Realtime отклонил соединение");
      await peer.setRemoteDescription({ type: "answer", sdp: await sdpResponse.text() });
    },
    [closePeer, visiblePartial],
  );

  useEffect(() => {
    connectRef.current = connect;
  }, [connect]);

  const start = useCallback(
    async (options: StartOptions) => {
      stoppedRef.current = false;
      itemOrderRef.current.clear();
      itemTimingRef.current.clear();
      nextItemOrderRef.current = 0;
      optionsRef.current = options;
      await connect(options);
    },
    [connect],
  );

  const stop = useCallback(() => {
    stoppedRef.current = true;
    optionsRef.current?.onPartial("");
    optionsRef.current = null;
    itemOrderRef.current.clear();
    itemTimingRef.current.clear();
    nextItemOrderRef.current = 0;
    clearTimers();
    closePeer();
    setConnectionState("idle");
  }, [clearTimers, closePeer]);

  useEffect(() => {
    const onOffline = () => {
      if (!stoppedRef.current) setConnectionState("offline");
    };
    const onOnline = () => {
      if (!stoppedRef.current && optionsRef.current) {
        void connect(optionsRef.current, true).catch(() => setConnectionState("error"));
      }
    };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      stop();
    };
  }, [connect, stop]);

  return { connectionState, start, stop };
}
