
import express from "express";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";

const app = express();
app.use(express.json({ limit: "10kb" }));
const PORT = Number(process.env.PORT) || 3001;

const uploadDirectory = path.resolve(
  process.cwd(),
  "music",
  "uploads"
);

fs.mkdirSync(uploadDirectory, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => {
    callback(null, uploadDirectory);
  },
  filename: (_req, _file, callback) => {
    const safeName = `${Date.now()}-${Math.random()
      .toString(36)
      .slice(2)}.mp3`;

    callback(null, safeName);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 20 * 1024 * 1024,
  },
  fileFilter: (_req, file, callback) => {
    const allowed =
      file.mimetype === "audio/mpeg" &&
      path.extname(file.originalname).toLowerCase() === ".mp3";

    if (allowed) {
      callback(null, true);
    } else {
      callback(new Error("Разрешены только MP3-файлы"));
    }
  },
});

app.post("/api/token", async (req, res) => {
  try {
    const code = req.body?.code;
    const clientId = process.env.DISCORD_CLIENT_ID;
    const clientSecret = process.env.DISCORD_CLIENT_SECRET;

    if (
      typeof code !== "string" ||
      code.length === 0 ||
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

    const data = await response.json() as {
      access_token?: string;
    };

    if (!response.ok || !data.access_token) {
      res.status(401).json({ error: "Не удалось авторизоваться через Discord" });
      return;
    }

    res.json({ access_token: data.access_token });
  } catch {
    res.status(500).json({ error: "Ошибка авторизации" });
  }
});

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.post(
  "/upload",
  (req, res, next) => {
    const secret = req.header("x-upload-secret");
    const uploadSecret = process.env.UPLOAD_SECRET;

    if (!uploadSecret) {
      res.status(500).json({ error: "Сервер не настроен" });
      return;
    }

    if (secret !== uploadSecret) {
      res.status(401).json({ error: "Нет доступа" });
      return;
    }

    next();
  },
  upload.single("file"),
  (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: "Файл не получен" });
      return;
    }

    res.json({
      message: "Файл загружен",
      filename: req.file.filename,
    });
  }
);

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