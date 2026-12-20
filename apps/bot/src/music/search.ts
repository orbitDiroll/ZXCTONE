import type { MusicSearchResult } from "./types.js";
import { searchYouTube } from "./youtube.js";
import { searchITunes } from "./itunes.js";

export async function searchExternalSources(
  query: string
): Promise<MusicSearchResult[]> {
  const normalizedQuery = query.trim();

  if (!normalizedQuery) {
    return [];
  }

  const results: MusicSearchResult[] = [];

  // YouTube
  try {
    const tracks = await searchYouTube(normalizedQuery);

    results.push(
      ...tracks.map((track) => ({
        source: "youtube" as const,
        sourceId: track.videoId,
        title: track.title,
        artist: track.channel,
        url: track.url,
        previewUrl: null,
        duration: null,
        cover: track.thumbnail || null,
        playable: false,
      }))
    );
  } catch (error) {
    console.error("YouTube search error:", error);
  }

  // iTunes
  try {
    const tracks = await searchITunes(normalizedQuery);
    results.push(...tracks);
  } catch (error) {
    console.error("iTunes search error:", error);
  }

  return results;
}