import { randomUUID } from "node:crypto";
import type { TrackSource } from "./types.js";

export type { TrackSource } from "./types.js";

export type Track = {
  id: string;
  title: string;
  requestedBy: string;

  artist?: string | null;
  source?: TrackSource;
  sourceId?: string;
  url?: string;
  previewUrl?: string;
  libraryTrackId?: string;
  duration?: number;
  cover?: string;

  requesterId?: string;
  requesterName?: string;
};

export type NewTrack = Omit<Track, "id"> & {
  id?: string;
};

const queues = new Map<string, Track[]>();

export function addToQueue(
  guildId: string,
  track: NewTrack
): number {
  const queue = queues.get(guildId) ?? [];

  const newTrack: Track = {
    ...track,
    id: track.id ?? randomUUID(),
  };

  queue.push(newTrack);
  queues.set(guildId, queue);

  return queue.length;
}

export function getQueue(guildId: string): Track[] {
  return [...(queues.get(guildId) ?? [])];
}

export function getNextTrack(
  guildId: string
): Track | undefined {
  const queue = queues.get(guildId);

  if (!queue || queue.length === 0) {
    return undefined;
  }

  return queue.shift();
}

export function peekNextTrack(
  guildId: string
): Track | undefined {
  return queues.get(guildId)?.[0];
}

export function removeFromQueue(
  guildId: string,
  index: number
): Track | undefined {
  const queue = queues.get(guildId);

  if (!queue || index < 0 || index >= queue.length) {
    return undefined;
  }

  return queue.splice(index, 1)[0];
}

export function clearQueue(guildId: string): void {
  queues.delete(guildId);
}