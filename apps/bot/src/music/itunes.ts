import type { MusicSearchResult } from "./types.js";

type ITunesResponse = {
  results?: {
    trackId?: number;
    trackName?: string;
    artistName?: string;
    trackViewUrl?: string;
    artworkUrl100?: string;
    previewUrl?: string;
    trackTimeMillis?: number;
  }[];
};

export async function searchITunes(
  query: string
): Promise<MusicSearchResult[]> {
  const normalizedQuery = query.trim();

  if (!normalizedQuery) {
    return [];
  }

  const params = new URLSearchParams({
    term: normalizedQuery,
    media: "music",
    entity: "song",
    limit: "10",
  });

  const response = await fetch(
    `https://itunes.apple.com/search?${params}`
  );

  if (!response.ok) {
    throw new Error(`Ошибка iTunes API: ${response.status}`);
  }

  const data = (await response.json()) as ITunesResponse;

  return (data.results ?? [])
    .filter((track) => track.trackId && track.trackName)
    .map((track) => ({
      source: "itunes" as const,
      sourceId: String(track.trackId),
      title: track.trackName!,
      artist: track.artistName ?? null,
      url: track.trackViewUrl ?? "",
        previewUrl: track.previewUrl ?? null,
        duration: track.trackTimeMillis ?? null,
      cover: track.artworkUrl100 ?? null,
      playable: Boolean(track.previewUrl),
    }));
}