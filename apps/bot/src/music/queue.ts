
export type Track = {
  title: string;
  requestedBy: string;
};

const queues = new Map<string, Track[]>();

export function addToQueue(guildId: string, track: Track) {
  const queue = queues.get(guildId) ?? [];

  queue.push(track);
  queues.set(guildId, queue);

  return queue.length;
}

export function getQueue(guildId: string): Track[] {
  return [...(queues.get(guildId) ?? [])];
}

export function getNextTrack(guildId: string): Track | undefined {
  const queue = queues.get(guildId);

  if (!queue || queue.length === 0) {
    return undefined;
  }

  return queue.shift();
}

export function peekNextTrack(guildId: string): Track | undefined {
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

export function clearQueue(guildId: string) {
  queues.delete(guildId);
}
