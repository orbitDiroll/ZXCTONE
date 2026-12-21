
import { randomUUID } from "node:crypto";
import type { MusicTrack } from "./types.js";

export type { TrackSource } from "./types.js";
export type Track = MusicTrack;

export type NewTrack = Omit<MusicTrack, "id"> & {
  id?: string;
};

const queues = new Map<string, Track[]>();
const currentIndexes = new Map<string, number>();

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

  const currentIndex = currentIndexes.get(guildId) ?? -1;

  return queue.length - currentIndex - 1;
}

export function getQueue(guildId: string): Track[] {
  const queue = queues.get(guildId) ?? [];
  const currentIndex = currentIndexes.get(guildId) ?? -1;

  return queue.slice(currentIndex + 1);
}

export function getNextTrack(
  guildId: string
): Track | undefined {
  const queue = queues.get(guildId);

  if (!queue) return undefined;

  const nextIndex = (currentIndexes.get(guildId) ?? -1) + 1;

  if (nextIndex >= queue.length) {
    return undefined;
  }

  currentIndexes.set(guildId, nextIndex);

  return queue[nextIndex];
}

export function getPreviousTrack(
  guildId: string
): Track | undefined {
  const queue = queues.get(guildId);
  const currentIndex = currentIndexes.get(guildId) ?? -1;

  if (!queue || currentIndex <= 0) {
    return undefined;
  }

  const previousIndex = currentIndex - 1;
  currentIndexes.set(guildId, previousIndex);

  return queue[previousIndex];
}

export function peekNextTrack(
  guildId: string
): Track | undefined {
  const queue = queues.get(guildId);
  const currentIndex = currentIndexes.get(guildId) ?? -1;

  return queue?.[currentIndex + 1];
}

export function removeFromQueue(
  guildId: string,
  index: number
): Track | undefined {
  const queue = queues.get(guildId);
  const currentIndex = currentIndexes.get(guildId) ?? -1;

  if (!queue || index < 0 || currentIndex + 1 + index >= queue.length) {
    return undefined;
  }

  return queue.splice(currentIndex + 1 + index, 1)[0];
}

export function moveInQueue(
  guildId: string,
  fromIndex: number,
  toIndex: number
): boolean {
  const queue = queues.get(guildId);
  const currentIndex = currentIndexes.get(guildId) ?? -1;

  const start = currentIndex + 1;
  const pendingCount = queue ? queue.length - start : 0;

  if (
    !queue ||
    !Number.isInteger(fromIndex) ||
    !Number.isInteger(toIndex) ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= pendingCount ||
    toIndex >= pendingCount
  ) {
    return false;
  }

  const [track] = queue.splice(start + fromIndex, 1);
  queue.splice(start + toIndex, 0, track);

  return true;
}

export function shuffleQueue(guildId: string): boolean {
  const queue = queues.get(guildId);
  const currentIndex = currentIndexes.get(guildId) ?? -1;

  if (!queue) {
    return false;
  }

  const start = currentIndex + 1;
  const pendingTracks = queue.slice(start);

  if (pendingTracks.length < 2) {
    return false;
  }

  for (let i = pendingTracks.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));

    [pendingTracks[i], pendingTracks[j]] = [
      pendingTracks[j],
      pendingTracks[i],
    ];
  }

  queue.splice(start, pendingTracks.length, ...pendingTracks);

  return true;
}

export function clearQueue(guildId: string): void {
  queues.delete(guildId);
  currentIndexes.delete(guildId);
}

export function restartQueue(guildId: string): Track | undefined {
  const queue = queues.get(guildId);

  if (!queue || queue.length === 0) {
    return undefined;
  }

  currentIndexes.set(guildId, -1);

  return getNextTrack(guildId);
}