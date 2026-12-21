
import type { MusicSearchResult } from "./types.js";
import { searchYouTube } from "./youtube.js";

export async function searchExternalSources(
  query: string
): Promise<MusicSearchResult[]> {
  const normalizedQuery = query.trim();

  if (!normalizedQuery) {
    return [];
  }

  try {
    const youtubeTracks = await searchYouTube(normalizedQuery);

    return youtubeTracks.map((track) => ({
      source: "youtube",
      sourceId: track.videoId,
      title: track.title,
      artist: track.channel,
      url: track.url,
      previewUrl: null,
      duration: track.duration,
      cover: track.thumbnail || null,

      // YouTube предоставляет метаданные, но не аудиопоток.
      playable: false,
    }));
  } catch (error) {
    console.error("YouTube search error:", error);
    return [];
  }
}
