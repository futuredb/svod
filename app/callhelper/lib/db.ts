import {projectBase} from '../scope';
"use client";

import Dexie, { type EntityTable } from "dexie";
import { normalizeAudioMimeType } from "@/lib/audio-mime";
import type { AudioChunkRecord, MeetingResult, StoredMeeting } from "@/lib/types";

class CallHelperDatabase extends Dexie {
  meetings!: EntityTable<StoredMeeting, "id">;
  audioChunks!: EntityTable<AudioChunkRecord, "id">;

  constructor() {
    super(projectBase==="/p/1" ? "callhelper" : "callhelper"+projectBase);
    this.version(1).stores({
      meetings: "id, status, startedAt",
      audioChunks: "++id, meetingId, [meetingId+sequence], createdAt",
    });
  }
}

let database: CallHelperDatabase | null = null;

function db() {
  if (typeof window === "undefined") throw new Error("IndexedDB is only available in the browser");
  database ??= new CallHelperDatabase();
  return database;
}

export async function saveMeeting(meeting: StoredMeeting) {
  await db().meetings.put(meeting);
}

export async function patchMeeting(meetingId: string, patch: Partial<StoredMeeting>) {
  await db().meetings.update(meetingId, patch);
}

export async function saveMeetingResult(meetingId: string, result: MeetingResult) {
  await db().meetings.update(meetingId, {
    status: "complete",
    endedAt: result.endedAt,
    result,
    error: undefined,
  });
}

export async function listMeetings() {
  return db().meetings.orderBy("startedAt").reverse().toArray();
}

export async function getMeeting(meetingId: string) {
  return db().meetings.get(meetingId);
}

export async function deleteMeeting(meetingId: string) {
  await db().transaction("rw", db().meetings, db().audioChunks, async () => {
    await db().meetings.delete(meetingId);
    await db().audioChunks.where("meetingId").equals(meetingId).delete();
  });
}

export async function saveAudioChunk(record: AudioChunkRecord) {
  await db().audioChunks.add(record);
}

export async function countAudioChunks(meetingId: string) {
  return db().audioChunks.where("meetingId").equals(meetingId).count();
}

export async function assembleRecording(meetingId: string) {
  const chunks = await db()
    .audioChunks.where("meetingId")
    .equals(meetingId)
    .sortBy("sequence");
  if (!chunks.length) return null;
  return new Blob(
    chunks.map((chunk) => chunk.blob),
    { type: normalizeAudioMimeType(chunks[0].mimeType) },
  );
}

export async function deleteAudioChunks(meetingId: string) {
  await db().audioChunks.where("meetingId").equals(meetingId).delete();
}

export async function recoverableMeetings() {
  const meetings = await db()
    .meetings.where("status")
    .anyOf(["recording", "processing", "failed"])
    .reverse()
    .sortBy("startedAt");
  const withAudio = await Promise.all(
    meetings.map(async (meeting) => ({
      meeting,
      chunkCount: await countAudioChunks(meeting.id),
    })),
  );
  return withAudio.filter((item) => item.chunkCount > 0);
}
