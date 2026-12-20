import { createClient } from "@supabase/supabase-js";

export type LibraryTrack = {
  id: string;
  title: string;
  artist: string | null;
  storage_path: string;
  cover_path: string | null;
  created_at: string;
};

let supabase: ReturnType<typeof createClient> | null = null;

function getSupabase() {
  if (supabase) return supabase;

  const url = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;

  if (!url || !secretKey) {
    throw new Error("Не настроено подключение к Supabase");
  }

  supabase = createClient(url, secretKey);

  return supabase;
}

export async function searchLibrary(
  discordUserId: string,
  query: string
): Promise<LibraryTrack[]> {
  const search = query.trim();

  if (!search) return [];

  const client = getSupabase();

  const [titleResult, artistResult] = await Promise.all([
    client
      .from("tracks")
      .select("id, title, artist, storage_path, cover_path, created_at")
      .eq("discord_user_id", discordUserId)
      .ilike("title", `%${search}%`)
      .limit(10),

    client
      .from("tracks")
      .select("id, title, artist, storage_path, cover_path, created_at")
      .eq("discord_user_id", discordUserId)
      .ilike("artist", `%${search}%`)
      .limit(10),
  ]);

  if (titleResult.error) throw titleResult.error;
  if (artistResult.error) throw artistResult.error;

  const titleTracks = (titleResult.data ?? []) as LibraryTrack[];
const artistTracks = (artistResult.data ?? []) as LibraryTrack[];

const tracks: LibraryTrack[] = [
  ...titleTracks,
  ...artistTracks,
];

  return Array.from(
    new Map(tracks.map((track) => [track.id, track])).values()
  );
}


export async function getLibraryAudio(
  discordUserId: string,
  trackId: string
): Promise<Buffer> {
  const client = getSupabase();

  const { data: track, error: findError } = await client
    .from("tracks")
    .select("storage_path")
    .eq("id", trackId)
    .eq("discord_user_id", discordUserId)
    .maybeSingle();

  if (findError) throw findError;

  const libraryTrack = track as { storage_path: string } | null;

  if (!libraryTrack) {
    throw new Error("Трек не найден в личной библиотеке");
  }

  const { data: file, error: downloadError } = await client.storage
    .from("music")
    .download(libraryTrack.storage_path);

  if (downloadError) throw downloadError;

  return Buffer.from(await file.arrayBuffer());
}
