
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

async function search(query: string): Promise<MusicSearchResult[]> {
  const params = new URLSearchParams({
    term: query,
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

export async function searchITunes(
  query: string
): Promise<MusicSearchResult[]> {
  const normalizedQuery = query.trim();

  if (!normalizedQuery) {
    return [];
  }

  const exactResults = await search(normalizedQuery);

  if (exactResults.length > 0) {
    return exactResults;
  }

  // Запасной поиск по исполнителю
  const parts = normalizedQuery.split(/\s+/);
  const artistQuery = parts.length > 2
    ? parts.slice(-2).join(" ")
    : normalizedQuery;

  if (artistQuery === normalizedQuery) {
    return [];
  }

  return search(artistQuery);
}
