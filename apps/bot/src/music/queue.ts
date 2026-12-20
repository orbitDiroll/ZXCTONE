import { randomUUID } from "node:crypto";
import type { MusicTrack, TrackSource } from "./types.js";

export type { TrackSource } from "./types.js";

export type Track = MusicTrack;

export type NewTrack = Omit<MusicTrack, "id"> & {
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

export function moveInQueue(
  guildId: string,
  fromIndex: number,
  toIndex: number
): boolean {
  const queue = queues.get(guildId);

  if (!queue) return false;

  if (
    !Number.isInteger(fromIndex) ||
    !Number.isInteger(toIndex) ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= queue.length ||
    toIndex >= queue.length
  ) {
    return false;
  }

  const [track] = queue.splice(fromIndex, 1);

  queue.splice(toIndex, 0, track);

  return true;
}

export function clearQueue(guildId: string): void {
  queues.delete(guildId);
}