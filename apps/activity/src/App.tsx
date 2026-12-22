import React from "react";
import {
  isDiscordActivity,
  readyDiscordSdk,
  discordSdk,
} from "./discord";
import "./App.css";

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

/* =========================================
   TYPES
========================================= */


type LocalTrack = {
  id: string;
  title: string;
  artist: string;
  color: string;
  icon: string;
  coverImage?: string;
  coverSource?: "automatic" | "manual";
  url?: string;
  blob?: Blob;

  source?: "library" | "youtube";
  videoId?: string;
  duration?: number | null;
};


type YouTubeSearchResult = {
  id: string;
  source: "youtube";
  videoId: string;
  title: string;
  artist: string;
  coverImage: string | null;
  duration: number | null;
  url: string;
  embeddable: boolean;
};

type Playlist = {
  id: string;
  name: string;
  description?: string;
  trackIds: string[];
  cover: string;
  coverImage?: string;
};

type RepeatMode = "off" | "all" | "one";

/* =========================================
   CONSTANTS
========================================= */

const FAVORITES_KEY = "melody-favorites";
const RECENT_KEY = "melody-recent";
const PLAYLISTS_KEY = "melody-playlists";
const VOLUME_KEY = "melody-volume";
const LYRICS_KEY = "melody-lyrics";

const PLAYLIST_COVERS = [
  "cover-purple",
  "cover-teal",
  "cover-pink",
  "cover-blue",
  "cover-orange",
  "cover-green",
];

/* =========================================
   HELPERS
========================================= */

function shuffleArray<T>(array: T[]): T[] {
  const result = [...array];

  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }

  return result;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds)) return "0:00";

  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.floor(seconds % 60);

  return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
}

function readSavedList(key: string): string[] {
  try {
    const saved = localStorage.getItem(key);

    if (!saved) return [];

    const parsed: unknown = JSON.parse(saved);

    if (!Array.isArray(parsed)) return [];

    return parsed.filter(
      (item): item is string => typeof item === "string"
    );
  } catch {
    return [];
  }
}

function readSavedLyrics(): Record<string, string> {
  try {
    const saved = localStorage.getItem(LYRICS_KEY);

    if (!saved) return {};

    const parsed: unknown = JSON.parse(saved);

    if (
      typeof parsed !== "object" ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      return {};
    }

    return Object.fromEntries(
      Object.entries(parsed).filter(
        ([, value]) => typeof value === "string"
      )
    );
  } catch {
    return {};
  }
}


function readPlaylists(): Playlist[] {
  try {
    const saved = localStorage.getItem(PLAYLISTS_KEY);

    if (!saved) return [];

    const parsed: unknown = JSON.parse(saved);

    if (!Array.isArray(parsed)) return [];

    return parsed.flatMap((item): Playlist[] => {
      if (
        typeof item !== "object" ||
        item === null ||
        Array.isArray(item)
      ) {
        return [];
      }

      const playlist = item as Record<string, unknown>;

      if (
        typeof playlist.id !== "string" ||
        typeof playlist.name !== "string" ||
        !Array.isArray(playlist.trackIds)
      ) {
        return [];
      }

      return [{
        id: playlist.id,
        name: playlist.name,
        description:
          typeof playlist.description === "string"
            ? playlist.description
            : undefined,
        trackIds: playlist.trackIds.filter(
          (id): id is string => typeof id === "string"
        ),
        cover:
          typeof playlist.cover === "string"
            ? playlist.cover
            : "cover-purple",
        ...(typeof playlist.coverImage === "string"
          ? { coverImage: playlist.coverImage }
          : {}),
      }];
    });
  } catch {
    return [];
  }
}

/* =========================================
   INDEXED DB
========================================= */



/* =========================================
   MAIN APP
========================================= */

function App() {
  console.log("ZXCTONE APP RENDERED");
  if (isDiscordActivity) {
  console.log("ZXCTONE: запущено внутри Discord");
} else {
  console.log("ZXCTONE: обычный браузер");
}

  React.useEffect(() => {
    if (!isDiscordActivity || !discordSdk) {
      console.info("Discord SDK: обычный режим браузера");
      return;
    }

    async function setupDiscordAuth() {
      try {
  console.log("AUTH 1: начало авторизации");

  await readyDiscordSdk();

  console.log("AUTH 2: Discord SDK готов");

        const { code } = await discordSdk!.commands.authorize({
          client_id: import.meta.env.VITE_DISCORD_CLIENT_ID,
          response_type: "code",
          state: "",
          prompt: "none",
          scope: ["identify"],
        });

        const response = await fetch("/api/token", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ code }),
        });

        if (!response.ok) {
  const errorText = await response.text();

  console.error("Ошибка авторизации:", {
    status: response.status,
    response: errorText,
  });

  throw new Error(
    `Ошибка авторизации ${response.status}: ${errorText}`
  );
}

        const data: { access_token?: string } =
          await response.json();

        if (!data.access_token) {
          throw new Error("Discord не вернул токен");
        }
        setDiscordAccessToken(data.access_token);
        const authResult = await discordSdk!.commands.authenticate({
  access_token: data.access_token,
});

setDiscordUser(authResult.user);

console.info("Discord SDK: авторизация успешна", {
  username: authResult.user.username,
  global_name: authResult.user.global_name,
  id: authResult.user.id,
});
      } catch (error) {
        console.error("Discord SDK: ошибка авторизации", error);
      }
    }

    void setupDiscordAuth();
  }, []);

  /* ---------------------------------------
     STATE
  --------------------------------------- */
const [lyricsLoading, setLyricsLoading] =
  React.useState(false);
const [playlistToDelete, setPlaylistToDelete] =
  React.useState<string | null>(null);
const [lyricsMessage, setLyricsMessage] =
  React.useState("");
  const [trackToDelete, setTrackToDelete] = React.useState<string | null>(null);
  const [openTrackMenuId, setOpenTrackMenuId] =
  React.useState<string | null>(null);
  const [uploadingCoverId, setUploadingCoverId] =
  React.useState<string | null>(null);

  const [tracks, setTracks] = React.useState<LocalTrack[]>([]);
  const [selectedTrackIds, setSelectedTrackIds] =
  React.useState<string[]>([]);
  const [editingTrackId, setEditingTrackId] =
  React.useState<string | null>(null);

const [trackTitleDraft, setTrackTitleDraft] =
  React.useState("");

const [trackArtistDraft, setTrackArtistDraft] =
  React.useState("");
  const [discordAccessToken, setDiscordAccessToken] =
  React.useState<string | null>(null);
  const [discordUser, setDiscordUser] = React.useState<{
  id: string;
  username: string;
  global_name?: string | null;
  avatar?: string | null;
} | null>(null);

const API_URL = "https://zxctone.onrender.com";
const discordDisplayName =
  discordUser?.global_name ||
  discordUser?.username ||
  "ZxcTone";


async function apiRequest(
  endpoint: string,
  options: RequestInit = {}
) {
  if (!discordAccessToken) {
    throw new Error("Сначала войди через Discord");
  }

  const response = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers: {
      ...options.headers,
      Authorization: `Bearer ${discordAccessToken}`,
    },
  });

  if (!response.ok) {
    const errorText = await response.text();

    console.error("Ошибка API:", {
      endpoint,
      status: response.status,
      response: errorText,
    });

    throw new Error(
      `Ошибка API ${response.status}: ${errorText}`
    );
  }

  if (
    endpoint.endsWith("/audio") ||
    endpoint.endsWith("/cover")
  ) {
    return response;
  }

  return response.json();
}

async function searchYouTubeTracks() {
  const query = youtubeQuery.trim();

  if (!query) {
  setYoutubeError("");
  return;
}

  try {
    setYoutubeLoading(true);
    setYoutubeError("");

    const result = await apiRequest(
      `/api/youtube/search?q=${encodeURIComponent(query)}`
    ) as { tracks: YouTubeSearchResult[] };

    setYoutubeResults(
  (result.tracks ?? []).map((track) => ({
    ...track,
    coverImage: track.videoId
  ? `/api/youtube/thumbnail/${track.videoId}`
  : null,
  }))
);
    setIsYoutubeResultsVisible(true);
  } catch (error) {
    console.error("YouTube search error:", error);
    setYoutubeError("Не удалось выполнить поиск YouTube");
    setYoutubeResults([]);
  } finally {
    setYoutubeLoading(false);
  }
}

function addYouTubeTrackToQueue(track: YouTubeSearchResult) {
  setYoutubeQueueTracks((previous) => {
    if (previous.some((item) => item.id === track.id)) {
      return previous;
    }

    return [...previous, track];
  });

  setPlaybackQueue((previous) => {
    if (previous.includes(track.id)) {
      return previous;
    }

    return [...previous, track.id];
  });
}



async function uploadTrackCover(
  trackId: string,
  file: File
) {
  try {
    setUploadingCoverId(trackId);

    const formData = new FormData();
    formData.append("file", file);

    await apiRequest(`/api/tracks/${trackId}/cover`, {
      method: "POST",
      body: formData,
    });

    const coverResponse = await apiRequest(
      `/api/tracks/${trackId}/cover`
    );

    const coverBlob = await coverResponse.blob();
    const coverUrl = URL.createObjectURL(coverBlob);

    const previousCover = tracks.find(
      (track) => track.id === trackId
    )?.coverImage;

    if (previousCover?.startsWith("blob:")) {
      URL.revokeObjectURL(previousCover);
      objectUrlsRef.current.delete(previousCover);
    }

    objectUrlsRef.current.add(coverUrl);

    setTracks((currentTracks) =>
      currentTracks.map((track) =>
        track.id === trackId
          ? { ...track, coverImage: coverUrl }
          : track
      )
    );
  } catch (error) {
    console.error("Ошибка загрузки обложки:", error);
    alert("Не удалось загрузить обложку");
  } finally {
    setUploadingCoverId(null);
  }
}


  const [searchQuery, setSearchQuery] = React.useState("");
  const [youtubeQuery, setYoutubeQuery] = React.useState("");
const [isYoutubeSearchOpen, setIsYoutubeSearchOpen] = React.useState(false);
const [isYoutubeResultsVisible, setIsYoutubeResultsVisible] = React.useState(true);
  const [youtubeResults, setYoutubeResults] =
  React.useState<YouTubeSearchResult[]>([]);
  const [youtubeQueueTracks, setYoutubeQueueTracks] =
  React.useState<YouTubeSearchResult[]>([]);

const [youtubeLoading, setYoutubeLoading] =
  React.useState(false);

const [youtubeError, setYoutubeError] =
  React.useState("");
  const [sortMode, setSortMode] = React.useState<
  "added" | "title" | "artist"
>("added");
  const [activePage, setActivePage] = React.useState("home");
  const [theme, setTheme] = React.useState(() => {
  return localStorage.getItem("zxctone-theme") || "black-white";
});

React.useEffect(() => {
  localStorage.setItem("zxctone-theme", theme);
}, [theme]);
  const [lyricsByTrack, setLyricsByTrack] =
  React.useState<Record<string, string>>(
    () => readSavedLyrics()
  );

const [isLyricsOpen, setIsLyricsOpen] =
  React.useState(false);

const [lyricsDraft, setLyricsDraft] =
  React.useState("");

  const [currentTrackId, setCurrentTrackId] =
  React.useState<string | null>(null);

  const [favorites, setFavorites] = React.useState<string[]>(
    () => readSavedList(FAVORITES_KEY)
  );

  const [recentTrackIds, setRecentTrackIds] =
    React.useState<string[]>(() => readSavedList(RECENT_KEY));

  const [playlists, setPlaylists] = React.useState<Playlist[]>(
    () => readPlaylists()
  );

const [draggedPlaylistTrack, setDraggedPlaylistTrack] =
  React.useState<{
    playlistId: string;
    trackId: string;
  } | null>(null);

  const [playbackQueue, setPlaybackQueue] =
    React.useState<string[]>([]);

    const [playbackHistory, setPlaybackHistory] =
  React.useState<string[]>([]);

  const [repeatSourceIds, setRepeatSourceIds] =
    React.useState<string[]>([]);

  const [isPlaying, setIsPlaying] = React.useState(false);

  React.useEffect(() => {
  for (let i = 0; i < 37; i++) {
    const image = new Image();

    image.src = `/zxc-cat-frames-png/frame_${String(i).padStart(3, "0")}.png`;
  }
}, []);

  const [isShuffle, setIsShuffle] = React.useState(false);

const [equalizerEnabled, setEqualizerEnabled] = React.useState(() => {
  return localStorage.getItem("zxctone-equalizer") !== "false";
});

React.useEffect(() => {
  localStorage.setItem("zxctone-equalizer", String(equalizerEnabled));
}, [equalizerEnabled]);

  const [equalizerBars, setEqualizerBars] = React.useState<number[]>(
    Array(24).fill(3)
  );
  const [bassLevel, setBassLevel] = React.useState(0);

  const audioContextRef = React.useRef<AudioContext | null>(null);

  const analyserRef = React.useRef<AnalyserNode | null>(null);
  const gainNodeRef = React.useRef<GainNode | null>(null);
const objectUrlsRef = React.useRef<Set<string>>(new Set());

  const sourceRef =
    React.useRef<MediaElementAudioSourceNode | null>(null);
    const audioCleanupTimerRef = React.useRef<number | null>(null);

  const [repeatMode, setRepeatMode] =
    React.useState<RepeatMode>("off");

  const [progress, setProgress] = React.useState(0);
  const [currentTime, setCurrentTime] = React.useState(0);
  const lyricsContainerRef = React.useRef<HTMLDivElement>(null);

  const [duration, setDuration] = React.useState(0);

  const [isLoaded, setIsLoaded] = React.useState(false);
  const filteredTracks = tracks
  .filter((track) => {
    const query = searchQuery.trim().toLowerCase();

    return (
      track.title.toLowerCase().includes(query) ||
      track.artist.toLowerCase().includes(query)
    );
  })
  .sort((a, b) => {
    if (sortMode === "title") {
      return a.title.localeCompare(b.title, "ru");
    }

    if (sortMode === "artist") {
      return a.artist.localeCompare(b.artist, "ru");
    }

    return 0;
  });

  /* ---------------------------------------
   VOLUME
--------------------------------------- */

const [volume, setVolume] = React.useState(() => {
  const saved = localStorage.getItem(VOLUME_KEY);
  const parsed = saved === null ? 0.7 : Number(saved);

  return Number.isFinite(parsed)
    ? Math.max(0, Math.min(1, parsed))
    : 0.7;
});

  /* ---------------------------------------
     PLAYLIST MODAL STATE
  --------------------------------------- */

  const [playlistName, setPlaylistName] = React.useState("");
  const [playlistDescription, setPlaylistDescription] =
    React.useState("");

  const [playlistCoverImage, setPlaylistCoverImage] =
    React.useState("");

  const [isPlaylistModalOpen, setIsPlaylistModalOpen] =
    React.useState(false);

const [editingPlaylistId, setEditingPlaylistId] =
  React.useState<string | null>(null);

  const [selectedPlaylistId, setSelectedPlaylistId] =
    React.useState("");
  const [trackToAddToPlaylist, setTrackToAddToPlaylist] =
  React.useState<string | null>(null);
  /* ---------------------------------------
     REFS
  --------------------------------------- */

  const audioRef = React.useRef<HTMLAudioElement>(null);
const youtubePlayerRef = React.useRef<any>(null);
const youtubeReadyRef = React.useRef(false);
const repeatModeRef = React.useRef(repeatMode);
const nextTrackRef = React.useRef<() => void>(() => {});
  /* ---------------------------------------
   AUDIO ANALYZER SETUP
--------------------------------------- */


React.useEffect(() => {
  const audio = audioRef.current;

  if (!audio || sourceRef.current) return;

  try {
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    const gainNode = context.createGain();

    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.8;

    const source = context.createMediaElementSource(audio);

    gainNode.gain.value = volume;

    sourceRef.current = source;
    audioContextRef.current = context;
    analyserRef.current = analyser;
    gainNodeRef.current = gainNode;

    source.connect(analyser);
    analyser.connect(gainNode);
    gainNode.connect(context.destination);
  } catch (error) {
    console.error("Audio analyzer error:", error);
  }
}, []);


React.useEffect(() => {
  if (audioCleanupTimerRef.current !== null) {
    window.clearTimeout(audioCleanupTimerRef.current);
    audioCleanupTimerRef.current = null;
  }

  return () => {
    audioCleanupTimerRef.current = window.setTimeout(() => {
      const source = sourceRef.current;
      const analyser = analyserRef.current;
      const context = audioContextRef.current;

      source?.disconnect();
      analyser?.disconnect();
      gainNodeRef.current?.disconnect();
      gainNodeRef.current = null;

      if (context && context.state !== "closed") {
        void context.close().catch((error) => {
          console.error("Не удалось закрыть AudioContext:", error);
        });
      }

      audioContextRef.current = null;
      analyserRef.current = null;
      objectUrlsRef.current.forEach((url) => {
  URL.revokeObjectURL(url);
});

objectUrlsRef.current.clear();
    }, 0);
  };
}, []);


/* ---------------------------------------
   REAL AUDIO EQUALIZER
--------------------------------------- */

React.useEffect(() => {
  let animationId = 0;
  let lastUpdate = 0;

  const animate = (timestamp: number) => {
    const analyser = analyserRef.current;

    if (!analyser || !isPlaying) {
      setEqualizerBars(Array(24).fill(3));
      return;
    }

    // Обновляем React-состояние не чаще 15 раз в секунду
    if (timestamp - lastUpdate >= 66) {
      lastUpdate = timestamp;

      const data = new Uint8Array(analyser.frequencyBinCount);

      analyser.getByteFrequencyData(data);

      const bass = data.slice(0, 5);
      const averageBass =
        bass.reduce((sum, value) => sum + value, 0) / bass.length;

      setBassLevel(
        Math.min(1, Math.max(0, averageBass / 180))
      );

      const bars = Array.from({ length: 24 }, (_, index) => {
        const value = data[index * 2] || 0;
        return Math.max(3, (value / 255) * 100);
      });

      setEqualizerBars(bars);
    }

    animationId = window.requestAnimationFrame(animate);
  };

  if (isPlaying && equalizerEnabled) {
  animationId = window.requestAnimationFrame(animate);
} else {
  setEqualizerBars(Array(24).fill(3));
}

  return () => {
    window.cancelAnimationFrame(animationId);
  };
}, [isPlaying, equalizerEnabled]);

/* ---------------------------------------
     DERIVED DATA
  --------------------------------------- */

const youtubePlayableTracks = [
  ...youtubeQueueTracks,
  ...youtubeResults.filter(
    (result) =>
      !youtubeQueueTracks.some(
        (queued) => queued.id === result.id
      )
  ),
].map((track) => ({
  id: track.id,
  title: track.title,
  artist: track.artist,
  color: "violet",
  icon: "▶",
  coverImage: track.coverImage ?? undefined,
  source: "youtube" as const,
  videoId: track.videoId,
  duration: track.duration,
  url: track.url,
}));

const playbackTracks = [
  ...tracks,
  ...youtubePlayableTracks,
];

const activeTrack = playbackTracks.find(
  (track) => track.id === currentTrackId
);

console.log("[YOUTUBE DEBUG]", {
  currentTrackId,
  activeTrack,
  playbackTracks: playbackTracks.map((track) => ({
    id: track.id,
    title: track.title,
    videoId: "videoId" in track ? track.videoId : undefined,
  })),
});

const currentLyrics = lyricsByTrack[activeTrack?.id ?? ""] || "";

const syncedLines = parseSyncedLyrics(currentLyrics);

const activeLyricIndex = syncedLines.findIndex(
  (line, index) => {
    const nextLine = syncedLines[index + 1];

    return (
      currentTime >= line.time &&
      (!nextLine || currentTime < nextLine.time)
    );
  }
);

// АВТОПРОКРУТКА СТРОК ТЕКСТА
React.useEffect(() => {
  const activeLine = lyricsContainerRef.current?.querySelector(
    ".synced-lyric.active"
  );

  activeLine?.scrollIntoView({
    behavior: "smooth",
    block: "center",
  });
}, [activeLyricIndex]);

const favoriteTracks = tracks.filter((track) =>
  favorites.includes(track.id)
);

const recentTracks = recentTrackIds
  .map((id) => playbackTracks.find((track) => track.id === id))
  .filter((track): track is LocalTrack => Boolean(track));

const upcomingTracks = playbackQueue
  .map((id) => playbackTracks.find((track) => track.id === id))
  .filter((track): track is LocalTrack => Boolean(track));

  
/* ---------------------------------------
   RESTORE MUSIC FROM CLOUD
--------------------------------------- */

React.useEffect(() => {
  let cancelled = false;

  async function restoreTracks() {
    if (!discordAccessToken) return;

    try {
      const result = await apiRequest("/api/tracks");

      const restoredTracks: LocalTrack[] = await Promise.all(
        result.tracks.map(async (track: {
          id: string;
          title: string;
          artist: string;
          coverImage: string | null;
        }) => {
let coverUrl: string | undefined;

if (track.coverImage) {
  try {
    const coverResponse = await apiRequest(
      `/api/tracks/${track.id}/cover`
    );

    const coverBlob = await coverResponse.blob();
    coverUrl = URL.createObjectURL(coverBlob);
  } catch (error) {
    console.error("Не удалось загрузить обложку:", error);
  }
}

          return {
            id: track.id,
            title: track.title,
            artist: track.artist || "Неизвестный исполнитель",
            coverImage: coverUrl,
            color: "violet",
            icon: "♫",
          };
        })
      );

      if (cancelled) {
        restoredTracks.forEach((track) => {
          if (track.url) URL.revokeObjectURL(track.url);
          if (track.coverImage) URL.revokeObjectURL(track.coverImage);
        });
        return;
      }

      restoredTracks.forEach((track) => {
  if (track.url) objectUrlsRef.current.add(track.url);

  if (track.coverImage) {
    objectUrlsRef.current.add(track.coverImage);
  }
});

      setTracks(restoredTracks);
    } catch (error) {
      console.error("Не удалось загрузить музыку из облака:", error);
    } finally {
      if (!cancelled) {
        setIsLoaded(true);
      }
    }
  }

  void restoreTracks();

  return () => {
    cancelled = true;
  };
}, [discordAccessToken]);

  /* ---------------------------------------
     SAVE DATA
  --------------------------------------- */

  React.useEffect(() => {
    localStorage.setItem(
      FAVORITES_KEY,
      JSON.stringify(favorites)
    );
  }, [favorites]);

  React.useEffect(() => {
    localStorage.setItem(
      RECENT_KEY,
      JSON.stringify(recentTrackIds)
    );
  }, [recentTrackIds]);

  React.useEffect(() => {
    try {
      localStorage.setItem(
        PLAYLISTS_KEY,
        JSON.stringify(playlists)
      );
    } catch (error) {
      console.error("Не удалось сохранить плейлисты:", error);

      alert(
        "Не хватает места для сохранения обложек. Попробуй изображение меньшего размера."
      );
    }
  }, [playlists]);

  React.useEffect(() => {
  if (gainNodeRef.current) {
    gainNodeRef.current.gain.setTargetAtTime(
      volume,
      audioContextRef.current?.currentTime ?? 0,
      0.015
    );
  } else if (audioRef.current) {
    audioRef.current.volume = volume;
  }

  if (youtubePlayerRef.current && youtubeReadyRef.current) {
    youtubePlayerRef.current.setVolume(volume * 100);
  }

  localStorage.setItem(VOLUME_KEY, String(volume));
}, [volume]);

React.useEffect(() => {
  if (!currentTrackId?.startsWith("youtube:")) return;

  const interval = window.setInterval(() => {
    const player = youtubePlayerRef.current;

    if (!player || !youtubeReadyRef.current) return;

    const time = player.getCurrentTime();
    const total = player.getDuration();

    setCurrentTime(time);
    setProgress(time);

    if (total > 0) {
      setDuration(total);
    }
  }, 500);

  return () => window.clearInterval(interval);
}, [currentTrackId]);

  React.useEffect(() => {
  localStorage.setItem(
    LYRICS_KEY,
    JSON.stringify(lyricsByTrack)
  );
}, [lyricsByTrack]);

  /* ---------------------------------------
     ADD MUSIC FILES
  --------------------------------------- */

  

async function addFiles(files: FileList | null) {
  if (!files) return;

  const selectedFiles = Array.from(files).filter(
    (file) =>
      file.type === "audio/mpeg" &&
      file.name.toLowerCase().endsWith(".mp3")
  );

  if (selectedFiles.length === 0) {
    alert("Выбери MP3-файл.");
    return;
  }

  try {
    const uploadedTracks: LocalTrack[] = [];

    for (const file of selectedFiles) {
      const fileName = file.name.replace(/\.[^/.]+$/, "");

      const cleanName = fileName
        .replace(/\s*\((pesni\.fm|zaycev\.net|muzofond\.fm)\)\s*$/i, "")
        .trim();

      const parts = cleanName.split(/\s+-\s+/, 2);
      const hasArtist = parts.length === 2;

      const title = hasArtist ? parts[1].trim() : cleanName;
      const artist = hasArtist
        ? parts[0].trim()
        : "Неизвестный исполнитель";

      const formData = new FormData();
      formData.append("file", file);
      formData.append("title", title);
      formData.append("artist", artist);

      const result = await apiRequest("/api/tracks", {
        method: "POST",
        body: formData,
      });

      const track = result.track;

      uploadedTracks.push({
        id: track.id,
        title: track.title,
        artist: track.artist,
        color: "violet",
        icon: "♫",
        url: URL.createObjectURL(file),
        blob: file,
      });
    }

    uploadedTracks.forEach((track) => {
      if (track.url) objectUrlsRef.current.add(track.url);
    });

    setTracks((previous) => [
      ...previous,
      ...uploadedTracks,
    ]);

       void Promise.all(
      uploadedTracks.map(async (track) => {
        const coverPromise = searchTrackCover(track);

        if (!lyricsByTrack[track.id]) {
          const lyrics = await searchLyrics(
            track.title.trim(),
            track.artist.trim()
          );

          if (lyrics) {
            setLyricsByTrack((previous) => ({
              ...previous,
              [track.id]: lyrics,
            }));
          }
        }

        await coverPromise;
      })
    );
  } catch (error) {
    console.error("Ошибка загрузки музыки:", error);
    alert("Не удалось загрузить музыку в облако.");
  }
}

function openTrackEditModal(track: LocalTrack) {
  setEditingTrackId(track.id);
  setTrackTitleDraft(track.title);
  setTrackArtistDraft(track.artist);
}

function closeTrackEditModal() {
  setEditingTrackId(null);
  setTrackTitleDraft("");
  setTrackArtistDraft("");
}

async function saveTrackEdits(
  event: React.FormEvent<HTMLFormElement>
) {
  event.preventDefault();

  if (!editingTrackId) return;

  const title = trackTitleDraft.trim();
  const artist = trackArtistDraft.trim();

  if (!title || !artist) {
    alert("Заполни название и исполнителя");
    return;
  }

  try {
    await apiRequest(`/api/tracks/${editingTrackId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ title, artist }),
    });

    setTracks((previous) =>
      previous.map((track) =>
        track.id === editingTrackId
          ? { ...track, title, artist }
          : track
      )
    );

    closeTrackEditModal();
  } catch (error) {
    console.error("Ошибка редактирования трека:", error);
    alert("Не удалось изменить трек");
  }
}
  
async function deleteTrack(trackId: string) {
  try {
    const trackToRemove = tracks.find(
      (track) => track.id === trackId
    );

    if (!trackToRemove) return;

    await apiRequest(`/api/tracks/${trackId}`, {
      method: "DELETE",
    });

    // Удаляем трек из библиотеки
    setTracks((previous) =>
      previous.filter((track) => track.id !== trackId)
    );

    // Удаляем из избранного
    setFavorites((previous) =>
      previous.filter((id) => id !== trackId)
    );

    // Удаляем из истории
    setRecentTrackIds((previous) =>
      previous.filter((id) => id !== trackId)
    );

    // Удаляем из всех плейлистов
    setPlaylists((previous) =>
      previous.map((playlist) => ({
        ...playlist,
        trackIds: playlist.trackIds.filter(
          (id) => id !== trackId
        ),
      }))
    );

    // Удаляем из очереди
    setPlaybackQueue((previous) =>
      previous.filter((id) => id !== trackId)
    );

    // Удаляем из истории воспроизведения
    setPlaybackHistory((previous) =>
      previous.filter((id) => id !== trackId)
    );

    // Удаляем из источника повтора
    setRepeatSourceIds((previous) =>
      previous.filter((id) => id !== trackId)
    );

    // Если удаляемый трек сейчас играет
    if (currentTrackId === trackId) {
      stopPlayback();
    }

    // Освобождаем URL аудиофайла
    if (trackToRemove.url) {
      URL.revokeObjectURL(trackToRemove.url);
      objectUrlsRef.current.delete(trackToRemove.url);
    }

  } catch (error) {
    console.error("Ошибка удаления трека:", error);
    alert("Не удалось удалить трек.");
  }
}

async function deleteSelectedTracks() {
  if (selectedTrackIds.length === 0) return;

  const confirmed = window.confirm(
    `Удалить выбранные треки (${selectedTrackIds.length} шт.)?`
  );

  if (!confirmed) return;

  const idsToDelete = [...selectedTrackIds];

  for (const id of idsToDelete) {
    await deleteTrack(id);
  }

  setSelectedTrackIds([]);
}
  /* ---------------------------------------
     FAVORITES
  --------------------------------------- */

  function toggleFavorite(id: string) {
    setFavorites((previous) =>
      previous.includes(id)
        ? previous.filter((item) => item !== id)
        : [...previous, id]
    );
  }

  function openLyrics() {
  if (!activeTrack) return;

  setLyricsDraft(
    lyricsByTrack[activeTrack.id] ?? ""
  );

  setIsLyricsOpen(true);
}

async function searchTrackCover(
  track: LocalTrack
): Promise<void> {
  try {
    const params = new URLSearchParams({
      title: track.title,
      artist: track.artist,
    });

console.log("Начинаем поиск обложки:", {
  title: track.title,
  artist: track.artist,
  trackId: track.id,
});

    const searchResult = await apiRequest(
      `/api/covers/search?${params}`
    );

    const candidate = searchResult.results?.[0];
    console.log("Результат поиска YouTube:", searchResult);

    if (!candidate?.imageUrl) return;

    const formData = new FormData();

    formData.append("imageUrl", candidate.imageUrl);

    const saveResult = await apiRequest(
      `/api/tracks/${track.id}/auto-cover`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          imageUrl: candidate.imageUrl,
        }),
      }
    );

    if (saveResult.skipped) return;

    const coverResponse = await apiRequest(
      `/api/tracks/${track.id}/cover`
    );

    const coverBlob = await coverResponse.blob();
    const coverUrl = URL.createObjectURL(coverBlob);

    objectUrlsRef.current.add(coverUrl);

    setTracks((previous) =>
      previous.map((item) =>
        item.id === track.id
          ? {
              ...item,
              coverImage: coverUrl,
              coverSource: "automatic",
            }
          : item
      )
    );
  } catch (error) {
    console.error("Ошибка автоматического поиска обложки:", error);
  }
}


async function searchLyrics(
  title: string,
  artist: string
): Promise<string | null> {
  try {
    const exactParams = new URLSearchParams({
      track_name: title,
      artist_name: artist,
    });

    const exactResponse = await fetch(
      `/lrclib/api/get?${exactParams}`
    );

    if (exactResponse.ok) {
      const result = await exactResponse.json();

      if (result.syncedLyrics) return result.syncedLyrics;
      if (result.plainLyrics) return result.plainLyrics;

      if (Array.isArray(result.lines)) {
        return JSON.stringify(result);
      }
    }

    const searchParams = new URLSearchParams({
      q: `${title} ${artist}`,
    });

    const searchResponse = await fetch(
      `/lrclib/api/search?${searchParams}`
    );

    if (!searchResponse.ok) return null;

    const results = await searchResponse.json();

    if (!Array.isArray(results)) return null;

    const candidate = results.find(
      (item: any) =>
        item.syncedLyrics ||
        item.plainLyrics ||
        (Array.isArray(item.lines) && item.lines.length > 0)
    );

    if (!candidate) return null;

    if (candidate.syncedLyrics) return candidate.syncedLyrics;
    if (candidate.plainLyrics) return candidate.plainLyrics;

    return JSON.stringify(candidate);
  } catch (error) {
    console.error("Ошибка автоматического поиска текста:", error);
    return null;
  }
}



async function findLyrics() {
  if (!activeTrack) return;

  setLyricsLoading(true);
  setLyricsMessage("Ищем текст песни...");

  try {
    const lyrics = await searchLyrics(
      activeTrack.title.trim(),
      activeTrack.artist.trim()
    );

    if (lyrics) {
      setLyricsDraft(lyrics);

      setLyricsByTrack((previous) => ({
        ...previous,
        [activeTrack.id]: lyrics,
      }));

      setLyricsMessage("Текст найден и сохранён!");
    } else {
      setLyricsMessage("Текст песни не найден.");
    }
  } catch (error) {
    console.error("Ошибка поиска текста:", error);
    setLyricsMessage("Не удалось загрузить текст.");
  } finally {
    setLyricsLoading(false);
  }
}


function saveLyrics() {
  if (!activeTrack) return;

  setLyricsByTrack((previous) => ({
    ...previous,
    [activeTrack.id]: lyricsDraft,
  }));

  setIsLyricsOpen(false);
}
  /* ---------------------------------------
     RECENT HISTORY
  --------------------------------------- */

  function addToRecent(id: string) {
    setRecentTrackIds((previous) =>
      [id, ...previous.filter((item) => item !== id)].slice(0, 8)
    );
  }

  /* ---------------------------------------
     START TRACK
  --------------------------------------- */

 function startTrack(index: number, saveHistory = true) {
  const track = playbackTracks[index];

  if (!track) return;
  const audio = audioRef.current;

if (audio) {
  audio.pause();
  audio.currentTime = 0;
}

  if (audioContextRef.current?.state === "suspended") {
  audioContextRef.current.resume().catch((error) => {
    console.error("Не удалось запустить AudioContext:", error);
  });
}

  if (
    saveHistory &&
    currentTrackId &&
    currentTrackId !== track.id
  ) {
    setPlaybackHistory((previous) => [
      ...previous,
      currentTrackId,
    ]);
  }

  addToRecent(track.id);

  setProgress(0);
  setDuration(0);
  setIsPlaying(true);

  if (currentTrackId === track.id) {
    if ("videoId" in track) {
      const player = youtubePlayerRef.current;

      if (player && youtubeReadyRef.current) {
        player.seekTo(0, true);
        player.playVideo();
      }
    } else if (audioRef.current) {
      audioRef.current.currentTime = 0;

      audioRef.current.play().catch(() => {
        setIsPlaying(false);
      });
    }
  } else {
    setCurrentTrackId(track.id);
  }
}
  /* ---------------------------------------
     PLAY TRACK
  --------------------------------------- */

  function playTrack(index: number) {
  const track = playbackTracks[index];

  if (!track) return;

  setRepeatSourceIds([track.id]);
  setPlaybackQueue([]);

  startTrack(index);
}

  /* ---------------------------------------
     LOAD TRACK INTO AUDIO
  --------------------------------------- */

 React.useEffect(() => {
  if (!currentTrackId) return;

  let cancelled = false;

  async function loadAndPlay() {
    const track = playbackTracks.find(
      (item) => item.id === currentTrackId
    );

    const audio = audioRef.current;

    if (!track) return;

    const isYouTube = "videoId" in track;

            if (isYouTube) {
      audio?.pause();

      if (youtubePlayerRef.current) {
        youtubePlayerRef.current.destroy();
        youtubePlayerRef.current = null;
      }

      youtubeReadyRef.current = false;
      setIsPlaying(false);
      setDuration(track.duration ?? 0);

      return;
    }

    if (!audio) return;

    if (youtubePlayerRef.current) {
      youtubePlayerRef.current.destroy();
      youtubePlayerRef.current = null;
      youtubeReadyRef.current = false;
    }

    try {
      let audioUrl = track.url;

      if (!audioUrl) {
        const response = await apiRequest(
          `/api/tracks/${track.id}/audio`
        );

        const blob = await response.blob();
        audioUrl = URL.createObjectURL(blob);

        if (cancelled) {
          URL.revokeObjectURL(audioUrl);
          return;
        }

        objectUrlsRef.current.add(audioUrl);

        setTracks((currentTracks) =>
          currentTracks.map((item) =>
            item.id === track.id
              ? { ...item, url: audioUrl, blob }
              : item
          )
        );
      }

      if (cancelled) return;

      audio.src = audioUrl;
      audio.volume = volume;
      audio.load();

      await audio.play();

      if (!cancelled) setIsPlaying(true);
    } catch (error) {
      if (!cancelled) {
        console.error("Не удалось воспроизвести трек:", error);
        setIsPlaying(false);
      }
    }
  }

  void loadAndPlay();

  return () => {
    cancelled = true;
  };
}, [currentTrackId]);
  /* ---------------------------------------
     NEXT TRACK
  --------------------------------------- */

 
function nextTrack() {
  if (playbackTracks.length === 0) return;

  const remaining = [...playbackQueue];

  // Ищем следующий существующий трек в очереди
  while (remaining.length > 0) {
    const nextId = remaining.shift()!;

    const nextIndex = playbackTracks.findIndex(
  (track) => track.id === nextId
);

    if (nextIndex !== -1) {
      setPlaybackQueue(remaining);
      startTrack(nextIndex);
      return;
    }
  }

  // Если очередь закончилась и включён Repeat All
  if (repeatMode === "all" && repeatSourceIds.length > 0) {
    const validIds = repeatSourceIds.filter((id) =>
  playbackTracks.some((track) => track.id === id)
);

    if (validIds.length > 0) {
      const currentPosition = validIds.indexOf(currentTrackId ?? "");

      let orderedIds: string[];

      if (isShuffle) {
        orderedIds = shuffleArray(
          validIds.filter((id) => id !== currentTrackId)
        );

        // Если в источнике только один трек
        if (orderedIds.length === 0) {
          orderedIds = [currentTrackId ?? validIds[0]];
        }
      } else {
        const nextPosition =
          currentPosition === -1
            ? 0
            : (currentPosition + 1) % validIds.length;

        const nextId = validIds[nextPosition];

        orderedIds = [
          ...validIds.slice(nextPosition + 1),
          ...validIds.slice(0, nextPosition),
        ];

        const nextIndex = playbackTracks.findIndex(
  (track) => track.id === nextId
);

        if (nextIndex !== -1) {
          setPlaybackQueue(orderedIds);
          startTrack(nextIndex);
          return;
        }
      }

      const [nextId, ...newQueue] = orderedIds;

      const nextIndex = playbackTracks.findIndex(
  (track) => track.id === nextId
);

      if (nextIndex !== -1) {
        setPlaybackQueue(newQueue);
        startTrack(nextIndex);
        return;
      }
    }
  }

  setPlaybackQueue([]);
  setIsPlaying(false);
}

repeatModeRef.current = repeatMode;
nextTrackRef.current = nextTrack;


  /* ---------------------------------------
     PREVIOUS TRACK
  --------------------------------------- */

 
function previousTrack() {
  const isYouTube = currentTrackId?.startsWith("youtube:");

  if (isYouTube) {
    const player = youtubePlayerRef.current;

    if (
      player &&
      youtubeReadyRef.current &&
      player.getCurrentTime() > 3
    ) {
      player.seekTo(0, true);
      return;
    }
  } else {
    const audio = audioRef.current;

    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      return;
    }
  }

  const history = [...playbackHistory];

  while (history.length > 0) {
    const previousId = history.pop()!;

    const previousIndex = playbackTracks.findIndex(
      (track) => track.id === previousId
    );

    if (previousIndex !== -1) {
      setPlaybackHistory(history);
      startTrack(previousIndex, false);
      return;
    }
  }

  setPlaybackHistory([]);
}


  /* ---------------------------------------
     PLAY / PAUSE
  --------------------------------------- */

  function togglePlay() {
  const isYouTube = currentTrackId?.startsWith("youtube:");

  if (isYouTube) {
    const player = youtubePlayerRef.current;

    if (!player || !youtubeReadyRef.current) return;

    if (isPlaying) {
      player.pauseVideo();
    } else {
      player.playVideo();
    }

    return;
  }

  const audio = audioRef.current;
  if (!audio) return;

  if (isPlaying) {
    audio.pause();
    return;
  }

  if (
    currentTrackId &&
    playbackTracks.some((track) => track.id === currentTrackId)
  ) {
    if (audioContextRef.current?.state === "suspended") {
      audioContextRef.current.resume();
    }

    audio.play().catch(() => setIsPlaying(false));
    return;
  }

  // Если есть очередь — запускаем её первый трек
  if (playbackQueue.length > 0) {
    const validIds = playbackQueue.filter((id) =>
      playbackTracks.some((track) => track.id === id)
    );

    const firstId = validIds[0];
    const firstIndex = playbackTracks.findIndex(
      (track) => track.id === firstId
    );

    if (firstIndex !== -1) {
      setRepeatSourceIds(validIds);
      setPlaybackQueue(validIds.slice(1));
      startTrack(firstIndex);
      return;
    }
  }

  if (playbackTracks.length > 0) {
    playTrack(0);
  }
}

  /* ---------------------------------------
     STOP
  --------------------------------------- */

  function stopPlayback() {
  const audio = audioRef.current;

  if (audio) {
    audio.pause();
    audio.currentTime = 0;
    audio.removeAttribute("src");
    audio.load();
  }

  if (youtubePlayerRef.current) {
    youtubePlayerRef.current.stopVideo();
    youtubePlayerRef.current.destroy();
    youtubePlayerRef.current = null;
    youtubeReadyRef.current = false;
  }

  setIsPlaying(false);
  setCurrentTrackId(null);
  setProgress(0);
  setDuration(0);
  setPlaybackQueue([]);
  setRepeatSourceIds([]);
  setPlaybackHistory([]);
}

  /* ---------------------------------------
     SHUFFLE
  --------------------------------------- */

  function toggleShuffle() {
    const nextShuffle = !isShuffle;

    setIsShuffle(nextShuffle);

    if (nextShuffle) {
      setPlaybackQueue((previous) =>
        shuffleArray(previous)
      );
    }
  }

  /* ---------------------------------------
     REPEAT
  --------------------------------------- */

  function toggleRepeat() {
    setRepeatMode((previous) => {
      if (previous === "off") return "all";
      if (previous === "all") return "one";

      return "off";
    });
  }

  /* ---------------------------------------
     QUEUE
  --------------------------------------- */

  function addToPlaybackQueue(trackId: string) {
    if (!playbackTracks.some((track) => track.id === trackId)) {
      return;
    }

    if (
      playbackQueue.includes(trackId) ||
      currentTrackId === trackId
    ) {
      alert("Этот трек уже находится в очереди.");
      return;
    }

    setPlaybackQueue((previous) => [
      ...previous,
      trackId,
    ]);
  }

function addSelectedToQueue() {
  const newTrackIds = selectedTrackIds.filter(
    (id) =>
      tracks.some((track) => track.id === id) &&
      !playbackQueue.includes(id) &&
      currentTrackId !== id
  );

  if (newTrackIds.length === 0) {
    alert("Нет новых треков для добавления.");
    return;
  }

  setPlaybackQueue((previous) => [
    ...previous,
    ...newTrackIds.filter(
      (id) => !previous.includes(id)
    ),
  ]);

  setSelectedTrackIds([]);
}

  function removeFromPlaybackQueue(trackId: string) {
    setPlaybackQueue((previous) =>
      previous.filter((id) => id !== trackId)
    );
  }

  function clearPlaybackQueue() {
    setPlaybackQueue([]);
  }

  function moveQueueTrack(
    index: number,
    direction: -1 | 1
  ) {
    setPlaybackQueue((previous) => {
      const nextIndex = index + direction;

      if (
        nextIndex < 0 ||
        nextIndex >= previous.length
      ) {
        return previous;
      }

      const result = [...previous];

      [result[index], result[nextIndex]] = [
        result[nextIndex],
        result[index],
      ];

      return result;
    });
  }


function shufflePlaybackQueue() {
  setPlaybackQueue((previous) => {
    const shuffled = [...previous];

    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));

      [shuffled[i], shuffled[j]] = [
        shuffled[j],
        shuffled[i],
      ];
    }

    return shuffled;
  });
}


  function movePlaylistTrack(
  playlistId: string,
  index: number,
  direction: -1 | 1
) {
  setPlaylists((previous) =>
    previous.map((playlist) => {
      if (playlist.id !== playlistId) {
        return playlist;
      }

      const nextIndex = index + direction;

      if (
        nextIndex < 0 ||
        nextIndex >= playlist.trackIds.length
      ) {
        return playlist;
      }

      const trackIds = [...playlist.trackIds];

      [trackIds[index], trackIds[nextIndex]] = [
        trackIds[nextIndex],
        trackIds[index],
      ];

      return { ...playlist, trackIds };
    })
  );
}

function reorderPlaylistTrack(
  playlistId: string,
  draggedTrackId: string,
  targetTrackId: string
) {
  setPlaylists((previous) =>
    previous.map((playlist) => {
      if (playlist.id !== playlistId) {
        return playlist;
      }

      const trackIds = [...playlist.trackIds];
      const fromIndex = trackIds.indexOf(draggedTrackId);
      const toIndex = trackIds.indexOf(targetTrackId);

      if (fromIndex === -1 || toIndex === -1) {
        return playlist;
      }

      trackIds.splice(fromIndex, 1);
      trackIds.splice(toIndex, 0, draggedTrackId);

      return { ...playlist, trackIds };
    })
  );
}

function shufflePlaylist(playlistId: string) {
  setPlaylists((previous) =>
    previous.map((playlist) => {
      if (playlist.id !== playlistId) {
        return playlist;
      }

      const trackIds = [...playlist.trackIds];

      for (let i = trackIds.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));

        [trackIds[i], trackIds[j]] = [
          trackIds[j],
          trackIds[i],
        ];
      }

      return { ...playlist, trackIds };
    })
  );
}

  /* ---------------------------------------
     SEEK
  --------------------------------------- */

  function seekTrack(value: number) {
  setProgress(value);
  setCurrentTime(value);

  if (currentTrackId?.startsWith("youtube:")) {
    const player = youtubePlayerRef.current;

    if (player && youtubeReadyRef.current) {
      player.seekTo(value, true);
    }

    return;
  }

  if (audioRef.current) {
    audioRef.current.currentTime = value;
  }
}

  /* ---------------------------------------
     PLAYLIST COVER
  --------------------------------------- */

  function choosePlaylistCover(file: File | undefined) {
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      alert("Выбери изображение.");
      return;
    }

    if (file.size > 500 * 1024) {
      alert("Выбери изображение размером до 500 КБ.");
      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      if (typeof reader.result === "string") {
        setPlaylistCoverImage(reader.result);
      }
    };

    reader.onerror = () => {
      alert("Не удалось прочитать изображение.");
    };

    reader.readAsDataURL(file);
  }

/* ---------------------------------------
   PLAYLIST MODAL
--------------------------------------- */
function openPlaylistModal() {
  setEditingPlaylistId(null);
  setPlaylistName("");
  setPlaylistDescription("");
  setPlaylistCoverImage("");
  setIsPlaylistModalOpen(true);
}

function closePlaylistModal() {
  setIsPlaylistModalOpen(false);
  setPlaylistName("");
  setPlaylistDescription("");
  setPlaylistCoverImage("");
}

function editPlaylist(playlist: Playlist) {
  setEditingPlaylistId(playlist.id);
  setPlaylistName(playlist.name);
  setPlaylistDescription(playlist.description ?? "");
  setPlaylistCoverImage(playlist.coverImage ?? "");
  setIsPlaylistModalOpen(true);
}
/* ---------------------------------------
   CREATE PLAYLIST
--------------------------------------- */

function createPlaylist(
  event: React.FormEvent<HTMLFormElement>
) {
  event.preventDefault();

  const name = playlistName.trim();

  if (!name) {
    alert("Введи название плейлиста.");
    return;
  }

  if (editingPlaylistId) {
    setPlaylists((previous) =>
      previous.map((playlist) =>
        playlist.id === editingPlaylistId
          ? {
              ...playlist,
              name,
              description: playlistDescription.trim(),
              ...(playlistCoverImage
                ? { coverImage: playlistCoverImage }
                : {}),
            }
          : playlist
      )
    );
  } else {
    const newPlaylist: Playlist = {
      id: crypto.randomUUID(),
      name,
      description: playlistDescription.trim(),
      trackIds: [],
      cover:
        PLAYLIST_COVERS[
          playlists.length % PLAYLIST_COVERS.length
        ] ?? "cover-purple",
      ...(playlistCoverImage
        ? { coverImage: playlistCoverImage }
        : {}),
    };

    setPlaylists((previous) => [
      ...previous,
      newPlaylist,
    ]);

    setSelectedPlaylistId(newPlaylist.id);
  }

  setEditingPlaylistId(null);
  closePlaylistModal();
}
  /* ---------------------------------------
   ADD TRACK TO PLAYLIST
--------------------------------------- */

function addSelectedToPlaylist() {
  const selectedIds = selectedTrackIds.filter(
    (id) => tracks.some((track) => track.id === id)
  );

  if (selectedIds.length === 0) {
    alert("Нет выбранных треков.");
    return;
  }

  setTrackToAddToPlaylist("multiple");
}
/* ---------------------------------------
   REMOVE TRACK FROM PLAYLIST
--------------------------------------- */

  function removeTrackFromPlaylist(
    playlistId: string,
    trackId: string
  ) {
    setPlaylists((previous) =>
      previous.map((playlist) =>
        playlist.id === playlistId
          ? {
              ...playlist,
              trackIds: playlist.trackIds.filter(
                (id) => id !== trackId
              ),
            }
          : playlist
      )
    );
  }

/* ---------------------------------------
   DELETE PLAYLIST
--------------------------------------- */

function deletePlaylist(playlistId: string) {
  setPlaylistToDelete(playlistId);
}

function confirmDeletePlaylist() {
  if (!playlistToDelete) return;

  setPlaylists((previous) =>
    previous.filter(
      (playlist) => playlist.id !== playlistToDelete
    )
  );

  if (selectedPlaylistId === playlistToDelete) {
    setSelectedPlaylistId("");
  }

  setRepeatSourceIds([]);
  setPlaybackQueue([]);
  setPlaylistToDelete(null);
}

function cancelDeletePlaylist() {
  setPlaylistToDelete(null);
}
  /* ---------------------------------------
     PLAY PLAYLIST
  --------------------------------------- */

  function playPlaylist(playlist: Playlist) {
    const validIds = playlist.trackIds.filter((id) =>
      playbackTracks.some((track) => track.id === id)
    );

    if (validIds.length === 0) {
      alert("В этом плейлисте пока нет доступных треков.");
      return;
    }

    const firstIndex = playbackTracks.findIndex(
  (track) => track.id === validIds[0]
);

    const remaining = validIds.slice(1);

    setRepeatSourceIds(validIds);

    setPlaybackQueue(
      isShuffle
        ? shuffleArray(remaining)
        : remaining
    );

    startTrack(firstIndex);
  }

  /* =========================================
     RENDER
  ========================================= */

  return (
    <div
  className={`app player-background theme-${theme}`}
  style={{
    ["--bass-level" as any]: bassLevel,
  }}
>

      {/* SIDEBAR */}

      <aside className="sidebar">

        <a className="logo" href="#home">
          <span className="logo-icon">猫</span>

          <span>
            zxc<span className="logo-light">tone.</span>
          </span>
        </a>

        <div className="menu-label">
          НАВИГАЦИЯ
        </div>

       <nav>
  <button
    className={`nav-item ${activePage === "home" ? "active" : ""}`}
    onClick={() => setActivePage("home")}
  >
    <span>⌂</span>
    <span>Главная</span>
  </button>

  <button
    className={`nav-item ${activePage === "music" ? "active" : ""}`}
    onClick={() => setActivePage("music")}
  >
    <span>♫</span>
    <span>Библиотека</span>
  </button>

  <button
    className={`nav-item ${activePage === "playlists" ? "active" : ""}`}
    onClick={() => setActivePage("playlists")}
  >
    <span>▤</span>
    <span>Плейлисты</span>
  </button>

  <button
    className={`nav-item ${activePage === "queue" ? "active" : ""}`}
    onClick={() => setActivePage("queue")}
  >
    <span>☷</span>
    <span>Очередь</span>
  </button>
</nav>

<div className="menu-label collection-label">
  МОЯ КОЛЛЕКЦИЯ
</div>

<nav>
  <button
    className={`nav-item ${activePage === "favorites" ? "active" : ""}`}
    onClick={() => setActivePage("favorites")}
  >
    <span>♡</span>
    <span>Избранное</span>
  </button>

  <button
    className={`nav-item ${activePage === "recent" ? "active" : ""}`}
    onClick={() => setActivePage("recent")}
  >
    <span>◷</span>
    <span>История</span>
  </button>
</nav>

       <div className="sidebar-bottom">
  <div className="profile-avatar">
  {discordUser?.avatar ? (
    <img
      src={`https://cdn.discordapp.com/avatars/${discordUser.id}/${discordUser.avatar}.png?size=128`}
      alt="Discord avatar"
    />
  ) : (
    discordDisplayName.charAt(0).toUpperCase()
  )}
</div>

  <div className="profile-info">
  <strong>{discordDisplayName}</strong>
  <small>Discord profile</small>
</div>

  <button
  type="button"
  className="settings"
  title="Настройки"
  onClick={() => setActivePage("settings")}
>
  ⚙
</button>
</div>
</aside>

     {/* MAIN CONTENT */} 

      <main className="main-content">
<input
              id="music-files"
              type="file"
              accept="audio/*"
              multiple
              hidden
              onChange={(event) => {
                addFiles(event.target.files);
                event.target.value = "";
              }}
            />
        {/* TOPBAR */}

        <header className="topbar">
          <div className="greeting">
  <span className="status-dot" />
  YOUR PERSONAL MUSIC SPACE
</div>

          <div className="top-actions">
            <span className="library-counter">
              {tracks.length} TRACKS
            </span>

            <span className="top-avatar">
  {discordUser?.avatar ? (
    <img
      src={`https://cdn.discordapp.com/avatars/${discordUser.id}/${discordUser.avatar}.png?size=128`}
      alt="Discord avatar"
    />
  ) : (
    discordDisplayName.charAt(0).toUpperCase()
  )}
</span>
          </div>
        </header>
{activePage === "home" && (
  <div key={activePage} className="page-content">
        {/* HERO */}

        <section className="hero" id="home">
          <div className="hero-content">
            <span className="eyebrow">
              <span className="status-dot" />
              WELCOME TO ZXCTONE
            </span>

            <h1>
              Твой звук.
              <br />
              Твои правила.
            </h1>

            <p>
              Собирай любимую музыку, создавай плейлисты
              <br />
              и погружайся в собственную атмосферу.
            </p>

            <button
              className="primary-button"
              type="button"
              onClick={() =>
                document
                  .getElementById("music-files")
                  ?.click()
              }
            >
              <span>＋</span> Добавить музыку
            </button>
          </div>

          <div className="hero-art">
            <div className="art-orbit orbit-one" />
            <div className="art-orbit orbit-two" />

            <div className="art-disc">
              <span>猫</span>
            </div>

            <div className="art-glow" />

            <span className="hero-art-label">
              ZXCTONE / 001
            </span>
          </div>
             </section>

        {/* NOW PLAYING */}
        <div className="equalizer">
  {equalizerBars.map((height, index) => (
    <div
      key={index}
      className="equalizer-bar"
      style={{ height: `${height}%` }}
    />
  ))}
</div>

<section className="now-playing-card">
 <div className="now-playing-visuals">
  {activeTrack?.id.startsWith("youtube:") ? (
  <div className="youtube-visible-player">
    <iframe
      key={activeTrack.id}
      width="356"
      height="200"
      src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(activeTrack.id.replace("youtube:", ""))}?autoplay=1&controls=1&playsinline=1`}
      title={activeTrack.title}
      allow="autoplay; encrypted-media; picture-in-picture"
      allowFullScreen
      style={{
        width: "100%",
        height: "100%",
        border: "0",
      }}
    />
  </div>
) : (
    <>
      <div className={`now-playing-cover zxc-cat-wrap ${isPlaying ? "cat-playing" : "cat-paused"}`}>
        <div className="zxc-cat" role="img" aria-label="ZXC Cat" />
      </div>

      <div className="now-playing-art">
        {activeTrack?.coverImage ? (
          <img
            src={activeTrack.coverImage}
            alt={`Обложка: ${activeTrack.title}`}
          />
        ) : (
          <span>?</span>
        )}
      </div>
    </>
  )}
</div>

          <div className="now-playing-details">
            <span className="section-kicker">
              NOW PLAYING
            </span>

            <h2>
              {activeTrack?.title ??
                "Пока ничего не играет"}
            </h2>

            <p>
              {activeTrack?.artist ??
                "Выбери трек из своей библиотеки"}
            </p>

{activeTrack && (
  <div className="now-playing-lyrics">
    {syncedLines.length > 0 ? (
      <div
  className="lyrics-track"
  style={{
    transform: `translateY(${
  activeLyricIndex >= 0
    ? 36 - activeLyricIndex * 36
    : 36
}px)`,
  }}
>
        {syncedLines.map((line, index) => (
          <div
            key={`${line.time}-${index}`}
            className={
              index === activeLyricIndex
                ? "now-playing-lyric current"
                : "now-playing-lyric"
            }
          >
            {line.text}
          </div>
        ))}
      </div>
    ) : (
      <p className="now-playing-lyric waiting">
        Синхронизированный текст пока недоступен
      </p>
    )}
  </div>
)}

            {activeTrack && (
              <span className="now-playing-status">
                {isPlaying
                  ? "● Сейчас играет"
                  : "Ⅱ На паузе"}
              </span>
            )}
          </div>

          <div
            className={`now-playing-equalizer ${
              isPlaying ? "playing" : ""
            }`}
          >
            <i />
            <i />
            <i />
            <i />
            <i />
          </div>
        </section>

        {/* STATISTICS */}

        <section className="dashboard-stats">
          <div className="stat-card">
            <div className="stat-icon">♫</div>

            <div>
              <strong>{tracks.length}</strong>
              <span>Всего треков</span>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon">▤</div>

            <div>
              <strong>{playlists.length}</strong>
              <span>Плейлистов</span>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon">♡</div>

            <div>
              <strong>{favoriteTracks.length}</strong>
              <span>В избранном</span>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon">◷</div>

            <div>
              <strong>{recentTracks.length}</strong>
              <span>Недавно слушал</span>
            </div>
          </div>
        </section>

        {/* QUICK ACTIONS */}

        <section className="quick-actions">
          <div>
            <span className="section-kicker">
              QUICK ACCESS
            </span>

            <h2>Твоя музыка под рукой</h2>
          </div>

          <div className="quick-actions-grid">
            <button
              type="button"
              onClick={() =>
                document
                  .getElementById("music-files")
                  ?.click()
              }
            >
              <span>＋</span>
              <strong>Добавить музыку</strong>
              <small>Загрузить аудиофайлы</small>
            </button>

            <button
              type="button"
             onClick={() => setActivePage("favorites")}
            >
              <span>♡</span>
              <strong>Избранное</strong>
              <small>Любимые композиции</small>
            </button>

            <button
              type="button"
              onClick={() => setActivePage("playlists")}
            >
              <span>▤</span>
              <strong>Плейлисты</strong>
              <small>Твои музыкальные подборки</small>
            </button>
          </div>
               </section>
        </div>
)}
        {/* RECENT TRACKS */}

        {activePage === "recent" && (
  <section className="section" id="recent">
          <div className="section-heading">
            <div>
              <span className="section-kicker">
                LISTENING HISTORY
              </span>

              <h2>Недавно прослушано</h2>
            </div>

            <span className="text-button">
              {recentTracks.length} треков
            </span>
          </div>

          {recentTracks.length === 0 ? (
            <p className="empty-message">
              Здесь появятся треки, которые ты будешь слушать.
            </p>
          ) : (
            <div className="recent-grid">
              {recentTracks.map((track) => {
                const index = tracks.findIndex(
                  (item) => item.id === track.id
                );

                return (
                  <article
                    className="recent-card"
                    key={track.id}
                    onClick={() => {
                      if (index !== -1) {
                        playTrack(index);
                      }
                    }}
                  >
                    <div className={`recent-cover ${track.color}`}>
  {track.coverImage ? (
    <img src={track.coverImage} alt="" />
  ) : (
    track.icon
  )}
                      <span className="recent-play">
                        ▶
                      </span>
                    </div>

                    <div className="recent-info">
                      <strong>{track.title}</strong>
                      <span>{track.artist}</span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
)}

{activePage === "settings" && (
  <section className="section" id="settings">
    <div className="section-heading">
      <div>
        <span className="section-kicker">
          PERSONALIZATION
        </span>
        <h2>Настройки</h2>
      </div>
    </div>

    <div className="settings-content">
  <h3>Внешний вид</h3>
  <p>Выбери цветовую тему приложения.</p>

  <div className="theme-options">
    <button
      className={theme === "black-white" ? "selected" : ""}
      onClick={() => setTheme("black-white")}
    >
      Чёрно-белая
    </button>

    <button
      className={theme === "black-red" ? "selected" : ""}
      onClick={() => setTheme("black-red")}
    >
      Чёрно-красная
    </button>

    <button
      className={theme === "white-red" ? "selected" : ""}
      onClick={() => setTheme("white-red")}
    >
      Бело-красная
    </button>

        <button
      className={theme === "black-purple" ? "selected" : ""}
      onClick={() => setTheme("black-purple")}
    >
      Чёрно-фиолетовая
    </button>
    </div>

  <div className="player-settings">
    <h3>Настройки плеера</h3>

    <label className="setting-row">
      <span>Анимация эквалайзера</span>
      <input
        type="checkbox"
        checked={equalizerEnabled}
        onChange={(event) =>
          setEqualizerEnabled(event.target.checked)
        }
      />
    </label>
  </div>
</div>
  </section>
)}

        {/* MUSIC LIBRARY */}

        {activePage === "music" && (
          <section className="section" id="music">
          <div className="section-heading">
            <div>
              <span className="section-kicker">
                YOUR COLLECTION
              </span>

              <h2>Моя музыка</h2>
            </div>

            <label
              htmlFor="music-files"
              className="text-button add-files-label"
            >
              ＋ Добавить файлы
            </label>

          </div>


<input
  type="text"
  className="music-search"
  placeholder="Поиск по названию или исполнителю..."
  value={searchQuery}
  onChange={(event) => setSearchQuery(event.target.value)}
/>

<div className="youtube-search">
  {!isYoutubeSearchOpen ? (
    <button
      type="button"
      className="primary-button"
      onClick={() => setIsYoutubeSearchOpen(true)}
    >
      ▶ Найти на YouTube
    </button>
  ) : (
    <div className="youtube-search-input">
      <input
        type="text"
        className="music-search"
        placeholder="Название трека или исполнитель..."
        value={youtubeQuery}
        onChange={(event) => setYoutubeQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            void searchYouTubeTracks();
          }
        }}
      />

      <button
        type="button"
        className="primary-button"
        onClick={() => void searchYouTubeTracks()}
        disabled={youtubeLoading}
      >
        {youtubeLoading ? "Ищем..." : "Найти"}
      </button>

      <button
        type="button"
        className="text-button"
        onClick={() => {
          setIsYoutubeSearchOpen(false);
          setYoutubeQuery("");
          setYoutubeResults([]);
          setYoutubeError("");
          setIsYoutubeResultsVisible(false);
        }}
      >
        ✕
      </button>
    </div>
  )}
</div>

{youtubeError && (
  <p className="empty-message">{youtubeError}</p>
)}

{youtubeResults.length > 0 && isYoutubeResultsVisible && (
  <div className="youtube-results-section">
    <div className="youtube-results-heading">
      <strong>Результаты YouTube</strong>
      <button
        type="button"
        className="text-button"
        onClick={() => setIsYoutubeResultsVisible(false)}
      >
        ✕ Скрыть
      </button>
    </div>

    <div className="track-grid">
      {youtubeResults.map((track) => (
        <article className="track-card" key={track.id}>
          <div
            className="track-cover"
            style={
              track.coverImage
                ? {
                    backgroundImage: `url(${track.coverImage})`,
                    backgroundSize: "cover",
                    backgroundPosition: "center",
                  }
                : undefined
            }
          >
            {!track.coverImage && <span>▶</span>}
          </div>

          <div className="track-info">
            <strong>{track.title}</strong>
            <span>{track.artist}</span>
            <span>
              {track.duration === null
                ? "Длительность неизвестна"
                : `${Math.floor(track.duration / 60)}:${String(
                    track.duration % 60
                  ).padStart(2, "0")}`}
            </span>
          </div>

          <button
            type="button"
            className="primary-button"
            onClick={() => addYouTubeTrackToQueue(track)}
          >
            ＋ В очередь
          </button>
        </article>
      ))}
    </div>
  </div>
)}



<select
  className="music-sort"
  value={sortMode}
  onChange={(event) =>
    setSortMode(
      event.target.value as "added" | "title" | "artist"
    )
  }
>
  <option value="added">По добавлению</option>
  <option value="title">По названию</option>
  <option value="artist">По исполнителю</option>
</select>

        {selectedTrackIds.length > 0 && (
  <div className="track-bulk-actions">
    <span>
      Выбрано: {selectedTrackIds.length}
    </span>

    <button
      type="button"
      onClick={addSelectedToQueue}
    >
      ☷ В очередь
    </button>

    <button
      type="button"
      onClick={addSelectedToPlaylist}
    >
      ＋ В плейлист
    </button>

    <button
      type="button"
      onClick={deleteSelectedTracks}
    >
      🗑 Удалить
    </button>

    <button
      type="button"
      onClick={() => setSelectedTrackIds([])}
    >
      Отменить выбор
    </button>
  </div>
)}

          <div className="track-grid">
            {!isLoaded ? (
              <p className="empty-message">
                Загружаем музыку...
              </p>
            ) : tracks.length === 0 ? (
              <div className="empty-library">
                <span>♫</span>
                <h3>Твоя библиотека пока пуста</h3>

                <p>
                  Добавь аудиофайлы, чтобы начать слушать музыку.
                </p>

                <button
                  className="primary-button"
                  type="button"
                  onClick={() =>
                    document
                      .getElementById("music-files")
                      ?.click()
                  }
                >
                  ＋ Загрузить музыку
                </button>
              </div>
                        ) : filteredTracks.length === 0 ? (
              <p className="empty-message">
                Ничего не найдено. Попробуй изменить запрос.
              </p>
            ) : (
              filteredTracks.map((track) => {
  const index = tracks.findIndex(
    (item) => item.id === track.id
  );

  const isSelected = selectedTrackIds.includes(track.id);

  return (
                <article
                  className={`track-card ${
                    activeTrack?.id === track.id
                      ? "playing"
                      : ""
                  }`}
                  key={track.id}
                  onClick={() => playTrack(index)}
                >
                  <div
  className={`track-cover ${track.color}`}
  style={
    track.coverImage
      ? {
          backgroundImage: `url(${track.coverImage})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
        }
      : undefined
  }
>
  {!track.coverImage && <span>{track.icon}</span>}

  <button
    type="button"
    className="cover-play"
    aria-label="Воспроизвести"
    onClick={(event) => {
      event.stopPropagation();
      playTrack(index);
    }}
  >
    ▶
  </button>

</div>

                  <div className="track-info">
                    <strong>{track.title}</strong>
                    <span>{track.artist}</span>
                  </div>

                  <button
  type="button"
  className={`favorite-button ${isSelected ? "active" : ""}`}
  title={isSelected ? "Убрать из выбора" : "Выбрать трек"}
  onClick={(event) => {
    event.stopPropagation();

    setSelectedTrackIds((previous) =>
      isSelected
        ? previous.filter((id) => id !== track.id)
        : [...previous, track.id]
    );
  }}
>
  {isSelected ? "☑" : "☐"}
</button>

                  
<div className="track-menu-wrap">
  <button
    type="button"
    className="track-menu-trigger"
    title="Действия с треком"
    aria-label="Действия с треком"
    aria-haspopup="menu"
    aria-expanded={openTrackMenuId === track.id}
    onClick={(event) => {
      event.stopPropagation();
      setOpenTrackMenuId(
        openTrackMenuId === track.id ? null : track.id
      );
    }}
  >
    ⋯
  </button>

  {openTrackMenuId === track.id && (
    <div className="track-menu" role="menu">
      <button type="button" role="menuitem" onClick={(event) => {
        event.stopPropagation();
        setOpenTrackMenuId(null);
        openTrackEditModal(track);
      }}>✎ Редактировать</button>

      <label
  className="track-menu-upload"
  role="menuitem"
  onClick={(event) => event.stopPropagation()}
>
  {uploadingCoverId === track.id
    ? "… Загрузка обложки"
    : "▧ Изменить обложку"}

  <input
    type="file"
    accept="image/jpeg,image/png,image/webp"
    hidden
    disabled={uploadingCoverId === track.id}
    onClick={(event) => event.stopPropagation()}
    onChange={(event) => {
      const file = event.target.files?.[0];

      if (file) {
        uploadTrackCover(track.id, file);
        setOpenTrackMenuId(null);
      }

      event.target.value = "";
    }}
  />
</label>

      <button type="button" role="menuitem" onClick={(event) => {
        event.stopPropagation();
        toggleFavorite(track.id);
        setOpenTrackMenuId(null);
      }}>{favorites.includes(track.id) ? "♥ Убрать из избранного" : "♡ В избранное"}</button>

      <button
  type="button"
  role="menuitem"
  onClick={(event) => {
    event.stopPropagation();
    setTrackToAddToPlaylist(track.id);
    setOpenTrackMenuId(null);
  }}
>
  ＋ Добавить в плейлист
</button>

      <button type="button" role="menuitem" onClick={(event) => {
        event.stopPropagation();
        addToPlaybackQueue(track.id);
        setOpenTrackMenuId(null);
      }}>☷ Добавить в очередь</button>

      <button type="button" role="menuitem" className="track-menu-delete" onClick={(event) => {
        event.stopPropagation();
        setOpenTrackMenuId(null);
        setTrackToDelete(track.id);
      }}>🗑 Удалить трек</button>
    </div>
  )}
</div>


                  <span className="track-number">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                </article>
              );
              })
            )}
          </div>

           {/* MUSIC SOURCES */}
<section className="source-section">
  <div className="section-heading">
    <div>
      <span className="section-kicker">MUSIC SOURCES</span>
      <h2>Источники музыки</h2>
    </div>
  </div>

  <div className="source-grid">
    <button
      type="button"
      className="source-card"
      onClick={() =>
        document.getElementById("music-files")?.click()
      }
    >
      <span className="source-icon">♫</span>
      <span className="source-card-info">
        <strong>Мои файлы</strong>
        <small>Локальная музыкальная коллекция</small>
      </span>
      <span>→</span>
    </button>
  </div>

  <p className="source-note">
    Сейчас доступны аудиофайлы, загруженные в библиотеку.
  </p>
</section>

                  </section>
                  )}

        {/* PLAYLISTS */}

        {activePage === "playlists" && (
        <section className="section" id="playlists">
          <div className="section-heading">
            <div>
              <span className="section-kicker">
                YOUR MIXES
              </span>

              <h2>Плейлисты</h2>
            </div>

            <span className="text-button">
              {playlists.length} подборок
            </span>
          </div>

          <button
            type="button"
            className="primary-button"
            onClick={openPlaylistModal}
          >
            ＋ Создать плейлист
          </button>

          {playlists.length > 0 && (
            <div className="playlist-selector">
              <label htmlFor="playlist-select">
                Плейлист для добавления треков
              </label>

              <select
                id="playlist-select"
                value={selectedPlaylistId}
                onChange={(event) =>
                  setSelectedPlaylistId(event.target.value)
                }
              >
                <option value="">
                  Выбрать плейлист
                </option>

                {playlists.map((playlist) => (
                  <option
                    key={playlist.id}
                    value={playlist.id}
                  >
                    {playlist.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {playlists.length === 0 ? (
            <p className="empty-message">
              Создай свой первый плейлист.
            </p>
          ) : (
            <div className="playlist-list">
              {playlists.map((playlist) => {
                const playlistTracks = playlist.trackIds
                  .map((id) =>
                    playbackTracks.find((track) => track.id === id)
                  )
                  .filter(
                    (track): track is LocalTrack =>
                      Boolean(track)
                  );

                return (
                  <article
                    className="playlist-card"
                    key={playlist.id}
                  >
                    <div className="playlist-header">
                      <div
                        className={`playlist-art ${
                          playlist.cover || "cover-purple"
                        }`}
                      >
                        {playlist.coverImage ? (
                          <img
                            src={playlist.coverImage}
                            alt={`Обложка ${playlist.name}`}
                          />
                        ) : (
                          <>
                            <span>♫</span>
                            <div className="playlist-art-circle" />
                            <div className="playlist-art-circle second" />
                          </>
                        )}
                      </div>

                      <div className="playlist-title">
                        <h3>{playlist.name}</h3>

                        {playlist.description && (
                          <p>{playlist.description}</p>
                        )}

                        <span>
                          {playlistTracks.length} треков
                        </span>
                      </div>

                      
<div className="playlist-toolbar">
  <div className="playlist-main-actions">
    <button
      type="button"
      className="primary-button"
      onClick={() => playPlaylist(playlist)}
      disabled={playlistTracks.length === 0}
    >
      ▶ Слушать
    </button>

    <button
      type="button"
      className="playlist-edit"
      title="Редактировать плейлист"
      onClick={() => editPlaylist(playlist)}
    >
      ✎
    </button>

    <button
      type="button"
      className="text-button"
      disabled={playlist.trackIds.length < 2}
      onClick={() => shufflePlaylist(playlist.id)}
    >
      Перемешать
    </button>
  </div>

  <div className="playlist-danger-actions">
    <button
      type="button"
      className="playlist-delete"
      title="Удалить плейлист"
      onClick={() => deletePlaylist(playlist.id)}
    >
      ✕ Удалить
    </button>
  </div>
</div>
</div>

{playlistTracks.length === 0 ? (
                      <p className="empty-message">
                        Добавь треки кнопкой ＋ в библиотеке.
                      </p>
                    ) : (
                      <div className="playlist-tracks">
                        {playlistTracks.map((track, index) => {
                          const trackIndex = playbackTracks.findIndex(
                          (item) => item.id === track.id
                          );

                          return (
                            <div
  className={`playlist-track ${
    draggedPlaylistTrack?.trackId === track.id &&
    draggedPlaylistTrack?.playlistId === playlist.id
      ? "dragging"
      : ""
  }`}
  key={track.id}
  draggable
  onDragStart={() => {
    setDraggedPlaylistTrack({
      playlistId: playlist.id,
      trackId: track.id,
    });
  }}
  onDragOver={(event) => {
    event.preventDefault();
  }}
  onDrop={(event) => {
    event.preventDefault();

    if (
      draggedPlaylistTrack &&
      draggedPlaylistTrack.playlistId === playlist.id
    ) {
      reorderPlaylistTrack(
        playlist.id,
        draggedPlaylistTrack.trackId,
        track.id
      );
    }

    setDraggedPlaylistTrack(null);
  }}
  onDragEnd={() => {
    setDraggedPlaylistTrack(null);
  }}
>
                              <span className="playlist-track-number">
                                {String(index + 1).padStart(2, "0")}
                              </span>

                              <button
                                type="button"
                                className="playlist-track-name"
                                onClick={() => {
                                  const position =
                                    playlist.trackIds.indexOf(
                                      track.id
                                    );

                                  const remainingIds =
                                    playlist.trackIds.slice(
                                      position + 1
                                    );

                                  setRepeatSourceIds(
                                    playlist.trackIds
                                  );

                                  setPlaybackQueue(
                                    isShuffle
                                      ? shuffleArray(remainingIds)
                                      : remainingIds
                                  );

                                  startTrack(trackIndex);
                                }}
                              >
                                <strong>{track.title}</strong>
                                <small>{track.artist}</small>
                              </button>

<button
  type="button"
  className="queue-move"
  disabled={index === 0}
  title="Переместить выше"
  onClick={() =>
    movePlaylistTrack(playlist.id, index, -1)
  }
>
  ↑
</button>

<button
  type="button"
  className="queue-move"
  disabled={index === playlistTracks.length - 1}
  title="Переместить ниже"
  onClick={() =>
    movePlaylistTrack(playlist.id, index, 1)
  }
>
  ↓
</button>

                              <button
                                type="button"
                                className="playlist-remove"
                                title="Убрать из плейлиста"
                                onClick={() =>
                                  removeTrackFromPlaylist(
                                    playlist.id,
                                    track.id
                                  )
                                }
                              >
                                ✕
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
        )}
        {/* QUEUE */}
        {activePage === "queue" && (
        <section className="section" id="queue">
          <div className="section-heading">
            <div>
              <span className="section-kicker">
                UP NEXT
              </span>

              <h2>Очередь воспроизведения</h2>
            </div>

            
<div className="queue-actions">
  <button
    type="button"
    className="text-button"
    onClick={shufflePlaybackQueue}
    disabled={playbackQueue.length < 2}
  >
    🔀 Перемешать
  </button>

  <button
    type="button"
    className="text-button"
    onClick={clearPlaybackQueue}
    disabled={playbackQueue.length === 0}
  >
    Очистить
  </button>
</div>

          </div>

          {upcomingTracks.length === 0 ? (
            <p className="empty-message">
              Очередь пуста. Добавь треки кнопкой ☷.
            </p>
          ) : (
            <div className="playlist-tracks">
              {playbackQueue.map((id, index) => {
                const track = playbackTracks.find(
  (item) => item.id === id
);

                if (!track) return null;

                return (
                  <div
                    className="playlist-track"
                    key={`${id}-${index}`}
                  >
                    <span className="playlist-track-number">
                      {String(index + 1).padStart(2, "0")}
                    </span>

                    <button
                      type="button"
                      className="playlist-track-name"
                      onClick={() => {
                        const nextQueue =
                          playbackQueue.slice(index + 1);

                        const trackIndex = playbackTracks.findIndex(
  (item) => item.id === id
);

                        setPlaybackQueue(nextQueue);
                        startTrack(trackIndex);
                      }}
                    >
                      <strong>{track.title}</strong>
                      <small>{track.artist}</small>
                    </button>

                    <button
                      type="button"
                      className="queue-move"
                      disabled={index === 0}
                      title="Переместить выше"
                      onClick={() =>
                        moveQueueTrack(index, -1)
                      }
                    >
                      ↑
                    </button>

                    <button
                      type="button"
                      className="queue-move"
                      disabled={
                        index === playbackQueue.length - 1
                      }
                      title="Переместить ниже"
                      onClick={() =>
                        moveQueueTrack(index, 1)
                      }
                    >
                      ↓
                    </button>

                    <button
                      type="button"
                      className="playlist-remove"
                      title="Убрать из очереди"
                      onClick={() =>
                        removeFromPlaybackQueue(id)
                      }
                    >
                      ✕
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
        )}
        {/* FAVORITES */}
        {activePage === "favorites" && (
        <section className="section" id="favorites">
          <div className="section-heading">
            <div>
              <span className="section-kicker">
                YOUR FAVORITES
              </span>

              <h2>Избранное</h2>
            </div>

            <span className="text-button">
              {favoriteTracks.length} треков
            </span>
          </div>

          <div className="track-grid">
            {favoriteTracks.length === 0 ? (
              <p className="empty-message">
                Здесь появятся песни, которые ты добавишь в избранное.
              </p>
            ) : (
              favoriteTracks.map((track) => {
                const index = playbackTracks.findIndex(
  (item) => item.id === track.id
);

                return (
                  <article
                    className="track-card"
                    key={`favorite-${track.id}`}
                    onClick={() => {
                      if (index !== -1) {
                        playTrack(index);
                      }
                    }}
                  >
                    <div
                      className={`track-cover ${track.color}`}
                    >
                      <span>{track.icon}</span>

                      <button
                        type="button"
                        className="cover-play"
                        onClick={(event) => {
                          event.stopPropagation();
                          playTrack(index);
                        }}
                      >
                        ▶
                      </button>
                    </div>

                    <div className="track-info">
                      <strong>{track.title}</strong>
                      <span>{track.artist}</span>
                    </div>

                    <button
                      type="button"
                      className="favorite-button active"
                      onClick={(event) => {
                        event.stopPropagation();
                        toggleFavorite(track.id);
                      }}
                    >
                      ♥
                    </button>
                  </article>
                );
              })
            )}
          </div>
        </section>
        )}

        {/* PAGE FOOTER */}

{activePage === "home" && (
  <footer className="page-footer">
    <span>ZXCTONE</span>
    <span>YOUR MUSIC. YOUR SPACE.</span>
  </footer>
)}
      </main>

      {/* PLAYLIST MODAL */}

      {isPlaylistModalOpen && (
        <div
          className="playlist-modal-overlay"
          onClick={closePlaylistModal}
        >
          <form
            className="playlist-modal"
            onSubmit={createPlaylist}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="playlist-modal-header">
              <div>
                <span className="section-kicker">
                  YOUR COLLECTION
                </span>

                <h2>
  {editingPlaylistId
    ? "Редактировать плейлист"
    : "Новый плейлист"}
</h2>
              </div>

              <button
                type="button"
                className="playlist-modal-close"
                onClick={closePlaylistModal}
                aria-label="Закрыть"
              >
                ✕
              </button>
            </div>

            <div className="playlist-modal-cover-row">
              <label
                htmlFor="playlist-cover-upload"
                className="playlist-modal-cover"
                title="Добавить обложку"
              >
                {playlistCoverImage ? (
                  <img
                    src={playlistCoverImage}
                    alt="Предпросмотр обложки"
                  />
                ) : (
                  <span className="playlist-modal-cover-placeholder">
                    <strong>＋</strong>
                    <small>Добавить обложку</small>
                  </span>
                )}
              </label>

              <div className="playlist-modal-cover-info">
                <strong>Обложка плейлиста</strong>

                <span>
                  Нажми на квадрат, чтобы выбрать изображение.
                </span>

                <small>JPG, PNG или WEBP · до 500 КБ</small>

                {playlistCoverImage && (
                  <button
                    type="button"
                    className="playlist-cover-remove"
                    onClick={() =>
                      setPlaylistCoverImage("")
                    }
                  >
                    Удалить обложку
                  </button>
                )}
              </div>
            </div>

            <input
              id="playlist-cover-upload"
              type="file"
              accept="image/*"
              hidden
              onChange={(event) => {
                choosePlaylistCover(
                  event.target.files?.[0]
                );

                event.target.value = "";
              }}
            />

            <label className="playlist-modal-label">
              Название

              <input
                className="playlist-modal-input"
                type="text"
                placeholder="Например, любимые треки"
                value={playlistName}
                onChange={(event) =>
                  setPlaylistName(event.target.value)
                }
                maxLength={40}
                autoFocus
                required
              />
            </label>

            <label className="playlist-modal-label">
              Описание

              <textarea
                className="playlist-modal-textarea"
                placeholder="Расскажи, какая музыка собрана в этом плейлисте..."
                value={playlistDescription}
                onChange={(event) =>
                  setPlaylistDescription(event.target.value)
                }
                maxLength={200}
                rows={4}
              />
            </label>

            <div className="playlist-modal-footer">
              <button
                type="button"
                className="secondary-button"
                onClick={closePlaylistModal}
              >
                Отмена
              </button>

              <button
                type="submit"
                className="primary-button"
              >
              {editingPlaylistId
  ? "Сохранить изменения"
  : "Создать плейлист"}
              </button>
            </div>
          </form>
        </div>
      )}

{/* ADD TRACK TO PLAYLIST MODAL */}

{trackToAddToPlaylist && (
  <div
    className="playlist-modal-overlay"
    onClick={() => setTrackToAddToPlaylist(null)}
  >
    <div
      className="playlist-modal"
      onClick={(event) => event.stopPropagation()}
    >
      <div className="playlist-modal-header">
        <div>
          <span className="section-kicker">
            YOUR COLLECTION
          </span>
          <h2>Добавить в плейлист</h2>
        </div>

        <button
          type="button"
          className="playlist-modal-close"
          onClick={() => setTrackToAddToPlaylist(null)}
          aria-label="Закрыть"
        >
          ✕
        </button>
      </div>

      <div className="playlist-modal-label">
        Выбери плейлист:
      </div>

      <div className="playlist-picker-list">
        {playlists.length === 0 ? (
          <p className="empty-message">
            У тебя пока нет плейлистов.
          </p>
        ) : (
          playlists.map((playlist) => (
            <button
              key={playlist.id}
              type="button"
              className="playlist-picker-item"
              onClick={() => {
  const isMultiple = trackToAddToPlaylist === "multiple";

  const trackIds = isMultiple
    ? selectedTrackIds
    : [trackToAddToPlaylist];

  const newTrackIds = trackIds.filter(
    (id): id is string =>
      id !== null &&
      !playlist.trackIds.includes(id) &&
      tracks.some((track) => track.id === id)
  );

  if (newTrackIds.length === 0) {
    alert("Эти треки уже есть в плейлисте.");
    return;
  }

  setPlaylists((previous) =>
    previous.map((item) =>
      item.id === playlist.id
        ? {
            ...item,
            trackIds: [...item.trackIds, ...newTrackIds],
          }
        : item
    )
  );

  if (isMultiple) {
    setSelectedTrackIds([]);
  }

  setTrackToAddToPlaylist(null);
}}
            >
              <span>{playlist.name}</span>
              <span>＋</span>
            </button>
          ))
        )}
      </div>

      <div className="playlist-modal-footer">
        <button
          type="button"
          className="secondary-button"
          onClick={() => setTrackToAddToPlaylist(null)}
        >
          Отмена
        </button>
      </div>
    </div>
  </div>
)}

      {/* EDIT TRACK MODAL */}

{editingTrackId && (
  <div
    className="playlist-modal-overlay"
    onClick={closeTrackEditModal}
  >
    <form
      className="playlist-modal"
      onSubmit={saveTrackEdits}
      onClick={(event) => event.stopPropagation()}
    >
      <div className="playlist-modal-header">
        <div>
          <span className="section-kicker">YOUR MUSIC</span>
          <h2>Редактировать трек</h2>
        </div>

        <button
          type="button"
          className="playlist-modal-close"
          onClick={closeTrackEditModal}
          aria-label="Закрыть"
        >
          ✕
        </button>
      </div>

      <label className="playlist-modal-label">
        Название
        <input
          className="playlist-modal-input"
          type="text"
          value={trackTitleDraft}
          onChange={(event) =>
            setTrackTitleDraft(event.target.value)
          }
          maxLength={200}
          required
        />
      </label>

      <label className="playlist-modal-label">
        Исполнитель
        <input
          className="playlist-modal-input"
          type="text"
          value={trackArtistDraft}
          onChange={(event) =>
            setTrackArtistDraft(event.target.value)
          }
          maxLength={200}
          required
        />
      </label>

      <div className="playlist-modal-footer">
        <button
          type="button"
          className="secondary-button"
          onClick={closeTrackEditModal}
        >
          Отмена
        </button>

        <button type="submit" className="primary-button">
          Сохранить
        </button>
      </div>
    </form>
  </div>
)}

      {/* DELETE PLAYLIST MODAL */}

      {playlistToDelete && (
        <div
          className="delete-modal-overlay"
          onClick={cancelDeletePlaylist}
        >
          <div
            className="delete-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="delete-modal-icon">!</div>

            <span className="section-kicker">
              DELETE PLAYLIST
            </span>

            <h2>Удалить плейлист?</h2>

            <p>
              Плейлист будет удалён. Это действие нельзя отменить.
            </p>

            <div className="delete-modal-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={cancelDeletePlaylist}
              >
                Отмена
              </button>

              <button
                type="button"
                className="delete-confirm-button"
                onClick={confirmDeletePlaylist}
              >
                Удалить
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE TRACK MODAL */}

      {trackToDelete && (
        <div
          className="delete-modal-overlay"
          onClick={() => setTrackToDelete(null)}
        >
          <div
            className="delete-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="delete-modal-icon">!</div>

            <span className="section-kicker">
              DELETE TRACK
            </span>

            <h2>Удалить трек?</h2>

            <p>
              Ты действительно хочешь удалить
              «{tracks.find((track) => track.id === trackToDelete)?.title}»?
              Это действие нельзя отменить.
            </p>

            <div className="delete-modal-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => setTrackToDelete(null)}
              >
                Отмена
              </button>

              <button
                type="button"
                className="delete-confirm-button"
                onClick={async () => {
  if (trackToDelete !== null) {
    await deleteTrack(trackToDelete);
  }

  setTrackToDelete(null);
}}
              >
                Удалить
              </button>
            </div>
          </div>
        </div>
      )}

{/* LYRICS MODAL */}

{isLyricsOpen && activeTrack && (
  <div
    className="playlist-modal-overlay"
    onClick={() => setIsLyricsOpen(false)}
  >
    <div
      className="playlist-modal lyrics-modal"
      onClick={(event) => event.stopPropagation()}
    >
      <div className="playlist-modal-header">
        <div>
          <span className="section-kicker">
            LYRICS
          </span>

          <h2>{activeTrack?.title ?? ""}</h2>
<p>{activeTrack?.artist ?? ""}</p>
        </div>

        <button
          type="button"
          className="playlist-modal-close"
          onClick={() => setIsLyricsOpen(false)}
        >
          ✕
        </button>
      </div>

<button
  type="button"
  className="secondary-button"
  onClick={findLyrics}
  disabled={lyricsLoading}
>
  {lyricsLoading ? "Ищу..." : "Найти текст автоматически"}
</button>

{lyricsMessage && (
  <p>{lyricsMessage}</p>
)}

      <div className="synced-lyrics">
  {syncedLines.length > 0 ? (
    syncedLines.map((line, index) => (
      <p
        key={`${line.time}-${index}`}
        className={
          index === activeLyricIndex
            ? "synced-lyric active"
            : "synced-lyric"
        }
      >
        {line.text}
      </p>
    ))
  ) : (
    <textarea
      className="playlist-modal-textarea lyrics-textarea"
      placeholder="Вставь сюда текст песни..."
      value={lyricsDraft}
      onChange={(event) => setLyricsDraft(event.target.value)}
      rows={12}
    />
  )}
</div>

      <div className="playlist-modal-footer">
        <button
          type="button"
          className="secondary-button"
          onClick={() => setIsLyricsOpen(false)}
        >
          Закрыть
        </button>

        <button
          type="button"
          className="primary-button"
          onClick={saveLyrics}
        >
          Сохранить текст
        </button>
      </div>
    </div>
  </div>
)}
      {/* PLAYER */}

      <footer className="player">
        <div className="now-playing">
          <div
            className={`mini-cover ${
              activeTrack?.color ?? ""
            }`}
          >
            {activeTrack?.coverImage ? (
              <img
                src={activeTrack.coverImage}
                alt={`Обложка: ${activeTrack.title}`}
              />
            ) : (
              activeTrack?.icon ?? "猫"
            )}
          </div>

          <div className="now-playing-info">
            <strong>
              {activeTrack?.title ??
                "Ничего не воспроизводится"}
            </strong>

            <small>
              {activeTrack?.artist ??
                "Выбери трек из своей библиотеки"}
            </small>
          </div>

          <button
            type="button"
            className={`like ${
              activeTrack &&
              favorites.includes(activeTrack?.id ?? "")
                ? "active"
                : ""
            }`}
            disabled={!activeTrack}
            onClick={() => {
              if (activeTrack) {
                toggleFavorite(activeTrack.id);
              }
            }}
            title="Избранное"
          >
            {activeTrack &&
            favorites.includes(activeTrack?.id ?? "")
              ? "♥"
              : "♡"}
          </button>
        </div>

        {/* PLAYER CONTROLS */}

        <div className="player-controls">
          <div className="control-buttons">
            <button
              type="button"
              className={
                isShuffle ? "control-active" : ""
              }
              title="Перемешивание"
              onClick={toggleShuffle}
            >
              ⇄
            </button>

            <button
              type="button"
              title="Предыдущий трек"
              onClick={previousTrack}
            >
              |◀
            </button>

            <button
              type="button"
              className="play-button"
              onClick={togglePlay}
              disabled={tracks.length === 0}
            >
              {isPlaying ? "Ⅱ" : "▶"}
            </button>

            <button
              type="button"
              title="Следующий трек"
              onClick={nextTrack}
            >
              ▶|
            </button>

            <button
              type="button"
              className={
                repeatMode !== "off"
                  ? "control-active"
                  : ""
              }
              title={
                repeatMode === "off"
                  ? "Повтор выключен"
                  : repeatMode === "all"
                  ? "Повтор очереди"
                  : "Повтор одного трека"
              }
              onClick={toggleRepeat}
            >
              {repeatMode === "one" ? "↻¹" : "↻"}
            </button>
          <button
             type="button"
             title="Текст песни"
             disabled={!activeTrack}
             onClick={openLyrics}
          >
              Lyrics
            </button>
            <button
              type="button"
              title="Остановить"
              onClick={stopPlayback}
            >
              ■
            </button>
          </div>

          {/* PROGRESS */}

          <div className="progress">
            <span>{formatTime(progress)}</span>

            <input
              className="seek-slider"
              type="range"
              min="0"
              max={duration || 0}
              step="0.1"
              value={Math.min(progress, duration || 0)}
              disabled={!duration}
              onChange={(event) =>
                seekTrack(Number(event.target.value))
              }
            />

            <span>{formatTime(duration)}</span>
          </div>
        </div>

        {/* VOLUME */}

        <div className="volume">
          <span>♫</span>

          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={volume}
            onChange={(event) =>
              setVolume(Number(event.target.value))
            }
          />

          <span className="volume-value">
            {Math.round(volume * 100)}%
          </span>
        </div>
      </footer>

{/* AUDIO ELEMENT */}

      <audio
        ref={audioRef}
        onEnded={() => {
          if (repeatMode === "one") {
            const audio = audioRef.current;

            if (audio) {
              audio.currentTime = 0;

              audio.play().catch(() => {
                setIsPlaying(false);
              });
            }

            return;
          }

          nextTrack();
        }}
        onPause={() => setIsPlaying(false)}
        onPlay={() => setIsPlaying(true)}
        onTimeUpdate={() => {
          const audio = audioRef.current;

          if (audio) {
  setProgress(audio.currentTime);
  setCurrentTime(audio.currentTime);
  setDuration(audio.duration || 0);
}
        }}
        onLoadedMetadata={() => {
          const audio = audioRef.current;

          if (audio) {
            setDuration(audio.duration);
          }
        }}
        onError={() => {
  const audio = audioRef.current;

  setIsPlaying(false);

  if (audio?.error) {
    console.error(
      "Ошибка воспроизведения аудио:",
      audio.error.message
    );

    alert(
      "Не удалось воспроизвести аудиофайл. Возможно, файл повреждён или имеет неподдерживаемый формат."
    );
  }
}}
      />
    </div>
  );
}



type LyricLine = {
  time: number;
  text: string;
};

function parseSyncedLyrics(lyrics: string): LyricLine[] {
  // Формат LRCLIB с временными метками в миллисекундах
  try {
    const data = JSON.parse(lyrics);

    if (Array.isArray(data.lines)) {
      return data.lines
        .filter(
          (line: any) =>
            typeof line.start_ms === "number" &&
            typeof line.text === "string"
        )
        .map((line: any) => ({
          time: line.start_ms / 1000,
          text: line.text.trim(),
        }))
        .sort((a: LyricLine, b: LyricLine) => a.time - b.time);
    }
  } catch {
    // Если это не JSON, пробуем формат LRC ниже.
  }

  // Обычный формат LRC
  return lyrics
    .split("\n")
    .flatMap((line) => {
      const match = line.match(
        /^\[(\d{2}):(\d{2})(?:\.(\d{1,3}))?\](.*)$/
      );

      if (!match) return [];

      const minutes = Number(match[1]);
      const seconds = Number(match[2]);
      const fraction = match[3] || "0";

      const milliseconds = Number(
        fraction.padEnd(3, "0")
      );

      return [{
        time:
          minutes * 60 +
          seconds +
          milliseconds / 1000,
        text: match[4].trim(),
      }];
    })
    .sort((a, b) => a.time - b.time);
}


export default App;