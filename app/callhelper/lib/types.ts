export const ROLE_IDS = [
  "developer",
  "designer",
  "product",
  "team-lead",
  "executive",
  "analyst",
  "researcher",
  "vibe-coder",
  "custom",
] as const;

export type RoleId = (typeof ROLE_IDS)[number];

export type ConnectionState =
  | "idle"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "offline"
  | "demo"
  | "error";

export type MeetingStatus = "recording" | "processing" | "complete" | "failed";

export interface RoleProfile {
  id: RoleId;
  label: string;
  shortLabel: string;
  description: string;
  prompt: string;
}

export interface MeetingDraft {
  title: string;
  agenda: string;
  userRole: RoleId;
  customRole: string;
  contextFiles?: MeetingContextFile[];
}

export interface MeetingContextFile {
  id: string;
  name: string;
  size: number;
  context: string;
}

export interface TranscriptTurn {
  id: string;
  text: string;
  createdAt: number;
  /** Present when realtime or final transcription identified a speaker. */
  speakerId?: string;
  order?: number;
  startMs?: number;
  endMs?: number;
  partial?: boolean;
}

export type InsightCategory =
  | "clarify"
  | "risk"
  | "decision"
  | "metric"
  | "next-step"
  | "idea"
  | "context";
export type InsightPriority = "normal" | "high";
export type InsightKind = "question" | "recommendation" | "observation";

export interface Insight {
  id: string;
  /** Optional for meetings saved before the mixed-insight format. */
  kind?: InsightKind;
  question: string;
  why: string;
  category: InsightCategory;
  priority: InsightPriority;
  evidenceQuote: string | null;
  /** Present when a timely suggestion was checked against the web. */
  sourceTitle?: string | null;
  sourceUrl?: string | null;
  /** Local queue ranking only; never rendered or sent to analytics. */
  qualityScore?: number;
  createdAt: number;
}

export type LiveFactKind = "deadline" | "decision" | "commitment" | "constraint" | "risk";

/** A concrete operational fact explicitly stated during the live conversation. */
export interface LiveFact {
  id: string;
  kind: LiveFactKind;
  title: string;
  detail: string;
  evidenceQuote: string;
  createdAt: number;
}

export type MeetingMemorySignalKind =
  | "goal"
  | "fact"
  | "decision"
  | "constraint"
  | "tension"
  | "open-question";

export interface MeetingMemorySignal {
  kind: MeetingMemorySignalKind;
  text: string;
}

export interface MeetingMemory {
  summary: string;
  signals: MeetingMemorySignal[];
  lastProcessedTurnId: string;
  processedWordCount: number;
}

export interface InsightQuality {
  specificity: number;
  novelty: number;
  usefulness: number;
}

export interface ContextReadiness {
  score: number;
  progress: number;
  wordCount: number;
  meaningfulTurns: number;
  uniqueTerms: number;
  ready: boolean;
  earlyEligible: boolean;
  stage: "starting" | "understanding" | "ready";
}

export type LiveAnalysisState = "collecting" | "queued" | "analyzing" | "waiting";

export type InsightDecision =
  | "accepted"
  | "model-null"
  | "quality"
  | "grounding"
  | "duplicate"
  | "echo"
  | "generic"
  | "unsupported"
  | "incomplete"
  | "early"
  | "degraded";

export interface LiveInsightStats {
  attempts: number;
  lastDecision: InsightDecision | null;
}

export interface TranscriptSegment {
  id: string;
  speakerId: string;
  start: number;
  end: number;
  text: string;
  inferredRole?: string;
}

export interface Participant {
  speakerId: string;
  inferredRole: string;
  confidence: number;
  evidence: string;
}

export interface ActionItem {
  text: string;
  ownerSpeakerId: string | null;
  ownerRole: string | null;
}

export interface MeetingSummary {
  overview: string[];
  forYourRole: string[];
  decisions: string[];
  actionItems: ActionItem[];
  risks: string[];
  openQuestions: string[];
  quotes: string[];
}

export interface MeetingAnalysis {
  participants: Participant[];
  summary: MeetingSummary;
}

export interface MeetingResult {
  demo?: boolean;
  meetingId: string;
  title: string;
  agenda: string;
  userRole: RoleId;
  customRole: string;
  startedAt: number;
  endedAt: number;
  durationMs: number;
  participants: Participant[];
  segments: TranscriptSegment[];
  summary: MeetingSummary;
  insights: Insight[];
  isDraftTranscript?: boolean;
}

export interface StoredMeeting {
  id: string;
  draft: MeetingDraft;
  status: MeetingStatus;
  startedAt: number;
  endedAt?: number;
  meetingToken?: string;
  blobUrl?: string;
  realtimeTurns: TranscriptTurn[];
  insights: Insight[];
  /** Optional so meetings saved before live important facts remain readable. */
  liveFacts?: LiveFact[];
  /** Optional so meetings saved before callhelper-v5 remain readable. */
  liveMemory?: MeetingMemory;
  result?: MeetingResult;
  error?: string;
}

export interface AudioChunkRecord {
  id?: number;
  meetingId: string;
  sequence: number;
  createdAt: number;
  mimeType: string;
  blob: Blob;
}

export interface RealtimeSessionResponse {
  demo: boolean;
  value: string | null;
  expiresAt: number;
  meetingToken: string;
  manualCommit: boolean;
  transcriptionModel?: string;
}

export type ProcessingStage = "saving" | "uploading" | "transcribing" | "analyzing";
