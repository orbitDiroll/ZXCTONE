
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

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/ё/g, "е")
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export async function searchLibrary(
  discordUserId: string,
  query: string
): Promise<LibraryTrack[]> {
  const search = normalize(query);

  if (!search) return [];

  const terms = [...new Set(search.split(/\s+/))];
  const client = getSupabase();

  const variants = (term: string) => {
    const alternate = term.replace(/е/g, "ё");
    return [...new Set([term, alternate])];
  };

  const searches = await Promise.all(
    terms.flatMap((term) =>
      variants(term).flatMap((variant) => [
        client
          .from("tracks")
          .select("id, title, artist, storage_path, cover_path, created_at")
          .eq("discord_user_id", discordUserId)
          .ilike("title", `%${variant}%`)
          .limit(50),

        client
          .from("tracks")
          .select("id, title, artist, storage_path, cover_path, created_at")
          .eq("discord_user_id", discordUserId)
          .ilike("artist", `%${variant}%`)
          .limit(50),
      ])
    )
  );

  const tracks = new Map<string, LibraryTrack>();

  for (const result of searches) {
    if (result.error) throw result.error;

    for (const track of (result.data ?? []) as LibraryTrack[]) {
      tracks.set(track.id, track);
    }
  }

  return [...tracks.values()]
    .filter((track) => {
      const combined = normalize(
        `${track.title} ${track.artist ?? ""}`
      );

      return terms.every((term) => combined.includes(term));
    })
    .slice(0, 10);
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

export async function getLibraryCoverUrl(
  coverPath: string | null
): Promise<string | null> {
  if (!coverPath) return null;

  const client = getSupabase();

  const { data } = client.storage
    .from("covers")
    .getPublicUrl(coverPath);

  return data.publicUrl;
}
