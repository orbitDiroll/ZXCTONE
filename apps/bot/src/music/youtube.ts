
export type YouTubeTrack = {
  videoId: string;
  title: string;
  channel: string;
  thumbnail: string;
  url: string;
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

export async function searchYouTube(
  query: string
): Promise<YouTubeTrack[]> {
  const apiKey = process.env.YOUTUBE_API_KEY;

  if (!apiKey) {
    throw new Error("Не найден YOUTUBE_API_KEY в .env");
  }

  const params = new URLSearchParams({
    part: "snippet",
    q: query,
    type: "video",
    maxResults: "10",
    key: apiKey,
  });

  const response = await fetch(
    `https://www.googleapis.com/youtube/v3/search?${params}`
  );

  if (!response.ok) {
    throw new Error(
      `Ошибка YouTube API: ${response.status}`
    );
  }

  const data =
    (await response.json()) as YouTubeSearchResponse;

  return (data.items ?? [])
  .filter((item) => {
    const title = item.snippet?.title?.toLowerCase() ?? "";

    return (
      item.id?.videoId &&
      !title.includes("shorts") &&
      !title.includes("remix") &&
      !title.includes("mashup") &&
      !title.includes("cover")
    );
  })
  .slice(0, 5)
  .map((item) => {
      const videoId = item.id!.videoId!;

      return {
        videoId,
        title: item.snippet?.title ?? "Без названия",
        channel: item.snippet?.channelTitle ?? "Неизвестный канал",
        thumbnail:
          item.snippet?.thumbnails?.medium?.url ?? "",
        url: `https://www.youtube.com/watch?v=${videoId}`,
      };
    });
}
