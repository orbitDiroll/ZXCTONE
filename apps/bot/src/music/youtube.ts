
export type YouTubeTrack = {
  videoId: string;
  title: string;
  channel: string;
  thumbnail: string;
  url: string;
  duration: number | null;
  embeddable: boolean;
};

type YouTubeSearchResponse = {
  items?: {
    id?: {
      videoId?: string;
    };
    snippet?: {
      title?: string;
      channelTitle?: string;
      thumbnails?: {
        medium?: {
          url?: string;
        };
      };
    };
  }[];
};

type YouTubeVideosResponse = {
  items?: {
    id: string;
    contentDetails?: {
      duration?: string;
    };
    status?: {
      embeddable?: boolean;
    };
  }[];
};

function parseDuration(value: string): number | null {
  const match = value.match(
    /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/
  );

  if (!match) return null;

  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2] ?? 0);
  const seconds = Number(match[3] ?? 0);

  return hours * 3600 + minutes * 60 + seconds;
}

export async function searchYouTube(
  query: string
): Promise<YouTubeTrack[]> {
  const apiKey = process.env.YOUTUBE_API_KEY;

  if (!apiKey) {
    throw new Error("Не найден YOUTUBE_API_KEY");
  }

  const normalizedQuery = query.trim();

  if (!normalizedQuery) return [];

  const lowerQuery = normalizedQuery.toLowerCase();

  const wantsRemix = /\bremix\b/i.test(lowerQuery);
  const wantsCover = /\bcover\b/i.test(lowerQuery);
  const wantsMashup = /\bmashup\b/i.test(lowerQuery);

  const params = new URLSearchParams({
    part: "snippet",
    q: normalizedQuery,
    type: "video",
    videoCategoryId: "10",
    maxResults: "10",
    key: apiKey,
  });

  const response = await fetch(
    `https://www.googleapis.com/youtube/v3/search?${params}`
  );

  if (!response.ok) {
    throw new Error(`Ошибка YouTube Search API: ${response.status}`);
  }

  const data = (await response.json()) as YouTubeSearchResponse;

  const searchResults = (data.items ?? []).filter((item) => {
    const title = item.snippet?.title?.toLowerCase() ?? "";

    if (!item.id?.videoId) return false;

    if (
      !wantsRemix &&
      !wantsCover &&
      !wantsMashup &&
      (
        title.includes("remix") ||
        title.includes("mashup") ||
        title.includes("cover")
      )
    ) {
      return false;
    }

    return true;
  });

  const videoIds = searchResults
    .map((item) => item.id?.videoId)
    .filter((id): id is string => Boolean(id));

  if (videoIds.length === 0) return [];

  const detailsParams = new URLSearchParams({
    part: "contentDetails,status",
    id: videoIds.join(","),
    key: apiKey,
  });

  const detailsResponse = await fetch(
    `https://www.googleapis.com/youtube/v3/videos?${detailsParams}`
  );

  if (!detailsResponse.ok) {
    throw new Error(
      `Ошибка YouTube Videos API: ${detailsResponse.status}`
    );
  }

  const detailsData =
    (await detailsResponse.json()) as YouTubeVideosResponse;

  const detailsById = new Map(
    (detailsData.items ?? []).map((item) => [item.id, item])
  );

  return searchResults
    .map((item) => {
      const videoId = item.id!.videoId!;
      const details = detailsById.get(videoId);

      return {
        videoId,
        title: item.snippet?.title ?? "Без названия",
        channel: item.snippet?.channelTitle ?? "Неизвестный канал",
        thumbnail: item.snippet?.thumbnails?.medium?.url ?? "",
        url: `https://www.youtube.com/watch?v=${videoId}`,
        duration: details?.contentDetails?.duration
          ? parseDuration(details.contentDetails.duration)
          : null,
        embeddable: details?.status?.embeddable ?? false,
      };
    })
    .filter((track) => track.embeddable)
    .slice(0, 5);
}
