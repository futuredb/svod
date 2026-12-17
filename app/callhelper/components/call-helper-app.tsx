import {projectBase} from '../scope';
"use client";

import { upload } from "@vercel/blob/client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LiveScreen } from "@/components/live-screen";
import { ProcessingScreen } from "@/components/processing-screen";
import { ResultScreen } from "@/components/result-screen";
import { ProjectImport } from "./project-import";
import { trackScreens, type ProjectTranscript } from "../project";
import { SetupScreen } from "@/components/setup-screen";
import { useAudioLevel } from "@/hooks/use-audio-level";
import { useRealtimeTranscription } from "@/hooks/use-realtime-transcription";
import { useRecorder } from "@/hooks/use-recorder";
import { useWakeLock } from "@/hooks/use-wake-lock";
import {
  assembleRecording,
  deleteAudioChunks,
  deleteMeeting,
  listMeetings,
  patchMeeting,
  recoverableMeetings,
  saveMeeting,
  saveMeetingResult,
} from "@/lib/db";
import { normalizeAudioMimeType } from "@/lib/audio-mime";
import {
  canPublishInsight,
  choosePendingInsight,
  freshPendingInsight,
  isDuplicateInsight,
  isDuplicateLiveFact,
  MIN_PUBLISHED_INSIGHT_INTERVAL_MS,
} from "@/lib/insight-utils";
import {
  calculateContextReadiness,
  DEMO_READINESS_MULTIPLIER,
  INSIGHT_REQUEST_MIN_INTERVAL_MS,
  recentContextBeforeCursor,
  semanticBatchReason,
  turnsAfterCursor,
} from "@/lib/live-analysis";
import { withAutomaticMeetingTitle } from "@/lib/meeting-context";
import type {
  ContextReadiness,
  Insight,
  InsightDecision,
  LiveAnalysisState,
  LiveInsightStats,
  LiveFact,
  MeetingAnalysis,
  MeetingDraft,
  MeetingMemory,
  MeetingResult,
  ProcessingStage,
  RealtimeSessionResponse,
  StoredMeeting,
  TranscriptSegment,
  TranscriptTurn,
} from "@/lib/types";

type Phase = "setup" | "live" | "processing" | "result";

interface PendingInsightAnalysis {
  key: string;
  turns: TranscriptTurn[];
  priorTurns: TranscriptTurn[];
  memory: MeetingMemory | null;
  readiness: ContextReadiness;
  generation: number;
}

const MICROPHONE_TIMEOUT_MS = 12_000;



async function responseJson<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || "Сервис временно недоступен");
  return data;
}

export function CallHelperApp({projectDraft,autoStart}:{projectDraft:MeetingDraft;autoStart:boolean}) {
  const [phase, setPhase] = useState<Phase>("setup");
  const draft = projectDraft;
  const launchPending = useRef(autoStart);
  const startLock = useRef(false);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [currentMeeting, setCurrentMeeting] = useState<StoredMeeting | null>(null);
  const [meetingToken, setMeetingToken] = useState("");
  const [turns, setTurns] = useState<TranscriptTurn[]>([]);
  const [partialTranscript, setPartialTranscript] = useState("");
  const [insights, setInsights] = useState<Insight[]>([]);
  const [liveFacts, setLiveFacts] = useState<LiveFact[]>([]);
  const [meetings, setMeetings] = useState<StoredMeeting[]>([]);
  const [recoverable, setRecoverable] = useState<{ meeting: StoredMeeting; chunkCount: number }[]>([]);
  const [projectTranscript,setProjectTranscript]=useState<ProjectTranscript|null>(null);
  const [result, setResult] = useState<MeetingResult | null>(null);
  const [demoMode, setDemoMode] = useState(process.env.NEXT_PUBLIC_DEMO_MODE === "true");
  const [isStarting, setIsStarting] = useState(autoStart);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [liveWarning, setLiveWarning] = useState<string | null>(null);
  const [insightRequestActive, setInsightRequestActive] = useState(false);
  const [insightRequestQueued, setInsightRequestQueued] = useState(false);
  const [insightStats, setInsightStats] = useState<LiveInsightStats>({ attempts: 0, lastDecision: null });
  const [processingStage, setProcessingStage] = useState<ProcessingStage>("saving");
  const [processingError, setProcessingError] = useState<string | null>(null);
  const audioLevel = useAudioLevel(stream);
  const recorder = useRecorder();
  const realtime = useRealtimeTranscription();
  const insightAbortRef = useRef<AbortController | null>(null);
  const insightTimerRef = useRef<number | null>(null);
  const publishInsightTimerRef = useRef<number | null>(null);
  const insightRequestInFlightRef = useRef(false);
  const activeInsightGenerationRef = useRef<number | null>(null);
  const pendingInsightAnalysisRef = useRef<PendingInsightAnalysis | null>(null);
  const drainInsightQueueRef = useRef<() => void>(() => undefined);
  const insightGenerationRef = useRef(0);
  const insightAttemptRef = useRef(0);
  const lastAnalysisAtRef = useRef(0);
  const lastQueuedAnalysisKeyRef = useRef("");
  const lastPublishedInsightAtRef = useRef(0);
  const pendingPublishedInsightRef = useRef<Insight | null>(null);
  const processingLockRef = useRef(false);
  const turnsRef = useRef<TranscriptTurn[]>([]);
  const insightsRef = useRef<Insight[]>([]);
  const liveFactsRef = useRef<LiveFact[]>([]);
  const currentMeetingRef = useRef<StoredMeeting | null>(null);
  const speechMultiplier = demoMode ? DEMO_READINESS_MULTIPLIER : 1;
  const contextReadiness = useMemo(
    () => calculateContextReadiness(currentMeeting?.draft || draft, turns, speechMultiplier),
    [currentMeeting?.draft, draft, speechMultiplier, turns],
  );
  const liveAnalysisState: LiveAnalysisState = !contextReadiness.ready
    ? "collecting"
    : insightRequestActive
      ? "analyzing"
      : insightRequestQueued
        ? "queued"
        : "waiting";

  useEffect(() => {
    turnsRef.current = turns;
  }, [turns]);

  useEffect(() => {
    insightsRef.current = insights;
  }, [insights]);

  useEffect(() => {
    liveFactsRef.current = liveFacts;
  }, [liveFacts]);

  useEffect(() => {
    currentMeetingRef.current = currentMeeting;
  }, [currentMeeting]);

  useWakeLock(phase === "live");
  const activeId = currentMeeting?.id;
  const activeStart = currentMeeting?.startedAt;
  useEffect(() => {
    if (phase === "live" && activeId && activeStart) return trackScreens(activeId, activeStart);
  }, [phase, activeId, activeStart]);

  const refreshLocalData = useCallback(async () => {
    const [stored, pending] = await Promise.all([listMeetings(), recoverableMeetings()]);
    setMeetings(stored);
    setRecoverable(pending);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refreshLocalData();
      void fetch(projectBase+"/api/status")
        .then((response) => responseJson<{ demo: boolean }>(response))
        .then((status) => setDemoMode(status.demo))
        .catch(() => undefined);
      void navigator.storage?.persist?.();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [refreshLocalData]);

  useEffect(() => () => stream?.getTracks().forEach((track) => track.stop()), [stream]);

  const ensureMicrophone = useCallback(async () => {
    if (stream?.active) return stream;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Микрофон доступен только по HTTPS или на localhost");
    }
    let timedOut = false;
    let timeoutId = 0;
    const request = navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        // CallHelper does not play remote call audio. Browser echo cancellation
        // can therefore erase nearby participants or same-device test audio.
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: true,
      },
      video: false,
    }).then((nextStream) => {
      if (timedOut) {
        nextStream.getTracks().forEach((track) => track.stop());
        throw new Error("Браузер слишком долго ждал разрешение на микрофон");
      }
      return nextStream;
    });

    try {
      const nextStream = await Promise.race([
        request,
        new Promise<never>((_, reject) => {
          timeoutId = window.setTimeout(() => {
            timedOut = true;
            reject(new Error("Разрешите доступ к микрофону в адресной строке браузера и попробуйте снова"));
          }, MICROPHONE_TIMEOUT_MS);
        }),
      ]);
      setStream(nextStream);
      return nextStream;
    } catch (error) {
      if (error instanceof DOMException) {
        if (error.name === "NotAllowedError") {
          throw new Error("Доступ к микрофону запрещён. Разрешите его в настройках сайта");
        }
        if (error.name === "NotFoundError") {
          throw new Error("Микрофон не найден. Подключите его и попробуйте снова");
        }
        if (error.name === "NotReadableError") {
          throw new Error("Микрофон занят другим приложением или недоступен");
        }
      }
      throw error;
    } finally {
      window.clearTimeout(timeoutId);
    }
  }, [stream]);

  const resetInsightPipeline = useCallback(() => {
    insightGenerationRef.current += 1;
    pendingInsightAnalysisRef.current = null;
    lastQueuedAnalysisKeyRef.current = "";
    lastAnalysisAtRef.current = 0;
    lastPublishedInsightAtRef.current = 0;
    pendingPublishedInsightRef.current = null;
    insightAttemptRef.current = 0;
    if (insightTimerRef.current !== null) window.clearTimeout(insightTimerRef.current);
    if (publishInsightTimerRef.current !== null) window.clearTimeout(publishInsightTimerRef.current);
    insightTimerRef.current = null;
    publishInsightTimerRef.current = null;
    insightAbortRef.current?.abort();
    insightAbortRef.current = null;
    insightRequestInFlightRef.current = false;
    activeInsightGenerationRef.current = null;
    setInsightRequestActive(false);
    setInsightRequestQueued(false);
    setInsightStats({ attempts: 0, lastDecision: null });
  }, []);

  const publishInsight = useCallback((candidate: Insight) => {
    const meeting = currentMeetingRef.current;
    if (!meeting) return;
    setInsights((current) => {
      if (isDuplicateInsight(candidate, current)) return current;
      const next = [...current, candidate];
      insightsRef.current = next;
      lastPublishedInsightAtRef.current = Date.now();
      void patchMeeting(meeting.id, { insights: next });
      return next;
    });
  }, []);

  const publishLiveFact = useCallback((candidate: LiveFact) => {
    const meeting = currentMeetingRef.current;
    if (!meeting) return;
    setLiveFacts((current) => {
      if (isDuplicateLiveFact(candidate, current)) return current;
      const next = [...current, candidate].slice(-40);
      liveFactsRef.current = next;
      void patchMeeting(meeting.id, { liveFacts: next });
      setCurrentMeeting((active) => active?.id === meeting.id ? { ...active, liveFacts: next } : active);
      return next;
    });
  }, []);

  const scheduleInsightForDisplay = useCallback((candidate: Insight) => {
    const now = Date.now();
    if (canPublishInsight(lastPublishedInsightAtRef.current, now)) {
      publishInsight(candidate);
      return;
    }
    pendingPublishedInsightRef.current = choosePendingInsight(
      pendingPublishedInsightRef.current,
      candidate,
      now,
    );
    if (publishInsightTimerRef.current !== null) return;
    const delay = Math.max(0, MIN_PUBLISHED_INSIGHT_INTERVAL_MS - (now - lastPublishedInsightAtRef.current));
    publishInsightTimerRef.current = window.setTimeout(() => {
      publishInsightTimerRef.current = null;
      const pending = pendingPublishedInsightRef.current;
      pendingPublishedInsightRef.current = null;
      const fresh = freshPendingInsight(pending);
      if (fresh) publishInsight(fresh);
    }, delay);
  }, [publishInsight]);

  const drainInsightQueue = useCallback(() => {
    if (
      phase !== "live"
      || !currentMeeting
      || !meetingToken
      || insightRequestInFlightRef.current
      || insightTimerRef.current !== null
      || !pendingInsightAnalysisRef.current
    ) return;

    const delay = Math.max(
      0,
      INSIGHT_REQUEST_MIN_INTERVAL_MS - (Date.now() - lastAnalysisAtRef.current),
    );
    insightTimerRef.current = window.setTimeout(() => {
      insightTimerRef.current = null;
      const snapshot = pendingInsightAnalysisRef.current;
      pendingInsightAnalysisRef.current = null;
      if (!snapshot || snapshot.generation !== insightGenerationRef.current) return;

      const controller = new AbortController();
      insightAbortRef.current = controller;
      insightRequestInFlightRef.current = true;
      setInsightRequestQueued(false);
      setInsightRequestActive(true);
      activeInsightGenerationRef.current = snapshot.generation;
      lastAnalysisAtRef.current = Date.now();
      const analysisAttempt = insightAttemptRef.current + 1;
      insightAttemptRef.current = analysisAttempt;
      setInsightStats((current) => ({ ...current, attempts: analysisAttempt }));

      void (async () => {
        try {
          const response = await fetch(projectBase+"/api/insights", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              meetingId: currentMeeting.id,
              meetingToken,
              draft: currentMeeting.draft,
              memory: snapshot.memory,
              turns: snapshot.turns,
              priorTurns: snapshot.priorTurns,
              previousQuestions: insightsRef.current.slice(-12).map((item) => item.question),
              previousInsights: insightsRef.current.slice(-12).map((item) => ({
                kind: item.kind || "question",
                question: item.question,
                why: item.why,
              })),
              previousFacts: liveFactsRef.current.slice(-20).map((item) => ({
                kind: item.kind,
                title: item.title,
                detail: item.detail,
                evidenceQuote: item.evidenceQuote,
              })),
              contextStats: {
                score: snapshot.readiness.score,
                wordCount: snapshot.readiness.wordCount,
                meaningfulTurns: snapshot.readiness.meaningfulTurns,
                ready: snapshot.readiness.ready,
                analysisAttempt,
                shownInsightCount: insightsRef.current.length,
              },
            }),
          });
          const data = await responseJson<{
            memory: MeetingMemory | null;
            fact: LiveFact | null;
            insight: Insight | null;
            degraded?: boolean;
            decision?: InsightDecision;
          }>(response);
          if (snapshot.generation !== insightGenerationRef.current) return;
          setInsightStats({
            attempts: analysisAttempt,
            lastDecision: data.decision || (data.insight ? "accepted" : data.degraded ? "degraded" : "model-null"),
          });
          if (data.memory) {
            setCurrentMeeting((meeting) => {
              if (!meeting || meeting.id !== currentMeeting.id) return meeting;
              const next = { ...meeting, liveMemory: data.memory || undefined };
              currentMeetingRef.current = next;
              return next;
            });
            void patchMeeting(currentMeeting.id, { liveMemory: data.memory });
          }
          if (data.fact) publishLiveFact(data.fact);
          if (data.insight) scheduleInsightForDisplay(data.insight);
        } catch (error) {
          if (controller.signal.aborted) return;
          setInsightStats({ attempts: analysisAttempt, lastDecision: "degraded" });
          setLiveWarning(error instanceof Error ? error.message : "Подсказки временно недоступны");
          window.setTimeout(() => setLiveWarning(null), 5_000);
        } finally {
          if (activeInsightGenerationRef.current === snapshot.generation) {
            insightRequestInFlightRef.current = false;
            setInsightRequestActive(false);
            activeInsightGenerationRef.current = null;
            insightAbortRef.current = null;
            if (pendingInsightAnalysisRef.current) drainInsightQueueRef.current();
          }
        }
      })();
    }, delay);
  }, [currentMeeting, meetingToken, phase, publishLiveFact, scheduleInsightForDisplay]);

  useEffect(() => {
    drainInsightQueueRef.current = drainInsightQueue;
    drainInsightQueue();
  }, [drainInsightQueue]);

  const enqueueInsightAnalysis = useCallback((
    key: string,
    analysisTurns: TranscriptTurn[],
    priorTurns: TranscriptTurn[],
    memory: MeetingMemory | null,
    readiness: ContextReadiness,
  ) => {
    if (key === lastQueuedAnalysisKeyRef.current) return;
    lastQueuedAnalysisKeyRef.current = key;
    pendingInsightAnalysisRef.current = {
      key,
      turns: analysisTurns,
      priorTurns,
      memory,
      readiness,
      generation: insightGenerationRef.current,
    };
    setInsightRequestQueued(true);
    drainInsightQueueRef.current();
  }, []);

  useEffect(() => {
    if (phase !== "live" || !currentMeeting || !meetingToken) return;
    const memory = currentMeeting.liveMemory || null;
    const deltaTurns = turnsAfterCursor(turnsRef.current, memory?.lastProcessedTurnId);
    const priorTurns = memory
      ? recentContextBeforeCursor(turnsRef.current, memory.lastProcessedTurnId)
      : [];
    const reason = semanticBatchReason(deltaTurns, Boolean(memory), speechMultiplier);
    if (!reason) return;
    const lastTurnId = deltaTurns.at(-1)?.id;
    if (!lastTurnId) return;
    enqueueInsightAnalysis(
      `${memory?.lastProcessedTurnId || "start"}:${lastTurnId}:${reason}`,
      deltaTurns,
      priorTurns,
      memory,
      contextReadiness,
    );
  }, [
    contextReadiness,
    currentMeeting,
    enqueueInsightAnalysis,
    meetingToken,
    phase,
    speechMultiplier,
    turns,
  ]);

  const startMeeting = useCallback(async () => {
    if(startLock.current)return;
    startLock.current=true;
    setIsStarting(true);
    setSetupError(null);
    setLiveWarning(null);
    let mediaStream: MediaStream | undefined;
    try {
      mediaStream = await ensureMicrophone();
      resetInsightPipeline();
      const meetingId = crypto.randomUUID();
      const startedAt = Date.now();
      const meetingDraft = withAutomaticMeetingTitle(draft, startedAt);
      const meeting: StoredMeeting = {
        id: meetingId,
        draft: meetingDraft,
        status: "recording",
        startedAt,
        realtimeTurns: [],
        insights: [],
        liveFacts: [],
      };
      setCurrentMeeting(meeting);
      setTurns([]);
      setInsights([]);
      setLiveFacts([]);
      liveFactsRef.current = [];
      setPartialTranscript("");
      setMeetingToken("");
      setResult(null);
      await saveMeeting(meeting);
      recorder.startRecording(mediaStream, meetingId);
      setPhase("live");

      void realtime.start({
        meetingId,
        draft: meetingDraft,
        stream: mediaStream,
        onTurn: (turn) => {
          setTurns((current) => {
            if (current.some((item) => item.id === turn.id)) return current;
            const next = [...current, turn].sort((left, right) =>
              (left.order ?? left.createdAt) - (right.order ?? right.createdAt));
            void patchMeeting(meetingId, { realtimeTurns: next });
            return next;
          });
        },
        onPartial: setPartialTranscript,
        onMeetingToken: (token) => {
          setMeetingToken(token);
          void patchMeeting(meetingId, { meetingToken: token });
        },
        onSession: (session) => setDemoMode(session.demo),
      }).catch((error) => {
        setLiveWarning(`${error instanceof Error ? error.message : "Не удалось запустить live-подсказки"}. Локальная запись продолжается.`);
      });
    } catch (error) {
      mediaStream?.getTracks().forEach(track=>track.stop());
      setStream(null);
      setSetupError(error instanceof Error ? error.message : "Не удалось начать встречу");
    } finally {
      startLock.current=false;
      setIsStarting(false);
    }
  }, [draft, ensureMicrophone, realtime, recorder, resetInsightPipeline]);

  useEffect(() => {
    if (!launchPending.current) return;
    launchPending.current = false;
    void startMeeting();
  }, [startMeeting]);

  useEffect(() => {
    window.parent.postMessage({type:"review-phase", phase:isStarting?"starting":phase, startedAt:activeStart}, location.origin);
  }, [phase,isStarting,activeStart]);

  const freshMeetingToken = useCallback(async (meeting: StoredMeeting) => {
    const response = await fetch(projectBase+"/api/realtime/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ meetingId: meeting.id, draft: meeting.draft }),
    });
    const session = await responseJson<RealtimeSessionResponse>(response);
    setDemoMode(session.demo);
    await patchMeeting(meeting.id, { meetingToken: session.meetingToken });
    return session.meetingToken;
  }, []);

  const processFinal = useCallback(async (meeting: StoredMeeting, tokenOverride?: string) => {
    if (processingLockRef.current) return;
    processingLockRef.current = true;
    setProcessingError(null);
    setPhase("processing");
    try {
      setProcessingStage("saving");
      await patchMeeting(meeting.id, { status: "processing", endedAt: meeting.endedAt || Date.now(), error: undefined });
      const token = tokenOverride || meetingToken || await freshMeetingToken(meeting);
      setMeetingToken(token);
      const recording = await assembleRecording(meeting.id);
      let blobUrl = meeting.blobUrl;
      let processingMeeting = meeting;


      setProcessingStage("uploading");
      if (!demoMode && !blobUrl) {
        if (!recording) throw new Error("На устройстве не найдена аудиозапись");
        const uploaded = await upload(`meetings/${meeting.id}/meeting.webm`, recording, {
          access: "private",
          handleUploadUrl: projectBase+"/api/audio/upload",
          clientPayload: JSON.stringify({ meetingId: meeting.id, meetingToken: token }),
          contentType: normalizeAudioMimeType(recording.type),
        });
        blobUrl = uploaded.url;
        processingMeeting = { ...meeting, blobUrl };
        setCurrentMeeting(processingMeeting);
        await patchMeeting(meeting.id, { blobUrl });
      }

      setProcessingStage("transcribing");
      const realtimeTurns = meeting.realtimeTurns.length ? meeting.realtimeTurns : turns;
      const transcribeResponse = await fetch(projectBase+"/api/final/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ meetingId: meeting.id, meetingToken: token, blobUrl, realtimeTurns }),
      });
      const transcription = await responseJson<{ segments: TranscriptSegment[]; isDraft: boolean }>(transcribeResponse);

      setProjectTranscript({
        meetingId:meeting.id,title:meeting.draft.title,segments:transcription.segments,
        isDraftTranscript:transcription.isDraft,demo:demoMode,
      });
      setProcessingStage("analyzing");
      const summaryResponse = await fetch(projectBase+"/api/final/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          meetingId: meeting.id,
          meetingToken: token,
          draft: meeting.draft,
          segments: transcription.segments,
        }),
      });
      const analysis = await responseJson<MeetingAnalysis>(summaryResponse);
      const roleBySpeaker = new Map(analysis.participants.map((participant) => [participant.speakerId, participant.inferredRole]));
      const endedAt = meeting.endedAt || Date.now();
      const meetingResult: MeetingResult = {
        meetingId: meeting.id,
        title: meeting.draft.title,
        agenda: meeting.draft.agenda,
        userRole: meeting.draft.userRole,
        customRole: meeting.draft.customRole,
        startedAt: meeting.startedAt,
        endedAt,
        durationMs: endedAt - meeting.startedAt,
        participants: analysis.participants,
        segments: transcription.segments.map((segment) => ({
          ...segment,
          inferredRole: roleBySpeaker.get(segment.speakerId) || "Роль не определена",
        })),
        summary: analysis.summary,
        insights: meeting.insights.length ? meeting.insights : insights,
        isDraftTranscript: transcription.isDraft,
        demo: demoMode,
      };
      await saveMeetingResult(meeting.id, meetingResult);
      if (transcription.isDraft) {
        await patchMeeting(meeting.id, {
          status: "failed",
          error: "Финальную транскрибацию можно повторить.",
          blobUrl,
        });
      } else {
        await deleteAudioChunks(meeting.id);
        await patchMeeting(meeting.id, { blobUrl: undefined });
      }
      setResult(meetingResult);
      setCurrentMeeting({
        ...processingMeeting,
        status: transcription.isDraft ? "failed" : "complete",
        endedAt,
        result: meetingResult,
        blobUrl: transcription.isDraft ? blobUrl : undefined,
      });
      setPhase("result");
      await refreshLocalData();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Не удалось завершить обработку";
      setProcessingError(message);
      await patchMeeting(meeting.id, { status: "failed", error: message });
      await refreshLocalData();
    } finally {
      processingLockRef.current = false;
    }
  }, [demoMode, freshMeetingToken, insights, meetingToken, refreshLocalData, turns]);

  const endMeeting = useCallback(async () => {
    if (!currentMeeting || processingLockRef.current) return;
    setPhase("processing");
    setProcessingStage("saving");
    realtime.stop();
    resetInsightPipeline();
    await recorder.stopRecording();
    stream?.getTracks().forEach((track) => track.stop());
    setStream(null);
    const endedMeeting: StoredMeeting = {
      ...currentMeeting,
      status: "processing",
      endedAt: Date.now(),
      meetingToken,
      realtimeTurns: turns,
      insights,
      liveFacts,
    };
    setCurrentMeeting(endedMeeting);
    await saveMeeting(endedMeeting);
    await processFinal(endedMeeting, meetingToken);
  }, [currentMeeting, insights, liveFacts, meetingToken, processFinal, realtime, recorder, resetInsightPipeline, stream, turns]);

  const recoverMeeting = useCallback(async (meeting: StoredMeeting) => {
    setCurrentMeeting(meeting);
    setTurns(meeting.realtimeTurns);
    setInsights(meeting.insights);
    setLiveFacts(meeting.liveFacts || []);
    liveFactsRef.current = meeting.liveFacts || [];
    setProcessingError(null);
    await processFinal({ ...meeting, endedAt: meeting.endedAt || Date.now() });
  }, [processFinal]);

  const removeMeeting = useCallback(async (meetingId: string) => {
    await deleteMeeting(meetingId);
    await refreshLocalData();
  }, [refreshLocalData]);

  const openStoredResult = (meeting: StoredMeeting) => {
    if (!meeting.result) return;
    setCurrentMeeting(meeting);
    setProjectTranscript(null);
    setResult(meeting.result);
    setPhase("result");
  };

  const updateResult = useCallback(async (nextResult: MeetingResult) => {
    setResult(nextResult);
    await saveMeetingResult(nextResult.meetingId, nextResult);
    await refreshLocalData();
  }, [refreshLocalData]);

  const goHome = useCallback(() => {
    resetInsightPipeline();
    setPhase("setup");
    setCurrentMeeting(null);
    setProjectTranscript(null);
    setResult(null);
    setProcessingError(null);
    setSetupError(null);
    void refreshLocalData();
  }, [refreshLocalData, resetInsightPipeline]);

  const newMeeting = () => {
    const url=new URL(location.href);
    url.searchParams.set("record","1");
    location.replace(url.href);
  };

  const transcript=projectTranscript || (phase==="result"?result:null);
  return (
    <>
      {transcript && (phase==="result" || phase==="processing") &&
        <ProjectImport key={transcript.meetingId} result={transcript} demo={!!transcript.demo} />}
      {phase === "setup" && (
        <SetupScreen
          onStart={newMeeting}
          isStarting={isStarting}
          error={setupError}
          meetings={meetings}
          recoverable={recoverable}
          onRecover={recoverMeeting}
          onOpenResult={openStoredResult}
          onDeleteMeeting={removeMeeting}
        />
      )}
      {phase === "live" && currentMeeting && (
        <LiveScreen
          meetingId={currentMeeting.id}
          title={currentMeeting.draft.title}
          startedAt={currentMeeting.startedAt}
          connectionState={realtime.connectionState}
          audioLevel={audioLevel}
          insights={insights}
          facts={liveFacts}
          turns={turns}
          partialTranscript={partialTranscript}
          contextReadiness={contextReadiness}
          analysisState={liveAnalysisState}
          insightStats={insightStats}
          warning={liveWarning || recorder.error}
          onEnd={endMeeting}
        />
      )}
      {phase === "processing" && currentMeeting && (
        <ProcessingScreen
          title={currentMeeting.draft.title}
          stage={processingStage}
          error={processingError}
          onRetry={() => processFinal(currentMeeting)}
          onBack={goHome}
        />
      )}
      {phase === "result" && result && (
        <details className="callhelper-result"><summary>Итоги CallHelper и транскрипт</summary>
        <ResultScreen
          result={result}
          onResultChange={updateResult}
          onBack={goHome}
          onNew={newMeeting}
          onRetryProcessing={result.isDraftTranscript && currentMeeting ? () => processFinal(currentMeeting) : undefined}
        /></details>
      )}
    </>
  );
}
