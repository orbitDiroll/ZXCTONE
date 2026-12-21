
import express from "express";
import multer from "multer";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { searchYouTube } from "./music/youtube.js";

const app = express();

app.use((req, _res, next) => {
  if (
    req.path === "/token" ||
    req.path === "/tracks" ||
    req.path.startsWith("/tracks/") ||
    req.path.startsWith("/covers/")
  ) {
    req.url = `/api${req.url}`;
  }

  next();
});

app.use(express.json({ limit: "10kb" }));

const PORT = Number(process.env.PORT) || 3001;

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY;

if (!supabaseUrl || !supabaseSecretKey) {
  throw new Error("Не заданы настройки Supabase");
}

const supabase = createClient(supabaseUrl, supabaseSecretKey);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, callback) => {
    const allowed =
      file.mimetype === "audio/mpeg" &&
      path.extname(file.originalname).toLowerCase() === ".mp3";

    if (allowed) callback(null, true);
    else callback(new Error("Разрешены только MP3-файлы"));
  },
});

const coverUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, callback) => {
    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
    ];

    if (allowedTypes.includes(file.mimetype)) {
      callback(null, true);
    } else {
      callback(new Error("Разрешены JPG, PNG и WebP"));
    }
  },
});

app.post(["/api/token", "/token"], async (req, res) => {
  try {
    const code = req.body?.code;
    const clientId = process.env.DISCORD_CLIENT_ID;
    const clientSecret = process.env.DISCORD_CLIENT_SECRET;

    if (
      typeof code !== "string" ||
      !code ||
      !clientId ||
      !clientSecret
    ) {
      res.status(400).json({ error: "Некорректный запрос или настройки сервера" });
      return;
    }

    const response = await fetch("https://discord.com/api/oauth2/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "authorization_code",
        code,
      }),
    });

    const data = await response.json() as { access_token?: string };

    if (!response.ok || !data.access_token) {
      res.status(401).json({ error: "Не удалось авторизоваться через Discord" });
      return;
    }

    res.json({ access_token: data.access_token });
  } catch {
    res.status(500).json({ error: "Ошибка авторизации" });
  }
});

async function authenticateDiscord(
  req: express.Request,
  res: express.Response
) {
  const authorization = req.header("Authorization");

  if (!authorization?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Требуется авторизация Discord" });
    return null;
  }

  const accessToken = authorization.slice(7);

  try {
    const response = await fetch("https://discord.com/api/users/@me", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!response.ok) {
      res.status(401).json({ error: "Недействительная авторизация Discord" });
      return null;
    }

    const user = await response.json() as { id?: string };

    if (!user.id) {
      res.status(401).json({ error: "Не удалось определить пользователя" });
      return null;
    }

    return user.id;
  } catch {
    res.status(503).json({ error: "Не удалось проверить Discord" });
    return null;
  }
}

// Поиск видео на YouTube для Discord Activity
app.get("/api/youtube/search", async (req, res) => {
  const discordUserId = await authenticateDiscord(req, res);
  if (!discordUserId) return;

  const query =
    typeof req.query.q === "string"
      ? req.query.q.trim()
      : "";

  if (!query) {
    res.status(400).json({ error: "Введите название трека" });
    return;
  }

  if (query.length > 100) {
    res.status(400).json({ error: "Слишком длинный запрос" });
    return;
  }

  try {
    const tracks = await searchYouTube(query);

    res.json({
      tracks: tracks.map((track) => ({
        id: `youtube:${track.videoId}`,
        source: "youtube",
        videoId: track.videoId,
        title: track.title,
        artist: track.channel,
        coverImage: track.thumbnail || null,
        duration: track.duration,
        url: track.url,
        embeddable: track.embeddable,
      })),
    });
  } catch (error) {
    console.error("[YOUTUBE SEARCH ERROR]", error);
    res.status(502).json({
      error: "Не удалось выполнить поиск YouTube",
    });
  }
});

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

// Получить обложку YouTube через сервер
app.get("/api/youtube/thumbnail/:videoId", async (req, res) => {
  const videoId = req.params.videoId;

  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
    res.status(400).send("Invalid YouTube video ID");
    return;
  }

  try {
    const response = await fetch(
      `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`
    );

    if (!response.ok) {
      res.status(404).send("Thumbnail not found");
      return;
    }

    const image = Buffer.from(await response.arrayBuffer());

    res.setHeader("Content-Type", "image/jpeg");
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.send(image);
  } catch (error) {
    console.error("YouTube thumbnail proxy error:", error);
    res.status(502).send("Failed to load thumbnail");
  }
});

// Найти обложку композиции через iTunes
app.get("/api/covers/search", async (req, res) => {
  const discordUserId = await authenticateDiscord(req, res);
  if (!discordUserId) return;

  try {
    const title = String(req.query.title || "").trim();
    const artist = String(req.query.artist || "").trim();

    if (!title || !artist) {
      res.status(400).json({ error: "Укажи название и исполнителя" });
      return;
    }

    const params = new URLSearchParams({
      term: `${artist} ${title}`,
      entity: "song",
      limit: "5",
    });

    const response = await fetch(
      `https://itunes.apple.com/search?${params}`
    );

    if (!response.ok) {
      res.status(502).json({ error: "Сервис поиска обложек недоступен" });
      return;
    }

    const data = await response.json() as {
      results?: Array<{
        artworkUrl100?: string;
        trackName?: string;
        artistName?: string;
      }>;
    };

    const results = (data.results || [])
      .filter((item) => item.artworkUrl100)
      .map((item) => ({
        imageUrl: item.artworkUrl100,
        title: item.trackName,
        artist: item.artistName,
      }));

    res.json({ results });
  } catch (error) {
    console.error("Ошибка поиска обложки:", error);
    res.status(500).json({ error: "Не удалось найти обложку" });
  }
});

// Сохранить автоматически найденную обложку
app.post("/api/tracks/:id/auto-cover", async (req, res) => {
  const discordUserId = await authenticateDiscord(req, res);
  if (!discordUserId) return;

  let newCoverPath: string | null = null;

  try {
    const imageUrl = req.body?.imageUrl;

    if (
      typeof imageUrl !== "string" ||
      !imageUrl.startsWith("https://")
    ) {
      res.status(400).json({ error: "Некорректная ссылка на обложку" });
      return;
    }

    const { data: track, error: findError } = await supabase
      .from("tracks")
      .select("id, cover_path, cover_source")
      .eq("id", req.params.id)
      .eq("discord_user_id", discordUserId)
      .maybeSingle();

    if (findError) throw findError;

    if (!track) {
      res.status(404).json({ error: "Трек не найден" });
      return;
    }

    if (track.cover_source === "manual") {
      res.json({ success: true, skipped: true });
      return;
    }

    const imageResponse = await fetch(imageUrl);

    if (!imageResponse.ok) {
      res.status(502).json({ error: "Не удалось загрузить изображение" });
      return;
    }

    const contentType = imageResponse.headers.get("content-type")?.split(";")[0];

    const extensionByMime: Record<string, string> = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
    };

    const extension = contentType
      ? extensionByMime[contentType]
      : undefined;

    if (!extension) {
      res.status(400).json({ error: "Неподдерживаемый формат изображения" });
      return;
    }

    const imageBuffer = Buffer.from(await imageResponse.arrayBuffer());

    if (imageBuffer.length > 5 * 1024 * 1024) {
      res.status(400).json({ error: "Изображение слишком большое" });
      return;
    }

    newCoverPath = `${discordUserId}/${randomUUID()}.${extension}`;

    const { error: storageError } = await supabase.storage
      .from("covers")
      .upload(newCoverPath, imageBuffer, {
        contentType,
        upsert: false,
      });

    if (storageError) throw storageError;

    const { data: updatedTrack, error: updateError } = await supabase
      .from("tracks")
      .update({
        cover_path: newCoverPath,
        cover_source: "automatic",
      })
      .eq("id", track.id)
      .eq("discord_user_id", discordUserId)
      .or("cover_source.is.null,cover_source.neq.manual")
      .select("id")
      .maybeSingle();

    if (updateError) throw updateError;

    if (!updatedTrack) {
      await supabase.storage.from("covers").remove([newCoverPath]);
      newCoverPath = null;

      res.json({ success: true, skipped: true });
      return;
    }

    if (track.cover_path) {
      await supabase.storage.from("covers").remove([track.cover_path]);
    }

    res.json({ success: true });
  } catch (error) {
    if (newCoverPath) {
      await supabase.storage.from("covers").remove([newCoverPath]);
    }

    console.error("Ошибка сохранения автоматической обложки:", error);
    res.status(500).json({ error: "Не удалось сохранить обложку" });
  }
});

// Получить личную библиотеку
app.get("/api/tracks", async (req, res) => {
  const discordUserId = await authenticateDiscord(req, res);
  if (!discordUserId) return;

  try {
    const { data, error } = await supabase
      .from("tracks")
      .select("id, title, artist, storage_path, cover_path, cover_source, file_size, created_at")
      .eq("discord_user_id", discordUserId)
      .order("created_at", { ascending: false });

    if (error) throw error;

   
const tracks = await Promise.all(
  (data ?? []).map(async (track) => {
    let coverImage: string | null = null;

    if (track.cover_path) {
      const { data: signedCover, error: coverError } =
        await supabase.storage
          .from("covers")
          .createSignedUrl(track.cover_path, 86400);

      if (coverError) {
  console.error("Не удалось получить ссылку на обложку:", coverError);
} else {
  coverImage = signedCover.signedUrl;

  console.log("Обложка успешно получена:", {
    trackId: track.id,
    hasUrl: Boolean(coverImage),
  });
}
    }

    return {
      id: track.id,
      title: track.title,
      artist: track.artist,
      file_size: track.file_size,
      created_at: track.created_at,
      coverImage,
      coverSource: track.cover_source || "manual",
    };
  })
);


    res.json({ tracks });
  } catch {
    res.status(500).json({ error: "Не удалось загрузить библиотеку" });
  }
});

// Получить аудиофайл трека через сервер
app.get("/api/tracks/:id/audio", async (req, res) => {
  const discordUserId = await authenticateDiscord(req, res);
  if (!discordUserId) return;

  try {
    const { data: track, error: findError } = await supabase
      .from("tracks")
      .select("id, storage_path")
      .eq("id", req.params.id)
      .eq("discord_user_id", discordUserId)
      .maybeSingle();

    if (findError) throw findError;

    if (!track) {
      res.status(404).json({ error: "Трек не найден" });
      return;
    }

    const { data: file, error: downloadError } = await supabase.storage
      .from("music")
      .download(track.storage_path);

    if (downloadError) throw downloadError;

    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Content-Length", String(file.size));
    res.setHeader("Cache-Control", "private, no-store");

    const buffer = Buffer.from(await file.arrayBuffer());
    res.send(buffer);
  } catch (error) {
    console.error("Ошибка получения аудио:", error);
    res.status(500).json({ error: "Не удалось получить аудиофайл" });
  }
});


// Получить обложку трека через сервер
app.get("/api/tracks/:id/cover", async (req, res) => {
  const discordUserId = await authenticateDiscord(req, res);
  if (!discordUserId) return;

  try {
    const { data: track, error: findError } = await supabase
      .from("tracks")
      .select("id, cover_path")
      .eq("id", req.params.id)
      .eq("discord_user_id", discordUserId)
      .maybeSingle();

    if (findError) throw findError;

    if (!track || !track.cover_path) {
      res.status(404).json({ error: "Обложка не найдена" });
      return;
    }

    const { data: file, error: downloadError } =
      await supabase.storage
        .from("covers")
        .download(track.cover_path);

    if (downloadError) throw downloadError;

    res.setHeader(
      "Content-Type",
      file.type || "image/jpeg"
    );
    res.setHeader("Cache-Control", "private, no-store");

    const buffer = Buffer.from(await file.arrayBuffer());
    res.send(buffer);
  } catch (error) {
    console.error("Ошибка получения обложки:", error);
    res.status(500).json({ error: "Не удалось получить обложку" });
  }
});


// Загрузить MP3 в личную библиотеку
app.post("/api/tracks", async (req, res, next) => {
  const discordUserId = await authenticateDiscord(req, res);
  if (!discordUserId) return;

  upload.single("file")(req, res, async (uploadError) => {
    if (uploadError) {
      next(uploadError);
      return;
    }

    try {
      const file = req.file;

      if (!file) {
        res.status(400).json({ error: "Файл не выбран" });
        return;
      }

      const title =
        typeof req.body.title === "string" && req.body.title.trim()
          ? req.body.title.trim().slice(0, 200)
          : path.basename(file.originalname, ".mp3").slice(0, 200);

      const artist =
        typeof req.body.artist === "string"
          ? req.body.artist.trim().slice(0, 200)
          : "Неизвестный исполнитель";

      const storagePath = `${discordUserId}/${randomUUID()}.mp3`;

console.log("Storage upload:", {
  bucket: "music",
  path: storagePath,
  fileSize: file.size,
});

      const { error: storageError } = await supabase.storage
        .from("music")
        .upload(storagePath, file.buffer, {
          contentType: "audio/mpeg",
          upsert: false,
        });

      if (storageError) throw storageError;

      const { data, error: databaseError } = await supabase
        .from("tracks")
        .insert({
          discord_user_id: discordUserId,
          title,
          artist,
          storage_path: storagePath,
          file_size: file.size,
        })
        .select("id, title, artist, file_size, created_at")
        .single();

      if (databaseError) {
        await supabase.storage.from("music").remove([storagePath]);
        throw databaseError;
      }

      res.status(201).json({ track: data });
        } catch (error) {
      console.error("Ошибка сохранения трека:", error);
      res.status(500).json({ error: "Не удалось сохранить трек" });
    }
  });
});


// Загрузить или заменить обложку трека
app.post("/api/tracks/:id/cover", async (req, res, next) => {
  const discordUserId = await authenticateDiscord(req, res);
  if (!discordUserId) return;

  coverUpload.single("file")(req, res, async (uploadError) => {
    if (uploadError) {
      next(uploadError);
      return;
    }

    let newCoverPath: string | null = null;

    try {
      const file = req.file;

      if (!file) {
        res.status(400).json({ error: "Изображение не выбрано" });
        return;
      }

      const { data: track, error: findError } = await supabase
        .from("tracks")
        .select("id, cover_path")
        .eq("id", req.params.id)
        .eq("discord_user_id", discordUserId)
        .maybeSingle();

      if (findError) throw findError;

      if (!track) {
        res.status(404).json({ error: "Трек не найден" });
        return;
      }

      const extensionByMime: Record<string, string> = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/webp": "webp",
      };

      const extension = extensionByMime[file.mimetype];

      if (!extension) {
        res.status(400).json({ error: "Неподдерживаемый формат изображения" });
        return;
      }

      newCoverPath = `${discordUserId}/${randomUUID()}.${extension}`;

      const { error: storageError } = await supabase.storage
        .from("covers")
        .upload(newCoverPath, file.buffer, {
          contentType: file.mimetype,
          upsert: false,
        });

      if (storageError) throw storageError;

      const { error: updateError } = await supabase
        .from("tracks")
        .update({
  cover_path: newCoverPath,
  cover_source: "manual",
})
        .eq("id", track.id)
        .eq("discord_user_id", discordUserId);

      if (updateError) throw updateError;

      if (track.cover_path) {
        const { error: removeError } = await supabase.storage
          .from("covers")
          .remove([track.cover_path]);

        if (removeError) {
          console.error("Не удалось удалить старую обложку:", removeError);
        }
      }

      res.json({ success: true, cover_path: newCoverPath });
    } catch (error) {
      if (newCoverPath) {
        await supabase.storage.from("covers").remove([newCoverPath]);
      }

      console.error("Ошибка загрузки обложки:", error);
      res.status(500).json({ error: "Не удалось сохранить обложку" });
    }
  });
});


// Редактировать название и исполнителя трека
app.patch("/api/tracks/:id", async (req, res) => {
  const discordUserId = await authenticateDiscord(req, res);
  if (!discordUserId) return;

  try {
    const { title, artist } = req.body ?? {};

    if (
      typeof title !== "string" ||
      typeof artist !== "string" ||
      !title.trim() ||
      !artist.trim() ||
      title.length > 200 ||
      artist.length > 200
    ) {
      res.status(400).json({
        error: "Название и исполнитель должны содержать от 1 до 200 символов",
      });
      return;
    }

    const { data, error } = await supabase
      .from("tracks")
      .update({
        title: title.trim(),
        artist: artist.trim(),
      })
      .eq("id", req.params.id)
      .eq("discord_user_id", discordUserId)
      .select("id, title, artist")
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      res.status(404).json({ error: "Трек не найден" });
      return;
    }

    res.json({ track: data });
  } catch (error) {
    console.error("Ошибка редактирования трека:", error);
    res.status(500).json({
      error: "Не удалось изменить трек",
    });
  }
});

// Удалить трек только из своей библиотеки
app.delete("/api/tracks/:id", async (req, res) => {
  const discordUserId = await authenticateDiscord(req, res);
  if (!discordUserId) return;

  try {
    const { data: track, error: findError } = await supabase
      .from("tracks")
      .select("id, storage_path")
      .eq("id", req.params.id)
      .eq("discord_user_id", discordUserId)
      .maybeSingle();

    if (findError) throw findError;

    if (!track) {
      res.status(404).json({ error: "Трек не найден" });
      return;
    }

    const { error: storageError } = await supabase.storage
      .from("music")
      .remove([track.storage_path]);

    if (storageError) throw storageError;

    const { error: deleteError } = await supabase
      .from("tracks")
      .delete()
      .eq("id", track.id)
      .eq("discord_user_id", discordUserId);

    if (deleteError) throw deleteError;

    res.json({ success: true });
  } catch {
    res.status(500).json({ error: "Не удалось удалить трек" });
  }
});

app.use(
  (
    error: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    res.status(400).json({ error: error.message });
  }
);

export function startUploadServer() {
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Сервер загрузки запущен на порту ${PORT}`);
  });
}
