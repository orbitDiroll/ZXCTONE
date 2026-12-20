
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

  const [youtubeTracks, itunesTracks] = await Promise.all([
    searchYouTube(normalizedQuery).catch((error) => {
      console.error("YouTube search error:", error);
      return [];
    }),
    searchITunes(normalizedQuery).catch((error) => {
      console.error("iTunes search error:", error);
      return [];
    }),
  ]);

  const youtubeResults: MusicSearchResult[] = youtubeTracks.map(
    (track) => ({
      source: "youtube",
      sourceId: track.videoId,
      title: track.title,
      artist: track.channel,
      url: track.url,
      previewUrl: null,
      duration: null,
      cover: track.thumbnail || null,
      playable: false,
    })
  );

  const results: MusicSearchResult[] = [];
  const maxLength = Math.max(
    youtubeResults.length,
    itunesTracks.length
  );

  for (let i = 0; i < maxLength; i++) {
    if (youtubeResults[i]) {
      results.push(youtubeResults[i]);
    }

    if (itunesTracks[i]) {
      results.push(itunesTracks[i]);
    }
  }

  return results;
}
