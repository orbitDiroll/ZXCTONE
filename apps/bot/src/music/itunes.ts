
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
    limit: "25",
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

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}]/gu, "");
}

export async function searchITunes(
  query: string
): Promise<MusicSearchResult[]> {
  const normalizedQuery = query.trim();

  if (!normalizedQuery) {
    return [];
  }

  const parts = normalizedQuery.split(/\s+/);

  const queries = [
    normalizedQuery,
    ...(parts.length > 2
      ? [parts.slice(-2).join(" "), parts.slice(0, -1).join(" ")]
      : []),
  ];

  const uniqueQueries = [...new Set(queries)];

  const allResults = await Promise.all(
    uniqueQueries.map((item) => search(item))
  );

  const results = new Map<string, MusicSearchResult>();

  for (const batch of allResults) {
    for (const track of batch) {
      const existing = results.get(track.sourceId);

      if (!existing || (!existing.playable && track.playable)) {
        results.set(track.sourceId, track);
      }
    }
  }

  const normalizedSearch = normalize(normalizedQuery);

  return [...results.values()]
    .sort((a, b) => {
      const aTitle = normalize(a.title);
      const bTitle = normalize(b.title);

      const aExact = aTitle === normalizedSearch ? 1 : 0;
      const bExact = bTitle === normalizedSearch ? 1 : 0;

      return bExact - aExact;
    })
    .slice(0, 10);
}
