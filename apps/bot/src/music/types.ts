export type TrackSource =
  | "library"
  | "youtube"
  | "soundcloud"
  | "itunes";

export type MusicTrack = {
  id: string;
  title: string;
  artist: string | null;

  source: TrackSource;
  sourceId: string;
  libraryTrackId: string | null;

  url: string | null;
  previewUrl: string | null;

  duration: number | null;
  cover: string | null;

  requesterId: string;
  requesterName: string;
};

export type MusicSearchResult = {
  source: TrackSource;
  sourceId: string;
  title: string;
  artist: string | null;

  url: string | null;
  previewUrl: string | null;

  duration: number | null;
  cover: string | null;

  playable: boolean;
};