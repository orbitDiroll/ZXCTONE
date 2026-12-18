import React from "react";
import {
  isDiscordActivity,
  readyDiscordSdk,
  discordSdk,
} from "./discord";
import "./App.css";

/* =========================================
   TYPES
========================================= */

type LocalTrack = {
  id: string;
  title: string;
  artist: string;
  color: string;
  icon: string;
  url: string;
  blob: Blob;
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
  console.log("ZXCTONE: Р·Р°РїСѓС‰РµРЅРѕ РІРЅСѓС‚СЂРё Discord");
} else {
  console.log("ZXCTONE: РѕР±С‹С‡РЅС‹Р№ Р±СЂР°СѓР·РµСЂ");
}

  React.useEffect(() => {
    if (!isDiscordActivity || !discordSdk) {
      console.info("Discord SDK: РѕР±С‹С‡РЅС‹Р№ СЂРµР¶РёРј Р±СЂР°СѓР·РµСЂР°");
      return;
    }

    async function setupDiscordAuth() {
      try {
  console.log("AUTH 1: РЅР°С‡Р°Р»Рѕ Р°РІС‚РѕСЂРёР·Р°С†РёРё");

  await readyDiscordSdk();

  console.log("AUTH 2: Discord SDK РіРѕС‚РѕРІ");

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
          throw new Error("РћС€РёР±РєР° РѕР±РјРµРЅР° РєРѕРґР° Р°РІС‚РѕСЂРёР·Р°С†РёРё");
        }

        const data: { access_token?: string } =
          await response.json();

        if (!data.access_token) {
          throw new Error("Discord РЅРµ РІРµСЂРЅСѓР» С‚РѕРєРµРЅ");
        }
        setDiscordAccessToken(data.access_token);
        await discordSdk!.commands.authenticate({
          access_token: data.access_token,
        });

        console.info("Discord SDK: Р°РІС‚РѕСЂРёР·Р°С†РёСЏ СѓСЃРїРµС€РЅР°");
      } catch (error) {
        console.error("Discord SDK: РѕС€РёР±РєР° Р°РІС‚РѕСЂРёР·Р°С†РёРё", error);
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

  const [tracks, setTracks] = React.useState<LocalTrack[]>([]);
  const [editingTrackId, setEditingTrackId] =
  React.useState<string | null>(null);

const [trackTitleDraft, setTrackTitleDraft] =
  React.useState("");

const [trackArtistDraft, setTrackArtistDraft] =
  React.useState("");
  const [discordAccessToken, setDiscordAccessToken] =
  React.useState<string | null>(null);

const API_URL = isDiscordActivity
  ? ""
  : import.meta.env.VITE_API_URL || "";

async function apiRequest(
  endpoint: string,
  options: RequestInit = {}
) {
  if (!discordAccessToken) {
    throw new Error("РЎРЅР°С‡Р°Р»Р° РІРѕР№РґРё С‡РµСЂРµР· Discord");
  }

  const response = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers: {
      ...options.headers,
      Authorization: `Bearer ${discordAccessToken}`,
    },
  });

  if (!response.ok) {
    throw new Error("РћС€РёР±РєР° РѕР±СЂР°С‰РµРЅРёСЏ Рє СЃРµСЂРІРµСЂСѓ");
  }

  if (endpoint.endsWith("/audio")) {
  return response;
}

return response.json();
}

  const [searchQuery, setSearchQuery] = React.useState("");
  const [activePage, setActivePage] = React.useState("home");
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

  const [equalizerBars, setEqualizerBars] = React.useState<number[]>(
    Array(24).fill(3)
  );
  const [bassLevel, setBassLevel] = React.useState(0);

  const audioContextRef = React.useRef<AudioContext | null>(null);

  const analyserRef = React.useRef<AnalyserNode | null>(null);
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
  const filteredTracks = tracks.filter((track) => {
  const query = searchQuery.trim().toLowerCase();

  return (
    track.title.toLowerCase().includes(query) ||
    track.artist.toLowerCase().includes(query)
  );
});

  /* ---------------------------------------
   ZXC CAT ANIMATION
--------------------------------------- */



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

  /* ---------------------------------------
     REFS
  --------------------------------------- */

  const audioRef = React.useRef<HTMLAudioElement>(null);
  /* ---------------------------------------
   AUDIO ANALYZER SETUP
--------------------------------------- */

React.useEffect(() => {
  const audio = audioRef.current;

  if (!audio || sourceRef.current) return;

  try {
    const context = new AudioContext();
    const analyser = context.createAnalyser();

    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.8;

    const source = context.createMediaElementSource(audio);

    sourceRef.current = source;
    audioContextRef.current = context;
    analyserRef.current = analyser;

    source.connect(analyser);
    analyser.connect(context.destination);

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

      if (context && context.state !== "closed") {
        void context.close().catch((error) => {
          console.error("РќРµ СѓРґР°Р»РѕСЃСЊ Р·Р°РєСЂС‹С‚СЊ AudioContext:", error);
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

    // РћР±РЅРѕРІР»СЏРµРј React-СЃРѕСЃС‚РѕСЏРЅРёРµ РЅРµ С‡Р°С‰Рµ 15 СЂР°Р· РІ СЃРµРєСѓРЅРґСѓ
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

  if (isPlaying) {
    animationId = window.requestAnimationFrame(animate);
  } else {
    setEqualizerBars(Array(24).fill(3));
  }

  return () => {
    window.cancelAnimationFrame(animationId);
  };
}, [isPlaying]);

/* ---------------------------------------
     DERIVED DATA
  --------------------------------------- */

const activeTrack = tracks.find(
  (track) => track.id === currentTrackId
);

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

// РђР’РўРћРџР РћРљР РЈРўРљРђ РЎРўР РћРљ РўР•РљРЎРўРђ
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
  .map((id) => tracks.find((track) => track.id === id))
  .filter((track): track is LocalTrack => Boolean(track));

const upcomingTracks = playbackQueue
  .map((id) => tracks.find((track) => track.id === id))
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
        }) => {
          const response = await apiRequest(
            `/api/tracks/${track.id}/audio`
          );

          const blob = await response.blob();
          const url = URL.createObjectURL(blob);

          return {
            id: track.id,
            title: track.title,
            artist: track.artist || "РќРµРёР·РІРµСЃС‚РЅС‹Р№ РёСЃРїРѕР»РЅРёС‚РµР»СЊ",
            color: "violet",
            icon: "в™«",
            url,
            blob,
          };
        })
      );

      if (cancelled) {
        restoredTracks.forEach((track) =>
          URL.revokeObjectURL(track.url)
        );
        return;
      }

      restoredTracks.forEach((track) =>
        objectUrlsRef.current.add(track.url)
      );

      setTracks(restoredTracks);
    } catch (error) {
      console.error("РќРµ СѓРґР°Р»РѕСЃСЊ Р·Р°РіСЂСѓР·РёС‚СЊ РјСѓР·С‹РєСѓ РёР· РѕР±Р»Р°РєР°:", error);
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
      console.error("РќРµ СѓРґР°Р»РѕСЃСЊ СЃРѕС…СЂР°РЅРёС‚СЊ РїР»РµР№Р»РёСЃС‚С‹:", error);

      alert(
        "РќРµ С…РІР°С‚Р°РµС‚ РјРµСЃС‚Р° РґР»СЏ СЃРѕС…СЂР°РЅРµРЅРёСЏ РѕР±Р»РѕР¶РµРє. РџРѕРїСЂРѕР±СѓР№ РёР·РѕР±СЂР°Р¶РµРЅРёРµ РјРµРЅСЊС€РµРіРѕ СЂР°Р·РјРµСЂР°."
      );
    }
  }, [playlists]);

  React.useEffect(() => {
    localStorage.setItem(VOLUME_KEY, String(volume));

    if (audioRef.current) {
      audioRef.current.volume = volume;
    }
  }, [volume]);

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
    alert("Р’С‹Р±РµСЂРё MP3-С„Р°Р№Р».");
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
        : "РќРµРёР·РІРµСЃС‚РЅС‹Р№ РёСЃРїРѕР»РЅРёС‚РµР»СЊ";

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
        icon: "в™«",
        url: URL.createObjectURL(file),
        blob: file,
      });
    }

    uploadedTracks.forEach((track) => {
      objectUrlsRef.current.add(track.url);
    });

    setTracks((previous) => [
      ...previous,
      ...uploadedTracks,
    ]);

    void Promise.all(
      uploadedTracks.map(async (track) => {
        if (lyricsByTrack[track.id]) return;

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
      })
    );
  } catch (error) {
    console.error("РћС€РёР±РєР° Р·Р°РіСЂСѓР·РєРё РјСѓР·С‹РєРё:", error);
    alert("РќРµ СѓРґР°Р»РѕСЃСЊ Р·Р°РіСЂСѓР·РёС‚СЊ РјСѓР·С‹РєСѓ РІ РѕР±Р»Р°РєРѕ.");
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
    alert("Р—Р°РїРѕР»РЅРё РЅР°Р·РІР°РЅРёРµ Рё РёСЃРїРѕР»РЅРёС‚РµР»СЏ");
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
    console.error("РћС€РёР±РєР° СЂРµРґР°РєС‚РёСЂРѕРІР°РЅРёСЏ С‚СЂРµРєР°:", error);
    alert("РќРµ СѓРґР°Р»РѕСЃСЊ РёР·РјРµРЅРёС‚СЊ С‚СЂРµРє");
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

    // РЈРґР°Р»СЏРµРј С‚СЂРµРє РёР· Р±РёР±Р»РёРѕС‚РµРєРё
    setTracks((previous) =>
      previous.filter((track) => track.id !== trackId)
    );

    // РЈРґР°Р»СЏРµРј РёР· РёР·Р±СЂР°РЅРЅРѕРіРѕ
    setFavorites((previous) =>
      previous.filter((id) => id !== trackId)
    );

    // РЈРґР°Р»СЏРµРј РёР· РёСЃС‚РѕСЂРёРё
    setRecentTrackIds((previous) =>
      previous.filter((id) => id !== trackId)
    );

    // РЈРґР°Р»СЏРµРј РёР· РІСЃРµС… РїР»РµР№Р»РёСЃС‚РѕРІ
    setPlaylists((previous) =>
      previous.map((playlist) => ({
        ...playlist,
        trackIds: playlist.trackIds.filter(
          (id) => id !== trackId
        ),
      }))
    );

    // РЈРґР°Р»СЏРµРј РёР· РѕС‡РµСЂРµРґРё
    setPlaybackQueue((previous) =>
      previous.filter((id) => id !== trackId)
    );

    // РЈРґР°Р»СЏРµРј РёР· РёСЃС‚РѕСЂРёРё РІРѕСЃРїСЂРѕРёР·РІРµРґРµРЅРёСЏ
   setPlaybackHistory((previous) =>
   previous.filter((id) => id !== trackId)
    );

    // РЈРґР°Р»СЏРµРј РёР· РёСЃС‚РѕС‡РЅРёРєР° РїРѕРІС‚РѕСЂР°
    setRepeatSourceIds((previous) =>
      previous.filter((id) => id !== trackId)
    );

    // Р•СЃР»Рё СѓРґР°Р»СЏРµРјС‹Р№ С‚СЂРµРє СЃРµР№С‡Р°СЃ РёРіСЂР°РµС‚
    if (currentTrackId === trackId) {
      stopPlayback();
    }

    // РћСЃРІРѕР±РѕР¶РґР°РµРј URL Р°СѓРґРёРѕС„Р°Р№Р»Р°
    URL.revokeObjectURL(trackToRemove.url);
objectUrlsRef.current.delete(trackToRemove.url);

  } catch (error) {
    console.error("РћС€РёР±РєР° СѓРґР°Р»РµРЅРёСЏ С‚СЂРµРєР°:", error);
    alert("РќРµ СѓРґР°Р»РѕСЃСЊ СѓРґР°Р»РёС‚СЊ С‚СЂРµРє.");
  }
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
      const exactResult = await exactResponse.json();
      const exactLyrics =
        exactResult.syncedLyrics || exactResult.plainLyrics;

      if (exactLyrics) return exactLyrics;
    }

    let results: any[] = [];

    const searchParams = new URLSearchParams({
      track_name: title,
      artist_name: artist,
    });

    const searchResponse = await fetch(
      `/lrclib/api/search?${searchParams}`
    );

    if (searchResponse.ok) {
      const data = await searchResponse.json();
      if (Array.isArray(data)) results = data;
    }

    if (results.length === 0) {
      const fallbackParams = new URLSearchParams({
        q: `${title} ${artist}`,
      });

      const fallbackResponse = await fetch(
        `/lrclib/api/search?${fallbackParams}`
      );

      if (fallbackResponse.ok) {
        const data = await fallbackResponse.json();
        if (Array.isArray(data)) results = data;
      }
    }

    const candidate = results.find(
      (item: any) => item.syncedLyrics || item.plainLyrics
    );

    if (!candidate) return null;

    return candidate.syncedLyrics || candidate.plainLyrics;
  } catch (error) {
    console.error("РћС€РёР±РєР° Р°РІС‚РѕРјР°С‚РёС‡РµСЃРєРѕРіРѕ РїРѕРёСЃРєР° С‚РµРєСЃС‚Р°:", error);
    return null;
  }
}

async function findLyrics() {
  if (!activeTrack) return;

  setLyricsLoading(true);
  setLyricsMessage("РС‰РµРј С‚РµРєСЃС‚ РїРµСЃРЅРё...");

  try {
    const lyrics = await searchLyrics(
      activeTrack.title.trim(),
      activeTrack.artist.trim()
    );

    if (lyrics) {
      setLyricsDraft(lyrics);
      setLyricsMessage("РўРµРєСЃС‚ РЅР°Р№РґРµРЅ!");
    } else {
      setLyricsMessage("РўРµРєСЃС‚ РїРµСЃРЅРё РЅРµ РЅР°Р№РґРµРЅ.");
    }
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
  const track = tracks[index];

  if (!track) return;

  if (audioContextRef.current?.state === "suspended") {
  audioContextRef.current.resume().catch((error) => {
    console.error("РќРµ СѓРґР°Р»РѕСЃСЊ Р·Р°РїСѓСЃС‚РёС‚СЊ AudioContext:", error);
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

  if (currentTrackId === track.id && audioRef.current) {
    audioRef.current.currentTime = 0;

    audioRef.current.play().catch(() => {
      setIsPlaying(false);
    });
  } else {
    setCurrentTrackId(track.id);
  }
}
  /* ---------------------------------------
     PLAY TRACK
  --------------------------------------- */

  function playTrack(index: number) {
    const track = tracks[index];

    if (!track) return;

    const ids = tracks.map((item) => item.id);

    const remaining = ids.filter(
      (id) => id !== track.id
    );

    setRepeatSourceIds(ids);

    setPlaybackQueue(
      isShuffle ? shuffleArray(remaining) : remaining
    );

    startTrack(index);
  }

  /* ---------------------------------------
     LOAD TRACK INTO AUDIO
  --------------------------------------- */

 React.useEffect(() => {
  if (!currentTrackId) return;

  const track = tracks.find(
    (item) => item.id === currentTrackId
  );

  const audio = audioRef.current;

  if (!track || !audio) return;

  audio.src = track.url;
  audio.volume = volume;

  audio.load();

  audio.play().catch((error) => {
    console.error("РќРµ СѓРґР°Р»РѕСЃСЊ РІРѕСЃРїСЂРѕРёР·РІРµСЃС‚Рё С‚СЂРµРє:", error);
    setIsPlaying(false);
  });
}, [currentTrackId]);

  /* ---------------------------------------
     NEXT TRACK
  --------------------------------------- */

 
function nextTrack() {
  if (tracks.length === 0) return;

  const remaining = [...playbackQueue];

  // РС‰РµРј СЃР»РµРґСѓСЋС‰РёР№ СЃСѓС‰РµСЃС‚РІСѓСЋС‰РёР№ С‚СЂРµРє РІ РѕС‡РµСЂРµРґРё
  while (remaining.length > 0) {
    const nextId = remaining.shift()!;

    const nextIndex = tracks.findIndex(
      (track) => track.id === nextId
    );

    if (nextIndex !== -1) {
      setPlaybackQueue(remaining);
      startTrack(nextIndex);
      return;
    }
  }

  // Р•СЃР»Рё РѕС‡РµСЂРµРґСЊ Р·Р°РєРѕРЅС‡РёР»Р°СЃСЊ Рё РІРєР»СЋС‡С‘РЅ Repeat All
  if (repeatMode === "all" && repeatSourceIds.length > 0) {
    const validIds = repeatSourceIds.filter((id) =>
      tracks.some((track) => track.id === id)
    );

    if (validIds.length > 0) {
      const currentPosition = validIds.indexOf(currentTrackId ?? "");

      let orderedIds: string[];

      if (isShuffle) {
        orderedIds = shuffleArray(
          validIds.filter((id) => id !== currentTrackId)
        );

        // Р•СЃР»Рё РІ РёСЃС‚РѕС‡РЅРёРєРµ С‚РѕР»СЊРєРѕ РѕРґРёРЅ С‚СЂРµРє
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

        const nextIndex = tracks.findIndex(
          (track) => track.id === nextId
        );

        if (nextIndex !== -1) {
          setPlaybackQueue(orderedIds);
          startTrack(nextIndex);
          return;
        }
      }

      const [nextId, ...newQueue] = orderedIds;

      const nextIndex = tracks.findIndex(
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


  /* ---------------------------------------
     PREVIOUS TRACK
  --------------------------------------- */

 
function previousTrack() {
  const audio = audioRef.current;

  if (audio && audio.currentTime > 3) {
    audio.currentTime = 0;
    return;
  }

  const history = [...playbackHistory];

  while (history.length > 0) {
    const previousId = history.pop()!;

    const previousIndex = tracks.findIndex(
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
    const audio = audioRef.current;

    if (!audio) return;

    if (isPlaying) {
      audio.pause();
      return;
    }

    if (
  currentTrackId &&
  tracks.some((track) => track.id === currentTrackId)
) {
      if (audioContextRef.current?.state === "suspended") {
  audioContextRef.current.resume();
}
      audio.play().catch(() => {
        setIsPlaying(false);
      });

      return;
    }

    if (tracks.length > 0) {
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
    if (!tracks.some((track) => track.id === trackId)) {
      return;
    }

    if (
      playbackQueue.includes(trackId) ||
      currentTrackId === trackId
    ) {
      alert("Р­С‚РѕС‚ С‚СЂРµРє СѓР¶Рµ РЅР°С…РѕРґРёС‚СЃСЏ РІ РѕС‡РµСЂРµРґРё.");
      return;
    }

    setPlaybackQueue((previous) => [
      ...previous,
      trackId,
    ]);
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

  /* ---------------------------------------
     SEEK
  --------------------------------------- */

  function seekTrack(value: number) {
    setProgress(value);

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
      alert("Р’С‹Р±РµСЂРё РёР·РѕР±СЂР°Р¶РµРЅРёРµ.");
      return;
    }

    if (file.size > 500 * 1024) {
      alert("Р’С‹Р±РµСЂРё РёР·РѕР±СЂР°Р¶РµРЅРёРµ СЂР°Р·РјРµСЂРѕРј РґРѕ 500 РљР‘.");
      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      if (typeof reader.result === "string") {
        setPlaylistCoverImage(reader.result);
      }
    };

    reader.onerror = () => {
      alert("РќРµ СѓРґР°Р»РѕСЃСЊ РїСЂРѕС‡РёС‚Р°С‚СЊ РёР·РѕР±СЂР°Р¶РµРЅРёРµ.");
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
    alert("Р’РІРµРґРё РЅР°Р·РІР°РЅРёРµ РїР»РµР№Р»РёСЃС‚Р°.");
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

  function addTrackToPlaylist(trackId: string) {
    if (!selectedPlaylistId) {
      alert("РЎРЅР°С‡Р°Р»Р° РІС‹Р±РµСЂРё РїР»РµР№Р»РёСЃС‚.");
      return;
    }

    const playlist = playlists.find(
      (item) => item.id === selectedPlaylistId
    );

    if (!playlist) return;

    if (playlist.trackIds.includes(trackId)) {
      alert("Р­С‚РѕС‚ С‚СЂРµРє СѓР¶Рµ РµСЃС‚СЊ РІ РїР»РµР№Р»РёСЃС‚Рµ.");
      return;
    }

    setPlaylists((previous) =>
      previous.map((item) =>
        item.id === selectedPlaylistId
          ? {
              ...item,
              trackIds: [...item.trackIds, trackId],
            }
          : item
      )
    );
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
      tracks.some((track) => track.id === id)
    );

    if (validIds.length === 0) {
      alert("Р’ СЌС‚РѕРј РїР»РµР№Р»РёСЃС‚Рµ РїРѕРєР° РЅРµС‚ РґРѕСЃС‚СѓРїРЅС‹С… С‚СЂРµРєРѕРІ.");
      return;
    }

    const firstIndex = tracks.findIndex(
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
  className="app player-background"
  style={{
    ["--bass-level" as any]: bassLevel,
  }}
>

      {/* SIDEBAR */}

      <aside className="sidebar">

        <a className="logo" href="#home">
          <span className="logo-icon">зЊ«</span>

          <span>
            zxc<span className="logo-light">tone.</span>
          </span>
        </a>

        <div className="menu-label">
          РќРђР’РР“РђР¦РРЇ
        </div>

       <nav>
  <button
    className={`nav-item ${activePage === "home" ? "active" : ""}`}
    onClick={() => setActivePage("home")}
  >
    <span>вЊ‚</span>
    <span>Р“Р»Р°РІРЅР°СЏ</span>
  </button>

  <button
    className={`nav-item ${activePage === "music" ? "active" : ""}`}
    onClick={() => setActivePage("music")}
  >
    <span>в™«</span>
    <span>Р‘РёР±Р»РёРѕС‚РµРєР°</span>
  </button>

  <button
    className={`nav-item ${activePage === "playlists" ? "active" : ""}`}
    onClick={() => setActivePage("playlists")}
  >
    <span>в–¤</span>
    <span>РџР»РµР№Р»РёСЃС‚С‹</span>
  </button>

  <button
    className={`nav-item ${activePage === "queue" ? "active" : ""}`}
    onClick={() => setActivePage("queue")}
  >
    <span>в·</span>
    <span>РћС‡РµСЂРµРґСЊ</span>
  </button>
</nav>

<div className="menu-label collection-label">
  РњРћРЇ РљРћР›Р›Р•РљР¦РРЇ
</div>

<nav>
  <button
    className={`nav-item ${activePage === "favorites" ? "active" : ""}`}
    onClick={() => setActivePage("favorites")}
  >
    <span>в™Ў</span>
    <span>РР·Р±СЂР°РЅРЅРѕРµ</span>
  </button>

  <button
    className={`nav-item ${activePage === "recent" ? "active" : ""}`}
    onClick={() => setActivePage("recent")}
  >
    <span>в—·</span>
    <span>РСЃС‚РѕСЂРёСЏ</span>
  </button>
</nav>

        <div className="sidebar-library">
          <div className="sidebar-library-heading">
            <span>РњРћРЇ РњРЈР—Р«РљРђ</span>
            <span>{tracks.length}</span>
          </div>

          {tracks.slice(0, 4).map((track) => {
            const index = tracks.findIndex(
              (item) => item.id === track.id
            );

            return (
              <button
                className="sidebar-track"
                type="button"
                key={track.id}
                onClick={() => playTrack(index)}
              >
                <span className="sidebar-track-icon">
                  в™«
                </span>

                <span>{track.title}</span>
              </button>
            );
          })}

          {tracks.length === 0 && (
            <p className="sidebar-empty">
              РџРѕРєР° РїСѓСЃС‚Рѕ
            </p>
          )}
        </div>

        <div className="sidebar-bottom">
          <div className="profile-avatar">Z</div>

          <div className="profile-info">
            <strong>ZxcTone</strong>
            <small>Music space</small>
          </div>

          <span className="settings">вљ™</span>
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

            <span className="top-avatar">Z</span>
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
              РўРІРѕР№ Р·РІСѓРє.
              <br />
              РўРІРѕРё РїСЂР°РІРёР»Р°.
            </h1>

            <p>
              РЎРѕР±РёСЂР°Р№ Р»СЋР±РёРјСѓСЋ РјСѓР·С‹РєСѓ, СЃРѕР·РґР°РІР°Р№ РїР»РµР№Р»РёСЃС‚С‹
              <br />
              Рё РїРѕРіСЂСѓР¶Р°Р№СЃСЏ РІ СЃРѕР±СЃС‚РІРµРЅРЅСѓСЋ Р°С‚РјРѕСЃС„РµСЂСѓ.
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
              <span>пј‹</span> Р”РѕР±Р°РІРёС‚СЊ РјСѓР·С‹РєСѓ
            </button>
          </div>

          <div className="hero-art">
            <div className="art-orbit orbit-one" />
            <div className="art-orbit orbit-two" />

            <div className="art-disc">
              <span>зЊ«</span>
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
 <div className={`now-playing-cover zxc-cat-wrap ${isPlaying ? "cat-playing" : "cat-paused"}`}>
  <div className="zxc-cat" role="img" aria-label="ZXC Cat" />
</div>

          <div className="now-playing-details">
            <span className="section-kicker">
              NOW PLAYING
            </span>

            <h2>
              {activeTrack?.title ??
                "РџРѕРєР° РЅРёС‡РµРіРѕ РЅРµ РёРіСЂР°РµС‚"}
            </h2>

            <p>
              {activeTrack?.artist ??
                "Р’С‹Р±РµСЂРё С‚СЂРµРє РёР· СЃРІРѕРµР№ Р±РёР±Р»РёРѕС‚РµРєРё"}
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
        РЎРёРЅС…СЂРѕРЅРёР·РёСЂРѕРІР°РЅРЅС‹Р№ С‚РµРєСЃС‚ РїРѕРєР° РЅРµРґРѕСЃС‚СѓРїРµРЅ
      </p>
    )}
  </div>
)}

            {activeTrack && (
              <span className="now-playing-status">
                {isPlaying
                  ? "в—Џ РЎРµР№С‡Р°СЃ РёРіСЂР°РµС‚"
                  : "в…Ў РќР° РїР°СѓР·Рµ"}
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
            <div className="stat-icon">в™«</div>

            <div>
              <strong>{tracks.length}</strong>
              <span>Р’СЃРµРіРѕ С‚СЂРµРєРѕРІ</span>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon">в–¤</div>

            <div>
              <strong>{playlists.length}</strong>
              <span>РџР»РµР№Р»РёСЃС‚РѕРІ</span>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon">в™Ў</div>

            <div>
              <strong>{favoriteTracks.length}</strong>
              <span>Р’ РёР·Р±СЂР°РЅРЅРѕРј</span>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon">в—·</div>

            <div>
              <strong>{recentTracks.length}</strong>
              <span>РќРµРґР°РІРЅРѕ СЃР»СѓС€Р°Р»</span>
            </div>
          </div>
        </section>

        {/* QUICK ACTIONS */}

        <section className="quick-actions">
          <div>
            <span className="section-kicker">
              QUICK ACCESS
            </span>

            <h2>РўРІРѕСЏ РјСѓР·С‹РєР° РїРѕРґ СЂСѓРєРѕР№</h2>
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
              <span>пј‹</span>
              <strong>Р”РѕР±Р°РІРёС‚СЊ РјСѓР·С‹РєСѓ</strong>
              <small>Р—Р°РіСЂСѓР·РёС‚СЊ Р°СѓРґРёРѕС„Р°Р№Р»С‹</small>
            </button>

            <button
              type="button"
             onClick={() => setActivePage("favorites")}
            >
              <span>в™Ў</span>
              <strong>РР·Р±СЂР°РЅРЅРѕРµ</strong>
              <small>Р›СЋР±РёРјС‹Рµ РєРѕРјРїРѕР·РёС†РёРё</small>
            </button>

            <button
              type="button"
              onClick={() => setActivePage("playlists")}
            >
              <span>в–¤</span>
              <strong>РџР»РµР№Р»РёСЃС‚С‹</strong>
              <small>РўРІРѕРё РјСѓР·С‹РєР°Р»СЊРЅС‹Рµ РїРѕРґР±РѕСЂРєРё</small>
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

              <h2>РќРµРґР°РІРЅРѕ РїСЂРѕСЃР»СѓС€Р°РЅРѕ</h2>
            </div>

            <span className="text-button">
              {recentTracks.length} С‚СЂРµРєРѕРІ
            </span>
          </div>

          {recentTracks.length === 0 ? (
            <p className="empty-message">
              Р—РґРµСЃСЊ РїРѕСЏРІСЏС‚СЃСЏ С‚СЂРµРєРё, РєРѕС‚РѕСЂС‹Рµ С‚С‹ Р±СѓРґРµС€СЊ СЃР»СѓС€Р°С‚СЊ.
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
                    <div
                      className={`recent-cover ${track.color}`}
                    >
                      {track.icon}
                      <span className="recent-play">
                        в–¶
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
        {/* MUSIC LIBRARY */}

        {activePage === "music" && (
          <section className="section" id="music">
          <div className="section-heading">
            <div>
              <span className="section-kicker">
                YOUR COLLECTION
              </span>

              <h2>РњРѕСЏ РјСѓР·С‹РєР°</h2>
            </div>

            <label
              htmlFor="music-files"
              className="text-button add-files-label"
            >
              пј‹ Р”РѕР±Р°РІРёС‚СЊ С„Р°Р№Р»С‹
            </label>

          </div>

<input
  type="text"
  className="music-search"
  placeholder="РџРѕРёСЃРє РїРѕ РЅР°Р·РІР°РЅРёСЋ РёР»Рё РёСЃРїРѕР»РЅРёС‚РµР»СЋ..."
  value={searchQuery}
  onChange={(event) => setSearchQuery(event.target.value)}
/>

          <div className="track-grid">
            {!isLoaded ? (
              <p className="empty-message">
                Р—Р°РіСЂСѓР¶Р°РµРј РјСѓР·С‹РєСѓ...
              </p>
            ) : tracks.length === 0 ? (
              <div className="empty-library">
                <span>в™«</span>
                <h3>РўРІРѕСЏ Р±РёР±Р»РёРѕС‚РµРєР° РїРѕРєР° РїСѓСЃС‚Р°</h3>

                <p>
                  Р”РѕР±Р°РІСЊ Р°СѓРґРёРѕС„Р°Р№Р»С‹, С‡С‚РѕР±С‹ РЅР°С‡Р°С‚СЊ СЃР»СѓС€Р°С‚СЊ РјСѓР·С‹РєСѓ.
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
                  пј‹ Р—Р°РіСЂСѓР·РёС‚СЊ РјСѓР·С‹РєСѓ
                </button>
              </div>
                        ) : filteredTracks.length === 0 ? (
              <p className="empty-message">
                РќРёС‡РµРіРѕ РЅРµ РЅР°Р№РґРµРЅРѕ. РџРѕРїСЂРѕР±СѓР№ РёР·РјРµРЅРёС‚СЊ Р·Р°РїСЂРѕСЃ.
              </p>
            ) : (
              filteredTracks.map((track) => {
  const index = tracks.findIndex(
    (item) => item.id === track.id
  );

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
                  >
                    <span>{track.icon}</span>

                    <button
                      type="button"
                      className="cover-play"
                      aria-label="Р’РѕСЃРїСЂРѕРёР·РІРµСЃС‚Рё"
                      onClick={(event) => {
                        event.stopPropagation();
                        playTrack(index);
                      }}
                    >
                      в–¶
                    </button>
                  </div>

                  <div className="track-info">
                    <strong>{track.title}</strong>
                    <span>{track.artist}</span>
                  </div>

                  <div className="track-actions">
                  <button
  type="button"
  className="favorite-button"
  title="Р РµРґР°РєС‚РёСЂРѕРІР°С‚СЊ С‚СЂРµРє"
  onClick={(event) => {
    event.stopPropagation();
    openTrackEditModal(track);
  }}
>
  вњЋ
</button>
                    <button
                      type="button"
                      className={`favorite-button ${
                        favorites.includes(track.id)
                          ? "active"
                          : ""
                      }`}
                      title="РР·Р±СЂР°РЅРЅРѕРµ"
                      onClick={(event) => {
                        event.stopPropagation();
                        toggleFavorite(track.id);
                      }}
                    >
                      {favorites.includes(track.id)
                        ? "в™Ґ"
                        : "в™Ў"}
                    </button>

                    <button
                      type="button"
                      className="favorite-button"
                      title="Р”РѕР±Р°РІРёС‚СЊ РІ РїР»РµР№Р»РёСЃС‚"
                      onClick={(event) => {
                        event.stopPropagation();
                        addTrackToPlaylist(track.id);
                      }}
                    >
                      пј‹
                    </button>

                    <button
                      type="button"
                      className="favorite-button"
                      title="Р”РѕР±Р°РІРёС‚СЊ РІ РѕС‡РµСЂРµРґСЊ"
                      onClick={(event) => {
                        event.stopPropagation();
                        addToPlaybackQueue(track.id);
                      }}
                    >
                      в·
                    </button>
                  </div>

                    <button
  type="button"
  className="favorite-button"
  title="РЈРґР°Р»РёС‚СЊ С‚СЂРµРє"
  onClick={(event) => {
    event.stopPropagation();
    setTrackToDelete(track.id);
  }}
>
  рџ—‘
</button>

                  <span className="track-number">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                </article>
              );
              })
            )}
          </div>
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

              <h2>РџР»РµР№Р»РёСЃС‚С‹</h2>
            </div>

            <span className="text-button">
              {playlists.length} РїРѕРґР±РѕСЂРѕРє
            </span>
          </div>

          <button
            type="button"
            className="primary-button"
            onClick={openPlaylistModal}
          >
            пј‹ РЎРѕР·РґР°С‚СЊ РїР»РµР№Р»РёСЃС‚
          </button>

          {playlists.length > 0 && (
            <div className="playlist-selector">
              <label htmlFor="playlist-select">
                РџР»РµР№Р»РёСЃС‚ РґР»СЏ РґРѕР±Р°РІР»РµРЅРёСЏ С‚СЂРµРєРѕРІ
              </label>

              <select
                id="playlist-select"
                value={selectedPlaylistId}
                onChange={(event) =>
                  setSelectedPlaylistId(event.target.value)
                }
              >
                <option value="">
                  Р’С‹Р±СЂР°С‚СЊ РїР»РµР№Р»РёСЃС‚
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
              РЎРѕР·РґР°Р№ СЃРІРѕР№ РїРµСЂРІС‹Р№ РїР»РµР№Р»РёСЃС‚.
            </p>
          ) : (
            <div className="playlist-list">
              {playlists.map((playlist) => {
                const playlistTracks = playlist.trackIds
                  .map((id) =>
                    tracks.find((track) => track.id === id)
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
                            alt={`РћР±Р»РѕР¶РєР° ${playlist.name}`}
                          />
                        ) : (
                          <>
                            <span>в™«</span>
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
                          {playlistTracks.length} С‚СЂРµРєРѕРІ
                        </span>
                      </div>

                      <button
                        type="button"
                        className="primary-button"
                        onClick={() =>
                          playPlaylist(playlist)
                        }
                        disabled={playlistTracks.length === 0}
                      >
                        в–¶ РЎР»СѓС€Р°С‚СЊ
                      </button>
                      
                        <button
  type="button"
  className="playlist-edit"
  title="Р РµРґР°РєС‚РёСЂРѕРІР°С‚СЊ РїР»РµР№Р»РёСЃС‚"
  onClick={() => editPlaylist(playlist)}
>
  вњЋ
</button>

                      <button
                        type="button"
                        className="playlist-delete"
                        title="РЈРґР°Р»РёС‚СЊ РїР»РµР№Р»РёСЃС‚"
                        onClick={() =>
                          deletePlaylist(playlist.id)
                        }
                      >
                        вњ•
                      </button>
                    </div>

                    {playlistTracks.length === 0 ? (
                      <p className="empty-message">
                        Р”РѕР±Р°РІСЊ С‚СЂРµРєРё РєРЅРѕРїРєРѕР№ пј‹ РІ Р±РёР±Р»РёРѕС‚РµРєРµ.
                      </p>
                    ) : (
                      <div className="playlist-tracks">
                        {playlistTracks.map((track, index) => {
                          const trackIndex = tracks.findIndex(
                            (item) => item.id === track.id
                          );

                          return (
                            <div
                              className="playlist-track"
                              key={track.id}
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
                                className="playlist-remove"
                                title="РЈР±СЂР°С‚СЊ РёР· РїР»РµР№Р»РёСЃС‚Р°"
                                onClick={() =>
                                  removeTrackFromPlaylist(
                                    playlist.id,
                                    track.id
                                  )
                                }
                              >
                                вњ•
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

              <h2>РћС‡РµСЂРµРґСЊ РІРѕСЃРїСЂРѕРёР·РІРµРґРµРЅРёСЏ</h2>
            </div>

            <button
              type="button"
              className="text-button"
              onClick={clearPlaybackQueue}
              disabled={playbackQueue.length === 0}
            >
              РћС‡РёСЃС‚РёС‚СЊ
            </button>
          </div>

          {upcomingTracks.length === 0 ? (
            <p className="empty-message">
              РћС‡РµСЂРµРґСЊ РїСѓСЃС‚Р°. Р”РѕР±Р°РІСЊ С‚СЂРµРєРё РєРЅРѕРїРєРѕР№ в·.
            </p>
          ) : (
            <div className="playlist-tracks">
              {playbackQueue.map((id, index) => {
                const track = tracks.find(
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

                        const trackIndex = tracks.findIndex(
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
                      title="РџРµСЂРµРјРµСЃС‚РёС‚СЊ РІС‹С€Рµ"
                      onClick={() =>
                        moveQueueTrack(index, -1)
                      }
                    >
                      в†‘
                    </button>

                    <button
                      type="button"
                      className="queue-move"
                      disabled={
                        index === playbackQueue.length - 1
                      }
                      title="РџРµСЂРµРјРµСЃС‚РёС‚СЊ РЅРёР¶Рµ"
                      onClick={() =>
                        moveQueueTrack(index, 1)
                      }
                    >
                      в†“
                    </button>

                    <button
                      type="button"
                      className="playlist-remove"
                      title="РЈР±СЂР°С‚СЊ РёР· РѕС‡РµСЂРµРґРё"
                      onClick={() =>
                        removeFromPlaybackQueue(id)
                      }
                    >
                      вњ•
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

              <h2>РР·Р±СЂР°РЅРЅРѕРµ</h2>
            </div>

            <span className="text-button">
              {favoriteTracks.length} С‚СЂРµРєРѕРІ
            </span>
          </div>

          <div className="track-grid">
            {favoriteTracks.length === 0 ? (
              <p className="empty-message">
                Р—РґРµСЃСЊ РїРѕСЏРІСЏС‚СЃСЏ РїРµСЃРЅРё, РєРѕС‚РѕСЂС‹Рµ С‚С‹ РґРѕР±Р°РІРёС€СЊ РІ РёР·Р±СЂР°РЅРЅРѕРµ.
              </p>
            ) : (
              favoriteTracks.map((track) => {
                const index = tracks.findIndex(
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
                        в–¶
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
                      в™Ґ
                    </button>
                  </article>
                );
              })
            )}
          </div>
        </section>
        )}

        {/* MUSIC SOURCES */}

        <section className="section source-section">
          <div className="section-heading">
            <div>
              <span className="section-kicker">
                MUSIC SOURCES
              </span>

              <h2>РСЃС‚РѕС‡РЅРёРєРё РјСѓР·С‹РєРё</h2>
            </div>
          </div>

          <div className="source-grid">
            <button
              type="button"
              className="source-card"
              onClick={() =>
                document
                  .getElementById("music-files")
                  ?.click()
              }
            >
              <span className="source-icon">в™«</span>

              <span className="source-card-info">
                <strong>РњРѕРё С„Р°Р№Р»С‹</strong>
                <small>
                  Р›РѕРєР°Р»СЊРЅР°СЏ РјСѓР·С‹РєР°Р»СЊРЅР°СЏ РєРѕР»Р»РµРєС†РёСЏ
                </small>
              </span>

              <span>в†’</span>
            </button>
          </div>

          <p className="source-note">
            РЎРµР№С‡Р°СЃ РґРѕСЃС‚СѓРїРЅС‹ Р°СѓРґРёРѕС„Р°Р№Р»С‹, Р·Р°РіСЂСѓР¶РµРЅРЅС‹Рµ РІ Р±РёР±Р»РёРѕС‚РµРєСѓ.
          </p>
                </section>

        {/* PAGE FOOTER */}

        <footer className="page-footer">
          <span>ZXCTONE</span>
          <span>YOUR MUSIC. YOUR SPACE.</span>
        </footer>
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
    ? "Р РµРґР°РєС‚РёСЂРѕРІР°С‚СЊ РїР»РµР№Р»РёСЃС‚"
    : "РќРѕРІС‹Р№ РїР»РµР№Р»РёСЃС‚"}
</h2>
              </div>

              <button
                type="button"
                className="playlist-modal-close"
                onClick={closePlaylistModal}
                aria-label="Р—Р°РєСЂС‹С‚СЊ"
              >
                вњ•
              </button>
            </div>

            <div className="playlist-modal-cover-row">
              <label
                htmlFor="playlist-cover-upload"
                className="playlist-modal-cover"
                title="Р”РѕР±Р°РІРёС‚СЊ РѕР±Р»РѕР¶РєСѓ"
              >
                {playlistCoverImage ? (
                  <img
                    src={playlistCoverImage}
                    alt="РџСЂРµРґРїСЂРѕСЃРјРѕС‚СЂ РѕР±Р»РѕР¶РєРё"
                  />
                ) : (
                  <span className="playlist-modal-cover-placeholder">
                    <strong>пј‹</strong>
                    <small>Р”РѕР±Р°РІРёС‚СЊ РѕР±Р»РѕР¶РєСѓ</small>
                  </span>
                )}
              </label>

              <div className="playlist-modal-cover-info">
                <strong>РћР±Р»РѕР¶РєР° РїР»РµР№Р»РёСЃС‚Р°</strong>

                <span>
                  РќР°Р¶РјРё РЅР° РєРІР°РґСЂР°С‚, С‡С‚РѕР±С‹ РІС‹Р±СЂР°С‚СЊ РёР·РѕР±СЂР°Р¶РµРЅРёРµ.
                </span>

                <small>JPG, PNG РёР»Рё WEBP В· РґРѕ 500 РљР‘</small>

                {playlistCoverImage && (
                  <button
                    type="button"
                    className="playlist-cover-remove"
                    onClick={() =>
                      setPlaylistCoverImage("")
                    }
                  >
                    РЈРґР°Р»РёС‚СЊ РѕР±Р»РѕР¶РєСѓ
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
              РќР°Р·РІР°РЅРёРµ

              <input
                className="playlist-modal-input"
                type="text"
                placeholder="РќР°РїСЂРёРјРµСЂ, Р»СЋР±РёРјС‹Рµ С‚СЂРµРєРё"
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
              РћРїРёСЃР°РЅРёРµ

              <textarea
                className="playlist-modal-textarea"
                placeholder="Р Р°СЃСЃРєР°Р¶Рё, РєР°РєР°СЏ РјСѓР·С‹РєР° СЃРѕР±СЂР°РЅР° РІ СЌС‚РѕРј РїР»РµР№Р»РёСЃС‚Рµ..."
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
                РћС‚РјРµРЅР°
              </button>

              <button
                type="submit"
                className="primary-button"
              >
              {editingPlaylistId
  ? "РЎРѕС…СЂР°РЅРёС‚СЊ РёР·РјРµРЅРµРЅРёСЏ"
  : "РЎРѕР·РґР°С‚СЊ РїР»РµР№Р»РёСЃС‚"}
              </button>
            </div>
          </form>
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
          <h2>Р РµРґР°РєС‚РёСЂРѕРІР°С‚СЊ С‚СЂРµРє</h2>
        </div>

        <button
          type="button"
          className="playlist-modal-close"
          onClick={closeTrackEditModal}
          aria-label="Р—Р°РєСЂС‹С‚СЊ"
        >
          вњ•
        </button>
      </div>

      <label className="playlist-modal-label">
        РќР°Р·РІР°РЅРёРµ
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
        РСЃРїРѕР»РЅРёС‚РµР»СЊ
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
          РћС‚РјРµРЅР°
        </button>

        <button type="submit" className="primary-button">
          РЎРѕС…СЂР°РЅРёС‚СЊ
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

            <h2>РЈРґР°Р»РёС‚СЊ РїР»РµР№Р»РёСЃС‚?</h2>

            <p>
              РџР»РµР№Р»РёСЃС‚ Р±СѓРґРµС‚ СѓРґР°Р»С‘РЅ. Р­С‚Рѕ РґРµР№СЃС‚РІРёРµ РЅРµР»СЊР·СЏ РѕС‚РјРµРЅРёС‚СЊ.
            </p>

            <div className="delete-modal-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={cancelDeletePlaylist}
              >
                РћС‚РјРµРЅР°
              </button>

              <button
                type="button"
                className="delete-confirm-button"
                onClick={confirmDeletePlaylist}
              >
                РЈРґР°Р»РёС‚СЊ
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

            <h2>РЈРґР°Р»РёС‚СЊ С‚СЂРµРє?</h2>

            <p>
              РўС‹ РґРµР№СЃС‚РІРёС‚РµР»СЊРЅРѕ С…РѕС‡РµС€СЊ СѓРґР°Р»РёС‚СЊ
              В«{tracks.find((track) => track.id === trackToDelete)?.title}В»?
              Р­С‚Рѕ РґРµР№СЃС‚РІРёРµ РЅРµР»СЊР·СЏ РѕС‚РјРµРЅРёС‚СЊ.
            </p>

            <div className="delete-modal-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => setTrackToDelete(null)}
              >
                РћС‚РјРµРЅР°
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
                РЈРґР°Р»РёС‚СЊ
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
          вњ•
        </button>
      </div>

<button
  type="button"
  className="secondary-button"
  onClick={findLyrics}
  disabled={lyricsLoading}
>
  {lyricsLoading ? "РС‰Сѓ..." : "РќР°Р№С‚Рё С‚РµРєСЃС‚ Р°РІС‚РѕРјР°С‚РёС‡РµСЃРєРё"}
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
      placeholder="Р’СЃС‚Р°РІСЊ СЃСЋРґР° С‚РµРєСЃС‚ РїРµСЃРЅРё..."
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
          Р—Р°РєСЂС‹С‚СЊ
        </button>

        <button
          type="button"
          className="primary-button"
          onClick={saveLyrics}
        >
          РЎРѕС…СЂР°РЅРёС‚СЊ С‚РµРєСЃС‚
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
            {activeTrack?.icon ?? "зЊ«"}
          </div>

          <div className="now-playing-info">
            <strong>
              {activeTrack?.title ??
                "РќРёС‡РµРіРѕ РЅРµ РІРѕСЃРїСЂРѕРёР·РІРѕРґРёС‚СЃСЏ"}
            </strong>

            <small>
              {activeTrack?.artist ??
                "Р’С‹Р±РµСЂРё С‚СЂРµРє РёР· СЃРІРѕРµР№ Р±РёР±Р»РёРѕС‚РµРєРё"}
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
            title="РР·Р±СЂР°РЅРЅРѕРµ"
          >
            {activeTrack &&
            favorites.includes(activeTrack?.id ?? "")
              ? "в™Ґ"
              : "в™Ў"}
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
              title="РџРµСЂРµРјРµС€РёРІР°РЅРёРµ"
              onClick={toggleShuffle}
            >
              в‡„
            </button>

            <button
              type="button"
              title="РџСЂРµРґС‹РґСѓС‰РёР№ С‚СЂРµРє"
              onClick={previousTrack}
            >
              |в—Ђ
            </button>

            <button
              type="button"
              className="play-button"
              onClick={togglePlay}
              disabled={tracks.length === 0}
            >
              {isPlaying ? "в…Ў" : "в–¶"}
            </button>

            <button
              type="button"
              title="РЎР»РµРґСѓСЋС‰РёР№ С‚СЂРµРє"
              onClick={nextTrack}
            >
              в–¶|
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
                  ? "РџРѕРІС‚РѕСЂ РІС‹РєР»СЋС‡РµРЅ"
                  : repeatMode === "all"
                  ? "РџРѕРІС‚РѕСЂ РѕС‡РµСЂРµРґРё"
                  : "РџРѕРІС‚РѕСЂ РѕРґРЅРѕРіРѕ С‚СЂРµРєР°"
              }
              onClick={toggleRepeat}
            >
              {repeatMode === "one" ? "в†»В№" : "в†»"}
            </button>
          <button
             type="button"
             title="РўРµРєСЃС‚ РїРµСЃРЅРё"
             disabled={!activeTrack}
             onClick={openLyrics}
          >
              Lyrics
            </button>
            <button
              type="button"
              title="РћСЃС‚Р°РЅРѕРІРёС‚СЊ"
              onClick={stopPlayback}
            >
              в– 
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
          <span>в™«</span>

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
      "РћС€РёР±РєР° РІРѕСЃРїСЂРѕРёР·РІРµРґРµРЅРёСЏ Р°СѓРґРёРѕ:",
      audio.error.message
    );

    alert(
      "РќРµ СѓРґР°Р»РѕСЃСЊ РІРѕСЃРїСЂРѕРёР·РІРµСЃС‚Рё Р°СѓРґРёРѕС„Р°Р№Р». Р’РѕР·РјРѕР¶РЅРѕ, С„Р°Р№Р» РїРѕРІСЂРµР¶РґС‘РЅ РёР»Рё РёРјРµРµС‚ РЅРµРїРѕРґРґРµСЂР¶РёРІР°РµРјС‹Р№ С„РѕСЂРјР°С‚."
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
