
import path from "node:path";
import dotenv from "dotenv";
import { spawn, type ChildProcess } from "node:child_process";
import ffmpegStatic from "ffmpeg-static";

import {
  joinVoiceChannel,
  getVoiceConnection,
  createAudioPlayer,
  createAudioResource,
  NoSubscriberBehavior,
  StreamType,
  AudioPlayerStatus,
  entersState,
  VoiceConnectionStatus,
} from "@discordjs/voice";

import {
  Client,
  GatewayIntentBits,
  Events,
  type Guild,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} from "discord.js";

import {
  addToQueue,
  clearQueue,
  getQueue,
  getNextTrack,
  getPreviousTrack,
  moveInQueue,
  removeFromQueue,
  restartQueue,
  shuffleQueue,
} from "./music/queue.js";
import { searchYouTube } from "./music/youtube.js";
import { searchExternalSources } from "./music/search.js";
import type {
  MusicSearchResult,
  MusicTrack,
} from "./music/types.js";
import {
  getLibraryAudio,
  searchLibrary,
  getLibraryCoverUrl,
} from "./music/library.js";
import { startUploadServer } from "./upload-server.js";

dotenv.config({
  path: path.resolve(process.cwd(), "../../.env"),
});

const token = process.env.DISCORD_TOKEN;

if (!token) {
  throw new Error("Не найден DISCORD_TOKEN в .env");
}

const ffmpegExecutable =
  typeof ffmpegStatic === "string" ? ffmpegStatic : "";

  const ffmpegVersion = spawn(ffmpegExecutable, ["-version"]);

ffmpegVersion.stdout?.on("data", (data) => {
  console.log("Версия FFmpeg:", data.toString());
});

ffmpegVersion.stderr?.on("data", (data) => {
  console.log("FFmpeg version info:", data.toString());
});

if (!ffmpegExecutable) {
  throw new Error("FFmpeg не найден!");
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates,
  ],
});

type GuildAudioState = {
  player: ReturnType<typeof createAudioPlayer>;
  ffmpeg: ChildProcess | null;
  volume: number;
  repeat: "off" | "all" | "one";
  starting: boolean;
  switchingTrack: boolean;
  manualSkip: boolean;
  textChannelId: string | null;
  currentTrack: MusicTrack | null;
  resource: ReturnType<typeof createAudioResource> | null;
};

const audioStates = new Map<string, GuildAudioState>();
const pendingQueueTracks = new Map<string, MusicTrack>();
// Объединяем одновременные запросы подключения к одному серверу.
const voiceConnectionPromises = new Map<
  string,
  Promise<GuildAudioState>
>();
// Версия голосовой сессии для защиты от устаревших подключений.
const voiceSessionVersions = new Map<string, number>();

// Защита от одновременных конфликтующих команд на одном сервере.
const activeControls = new Set<string>();

async function runControl(
  guildId: string,
  controlKey: string,
  action: () => void | Promise<void>
): Promise<boolean> {
  const lockKey = `${guildId}:${controlKey}`;

  if (activeControls.has(lockKey)) {
    return false;
  }

  activeControls.add(lockKey);

  try {
    await action();
    return true;
  } finally {
    activeControls.delete(lockKey);
  }
}

const nowPlayingMessages = new Map<
  string,
  import("discord.js").Message
>();
const sessionMessages = new Map<
  string,
  import("discord.js").Message[]
>();
const sessionReplyDeletions = new Map<
  string,
  Array<() => Promise<unknown>>
>();
const searchResults = new Map<
  string,
  MusicSearchResult[]
>();

function normalizeTrackText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKC")
    .replace(/ё/g, "е")
    .replace(/\(official music video\)|\(official video\)|\(lyrics\)|\(official audio\)/gi, "")
    .replace(/\b(official music video|official video|official audio|lyrics video|lyrics|audio|hd|4k)\b/gi, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
}

function deduplicateTracks(
  tracks: MusicSearchResult[]
): MusicSearchResult[] {
  const unique = new Map<string, MusicSearchResult>();

  for (const track of tracks) {
    let title = track.title;
    let artist = track.artist ?? "";

    // YouTube часто указывает исполнителя прямо в названии:
    // Imagine Dragons - Believer (Official Music Video)
    const separatorIndex = title.indexOf(" - ");

    if (track.source === "youtube" && separatorIndex !== -1) {
      artist = title.slice(0, separatorIndex);
      title = title.slice(separatorIndex + 3);
    }

    const key = [
      normalizeTrackText(title),
      normalizeTrackText(artist),
    ].join("|");

    const existing = unique.get(key);

    if (!existing) {
      unique.set(key, track);
      continue;
    }

    // При совпадении предпочитаем iTunes с доступным превью.
    if (
      track.source === "itunes" &&
      track.playable &&
      (!existing.playable || existing.source !== "itunes")
    ) {
      unique.set(key, track);
    }
  }

  return [...unique.values()];
}

function getAudioState(guildId: string): GuildAudioState {
  let state = audioStates.get(guildId);

  if (!state) {
    const player = createAudioPlayer({
      behaviors: {
        noSubscriber: NoSubscriberBehavior.Pause,
      },
    });

    player.on("stateChange", (oldState, newState) => {
  console.log(
    `Аудиоплеер: ${oldState.status} -> ${newState.status}`
  );

  if (
    newState.status === AudioPlayerStatus.Playing &&
    oldState.status !== AudioPlayerStatus.Playing
  ) {
    void updateNowPlayingMessage(guildId);
  }
});

    state = {
  player,
  ffmpeg: null,
  volume: 0.5,
  repeat: "off",
  starting: false,
  switchingTrack: false,
  manualSkip: false,
  textChannelId: null,
  currentTrack: null,
  resource: null,
};

    player.on(AudioPlayerStatus.Idle, () => {
        state!.switchingTrack = false;
  console.log(`Трек закончился на сервере ${guildId}`);

  const wasManualSkip = state!.manualSkip;
  state!.manualSkip = false;

  const repeatTrack =
    !wasManualSkip &&
    state!.repeat === "one" &&
    state!.currentTrack
      ? state!.currentTrack
      : null;

  const finishedFfmpeg = state!.ffmpeg;

  state!.ffmpeg = null;
  state!.resource = null;

  if (finishedFfmpeg && !finishedFfmpeg.killed) {
    finishedFfmpeg.kill();
  }

  if (repeatTrack) {
    pendingQueueTracks.set(guildId, repeatTrack);
  } else {
    state!.currentTrack = null;

    if (!wasManualSkip && state!.repeat === "all") {
      const firstTrack = restartQueue(guildId);

      if (firstTrack) {
        pendingQueueTracks.set(guildId, firstTrack);
      }
    }
  }

  void startNextTrack(guildId);
});

    audioStates.set(guildId, state);
  }

  return state;
}


async function startNextTrack(guildId: string): Promise<void> {
  const state = audioStates.get(guildId);

  if (!state || state.starting) return;

  const connection = getVoiceConnection(guildId);

  if (!connection) {
    console.log("Бот не подключён к голосовому каналу.");
    return;
  }

  state.starting = true;

  while (true) {
    const pendingTrack = pendingQueueTracks.get(guildId);
let track: MusicTrack | undefined;

if (pendingTrack) {
  track = pendingTrack;
  pendingQueueTracks.delete(guildId);
} else {
  track = getNextTrack(guildId);
}

    if (!track) {
      console.log(`Очередь на сервере ${guildId} закончилась.`);
      state.starting = false;
      return;
    }

    try {
      
let ffmpegInput = "pipe:0";
let audioBuffer: Buffer | null = null;

if (track.source === "library") {
  if (!track.requesterId || !track.libraryTrackId) {
    throw new Error("Не указаны данные трека из библиотеки.");
  }

  console.log(`Загружаю из библиотеки: ${track.title}`);

  audioBuffer = await getLibraryAudio(
    track.requesterId,
    track.libraryTrackId
  );
} else if (track.source === "itunes" && track.previewUrl) {
  console.log(`Скачиваю iTunes-превью: ${track.title}`);

  const response = await fetch(track.previewUrl, {
    signal: AbortSignal.timeout(20000),
  });

  if (!response.ok) {
    throw new Error(`iTunes вернул ошибку HTTP ${response.status}`);
  }

  audioBuffer = Buffer.from(await response.arrayBuffer());

  if (audioBuffer.length === 0) {
    throw new Error("iTunes вернул пустое аудио.");
  }

  console.log(`iTunes-превью загружено: ${audioBuffer.length} байт`);
} else {
  throw new Error(
    "Для этого источника пока не настроено воспроизведение."
  );
}

// Проверяем, что музыкальная сессия всё ещё активна.
if (
  audioStates.get(guildId) !== state ||
  getVoiceConnection(guildId) !== connection
) {
  state.starting = false;
  return;
}

const ffmpeg = spawn(
  ffmpegExecutable,
  [
    "-hide_banner",
    "-loglevel",
    "info",
    "-i",
    ffmpegInput,
    "-f",
    "s16le",
    "-ar",
    "48000",
    "-ac",
    "2",
    "pipe:1",
  ],
  {
    stdio: [
    audioBuffer ? "pipe" : "ignore",
    "pipe",
    "pipe",
  ],
  }
);

if (!ffmpeg.stdout) {
  ffmpeg.kill();
  throw new Error("Не удалось создать аудиопоток FFmpeg.");
}
ffmpeg.stdin?.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code !== "EPIPE") {
    console.error("Ошибка входного потока FFmpeg:", error);
  }
});

ffmpeg.stdout.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code !== "EPIPE") {
    console.error("Ошибка выходного потока FFmpeg:", error);
  }
});

ffmpeg.stderr?.on("data", (data) => {
  console.log("FFmpeg:", data.toString());
});

      const resource = createAudioResource(ffmpeg.stdout, {
        inputType: StreamType.Raw,
        inlineVolume: true,
      });

      resource.volume?.setVolume(state.volume);

      state.ffmpeg = ffmpeg;
      state.resource = resource;
      state.currentTrack = track;
      ffmpeg.on("error", (error) => {
  console.error("Ошибка FFmpeg:", error);

  // Останавливаем плеер, только если ошибка относится
  // к FFmpeg текущего трека.
  if (state.ffmpeg === ffmpeg) {
  state.ffmpeg = null;
  state.manualSkip = true;
  state.player.stop(true);
}
});
      ffmpeg.on("close", (code, signal) => {
  console.log(
    `FFmpeg завершился: code=${code}, signal=${signal}`
  );

  // Если FFmpeg завершился с ошибкой во время текущего трека.
  if (code !== 0 && state.ffmpeg === ffmpeg) {
    console.error(
      `Ошибка обработки трека "${track.title}". Пропускаю его.`
    );

    state.ffmpeg = null;
    state.manualSkip = true;
    state.player.stop(true);
  }
});

      connection.subscribe(state.player);
      if (audioBuffer && ffmpeg.stdin) {
  ffmpeg.stdin.end(audioBuffer);
}
      state.player.play(resource);
            state.switchingTrack = false;
state.starting = false;

      console.log(`Началось воспроизведение: ${track.title}`);
      return;
    } catch (error) {
      console.error(
        `Не удалось запустить трек "${track.title}":`,
        error
      );

      if (state.ffmpeg && !state.ffmpeg.killed) {
        state.ffmpeg.kill();
      }

      state.ffmpeg = null;
      state.resource = null;
      state.currentTrack = null;
    }
  }
}


async function updateNowPlayingMessage(guildId: string): Promise<void> {
  const state = audioStates.get(guildId);

  if (!state?.textChannelId || !state.currentTrack) return;

  try {
    const panel = createMusicPanel(state);
    const existingMessage = nowPlayingMessages.get(guildId);

    if (existingMessage) {
      try {
        await existingMessage.edit(panel);
        return;
      } catch {
        // Старая карточка больше недоступна.
        nowPlayingMessages.delete(guildId);

        try {
          await existingMessage.delete();
        } catch {
          // Сообщение уже удалено или недоступно.
        }
      }
    }

    const channel = await client.channels.fetch(state.textChannelId);

    if (!channel || !channel.isTextBased() || !("send" in channel)) {
      return;
    }

    const message = await channel.send(panel);

    nowPlayingMessages.set(guildId, message);
    trackSessionMessage(guildId, message);
  } catch (error) {
    console.error(
      "Не удалось обновить сообщение «Сейчас играет»:",
      error
    );
  }
}


function trackSessionMessage(
  guildId: string,
  message: import("discord.js").Message
): void {
  const messages = sessionMessages.get(guildId) ?? [];

  if (messages.some((item) => item.id === message.id)) {
    return;
  }

  messages.push(message);
  sessionMessages.set(guildId, messages);
}

function trackSessionReply(
  guildId: string,
  interaction: { deleteReply: () => Promise<unknown> }
): void {
  const deletions = sessionReplyDeletions.get(guildId) ?? [];

  deletions.push(() => interaction.deleteReply());

  sessionReplyDeletions.set(guildId, deletions);
}

async function cleanupVoiceSession(
  guildId: string,
  reason: string
): Promise<void> {
  // Делаем все ранее начатые подключения устаревшими.
  const nextVersion = (voiceSessionVersions.get(guildId) ?? 0) + 1;
  voiceSessionVersions.set(guildId, nextVersion);

  // Удаляем ожидающее подключение из общей карты.
  voiceConnectionPromises.delete(guildId);

  const state = audioStates.get(guildId);
  const connection = getVoiceConnection(guildId);

  // Сначала удаляем состояние, чтобы очередь не запустилась снова.
  audioStates.delete(guildId);
  pendingQueueTracks.delete(guildId);

  clearQueue(guildId);

  if (state) {
    try {
      if (state.ffmpeg && !state.ffmpeg.killed) {
        state.ffmpeg.kill("SIGKILL");
      }
    } catch (error) {
      console.error("Ошибка остановки FFmpeg:", error);
    }

    try {
      state.player.stop(true);
    } catch (error) {
      console.error("Ошибка остановки плеера:", error);
    }
  }

  if (connection) {
    try {
      connection.destroy();
    } catch (error) {
      console.error("Ошибка отключения бота:", error);
    }
  }

  const messages = sessionMessages.get(guildId) ?? [];

for (const message of messages) {
  try {
    await message.delete();
  } catch {
    // Сообщение могло быть уже удалено
  }
}

sessionMessages.delete(guildId);

const replyDeletions =
  sessionReplyDeletions.get(guildId) ?? [];

for (const deleteReply of replyDeletions) {
  try {
    await deleteReply();
  } catch {
    // Ответ уже удалён или срок действия токена истёк
  }
}

sessionReplyDeletions.delete(guildId);
nowPlayingMessages.delete(guildId);

  console.log(`Музыкальная сессия завершена: ${reason}`);
}

function pausePlayback(guildId: string) {
  return audioStates.get(guildId)?.player.pause() ?? false;
}

function resumePlayback(guildId: string) {
  return audioStates.get(guildId)?.player.unpause() ?? false;
}

function skipPlayback(guildId: string): boolean {
  const state = audioStates.get(guildId);

  if (
    !state ||
    state.switchingTrack ||
    state.starting ||
    state.player.state.status === AudioPlayerStatus.Idle
  ) {
    return false;
  }

  state.switchingTrack = true;
  state.manualSkip = true;

  const stopped = state.player.stop(true);

  if (!stopped) {
    state.switchingTrack = false;
    state.manualSkip = false;
  }

  return stopped;
}

function previousPlayback(guildId: string): boolean {
  const state = audioStates.get(guildId);

  if (
    !state ||
    state.switchingTrack ||
    state.starting ||
    !state.currentTrack ||
    state.player.state.status === AudioPlayerStatus.Idle
  ) {
    return false;
  }

  const previousTrack = getPreviousTrack(guildId);

  if (!previousTrack) {
    return false;
  }

  state.switchingTrack = true;
  pendingQueueTracks.set(guildId, previousTrack);
  state.manualSkip = true;

  const stopped = state.player.stop(true);

  if (!stopped) {
    state.switchingTrack = false;
    state.manualSkip = false;
    pendingQueueTracks.delete(guildId);

    // Возвращаем указатель истории на прежний трек.
    getNextTrack(guildId);
  }

  return stopped;
}

function setPlaybackVolume(guildId: string, volume: number) {
  const state = audioStates.get(guildId);

  if (!state) return false;

  const safeVolume = Math.max(0, Math.min(1, volume));

  state.volume = safeVolume;
  state.resource?.volume?.setVolume(safeVolume);

  return true;
}

function createMusicPanel(state: GuildAudioState) {
  const track = state.currentTrack;
    const guildId = [...audioStates.entries()].find(
    ([, value]) => value === state
  )?.[0];

  const upcomingTracks = guildId
    ? getQueue(guildId).slice(0, 5)
    : [];

  const status =
    state.player.state.status === AudioPlayerStatus.Playing
      ? "🟢 Сейчас играет"
      : state.player.state.status === AudioPlayerStatus.Paused
        ? "🟡 На паузе"
        : "⚪ Остановлен";

  const embed = new EmbedBuilder()
    .setColor(0x20CFFF)
    .setAuthor({
      name: "ZXCTONE MUSIC",
    })
    .setTitle(track?.title ?? "Музыкальный плеер")
    .setDescription(
      [
        `**${track?.artist ?? "Исполнитель неизвестен"}**`,
        "",
        `Добавил: **${track?.requesterName ?? "—"}**`,
      ].join("\n")
    )
    .addFields(
  {
    name: "🎧 Статус",
    value: status,
    inline: true,
  },
  {
    name: "🔊 Громкость",
    value: `${Math.round(state.volume * 100)}%`,
    inline: true,
  },
  {
    name: "📋 Следующие треки",
    value: upcomingTracks.length > 0
      ? upcomingTracks
          .map((item, index) => `**${index + 1}.** ${item.title}`)
          .join("\n")
      : "Очередь пуста",
    inline: false,
  }
)
    .setFooter({
      text: "ZXCTONE • MUSIC PLAYER",
    });

  if (track?.cover) {
    embed.setThumbnail(track.cover);
  }

  const row = new ActionRowBuilder<ButtonBuilder>()
    .addComponents(
      new ButtonBuilder()
        .setCustomId("music_previous")
        .setEmoji("⏮️")
        .setLabel("Назад")
        .setStyle(ButtonStyle.Secondary),

      new ButtonBuilder()
        .setCustomId("music_pause")
        .setEmoji("⏸️")
        .setLabel("Пауза")
        .setStyle(ButtonStyle.Secondary),

      new ButtonBuilder()
        .setCustomId("music_resume")
        .setEmoji("▶️")
        .setLabel("Продолжить")
        .setStyle(ButtonStyle.Success),

      new ButtonBuilder()
        .setCustomId("music_skip")
.setEmoji("⏭️")
.setLabel("Пропустить")
.setStyle(ButtonStyle.Primary),

new ButtonBuilder()
  .setCustomId("music_add")
  .setEmoji("➕")
  .setLabel("Добавить")
  .setStyle(ButtonStyle.Success)
    );

  const volumeRow = new ActionRowBuilder<ButtonBuilder>()
    .addComponents(
      new ButtonBuilder()
        .setCustomId("music_volume_down")
        .setEmoji("🔉")
        .setLabel("-10%")
        .setStyle(ButtonStyle.Secondary),

      new ButtonBuilder()
        .setCustomId("music_volume_up")
        .setEmoji("🔊")
        .setLabel("+10%")
        .setStyle(ButtonStyle.Secondary)
    );
  const repeatLabels = {
    off: "Повтор: выкл.",
    one: "Повтор: трек",
    all: "Повтор: очередь",
  };

  const repeatRow = new ActionRowBuilder<ButtonBuilder>()
    .addComponents(
      new ButtonBuilder()
        .setCustomId("music_repeat")
        .setEmoji("🔁")
        .setLabel(repeatLabels[state.repeat])
        .setStyle(
          state.repeat === "off"
            ? ButtonStyle.Secondary
            : ButtonStyle.Success
        )
    );
      const shuffleRow = new ActionRowBuilder<ButtonBuilder>()
    .addComponents(
      new ButtonBuilder()
        .setCustomId("music_shuffle")
        .setEmoji("🔀")
        .setLabel("Перемешать очередь")
        .setStyle(ButtonStyle.Primary)
    );
    const disconnectRow = new ActionRowBuilder<ButtonBuilder>()
  .addComponents(
    new ButtonBuilder()
      .setCustomId("music_disconnect")
      .setEmoji("🔌")
      .setLabel("Отключить бота")
      .setStyle(ButtonStyle.Danger)
  );
  return {
    embeds: [embed],
    components: [row, volumeRow, repeatRow, shuffleRow, disconnectRow],
  };
}

async function connectToVoiceChannel(
  guild: Guild,
  guildId: string,
  userId: string
): Promise<GuildAudioState> {
  const existingPromise = voiceConnectionPromises.get(guildId);

  if (existingPromise) {
    return existingPromise;
  }

  const connectionPromise = connectToVoiceChannelInternal(
    guild,
    guildId,
    userId
  );

  voiceConnectionPromises.set(guildId, connectionPromise);

  try {
    return await connectionPromise;
  } finally {
    if (voiceConnectionPromises.get(guildId) === connectionPromise) {
      voiceConnectionPromises.delete(guildId);
    }
  }
}

async function connectToVoiceChannelInternal(
  guild: Guild,
  guildId: string,
  userId: string
): Promise<GuildAudioState> {
  const sessionVersion = voiceSessionVersions.get(guildId) ?? 0;
console.log("[VOICE] Запрашиваю участника:", userId);
  const member = await guild.members.fetch(userId);
  console.log("[VOICE] Пользователь найден:", member.user.tag);
console.log("[VOICE] Канал пользователя:", member.voice.channelId);

  if ((voiceSessionVersions.get(guildId) ?? 0) !== sessionVersion) {
    throw new Error("Подключение отменено: музыкальная сессия завершена.");
  }
  const voiceChannel = member.voice.channel;

  if (!voiceChannel) {
    throw new Error("Сначала зайди в голосовой канал!");
  }

  let connection = getVoiceConnection(guildId);

  if (
    connection &&
    connection.joinConfig.channelId !== voiceChannel.id
  ) {
    connection.destroy();
    connection = undefined;
  }

  if (!connection) {
    connection = joinVoiceChannel({
  channelId: voiceChannel.id,
  guildId,
  adapterCreator: guild.voiceAdapterCreator,
  selfDeaf: true,
  debug: true,
});
console.log("[VOICE] Соединение создано:", {
  guildId,
  channelId: voiceChannel.id,
});

    connection.on("stateChange", (oldState, newState) => {
  console.log("[VOICE STATE]", {
    from: oldState.status,
    to: newState.status,
    reason:
      newState.status === VoiceConnectionStatus.Disconnected
        ? newState.reason
        : undefined,
  });
});

connection.on("error", (error) => {
  console.error("[VOICE ERROR]", error);
});

connection.on("debug", (message) => {
  console.log("[VOICE DEBUG]", message);
});
  }

  try {
    console.log("[VOICE] Ожидаю состояние Ready...");
    await entersState(connection, VoiceConnectionStatus.Ready, 20_000);
  } catch {
    connection.destroy();

    if ((voiceSessionVersions.get(guildId) ?? 0) !== sessionVersion) {
      throw new Error("Подключение отменено: музыкальная сессия завершена.");
    }

    throw new Error(
      "Discord не смог подключить бота к голосовому каналу за 20 секунд."
    );
  }

  if (
    (voiceSessionVersions.get(guildId) ?? 0) !== sessionVersion ||
    getVoiceConnection(guildId) !== connection
  ) {
    if (getVoiceConnection(guildId) === connection) {
      connection.destroy();
    }

    throw new Error("Подключение отменено: музыкальная сессия завершена.");
  }

  const state = getAudioState(guildId);
  connection.subscribe(state.player);

  return state;
}

function deleteReplyLater(
  interaction: { deleteReply: () => Promise<unknown> }
) {
  setTimeout(() => {
    void interaction.deleteReply().catch(() => {});
  }, 10_000);
}

client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
  const guildId = oldState.guild.id;
  const connection = getVoiceConnection(guildId);

  // Если бот отключился от голосового канала
  if (
    oldState.id === client.user?.id &&
    oldState.channelId &&
    !newState.channelId
  ) {
    await cleanupVoiceSession(guildId, "Бот отключился от канала");
    return;
  }

  if (!connection) return;

  // Если бота переместили в другой канал
  if (
    oldState.id === client.user?.id &&
    newState.channelId !== connection.joinConfig.channelId
  ) {
    await cleanupVoiceSession(guildId, "Бот перемещён в другой канал");
    return;
  }

  // Если из канала ушёл последний человек
  if (
    oldState.channelId &&
    oldState.channelId === connection.joinConfig.channelId
  ) {
    const channel = newState.guild.channels.cache.get(oldState.channelId);

    if (channel?.isVoiceBased()) {
      const humans = channel.members.filter((member) => !member.user.bot);

      if (humans.size === 0) {
        await cleanupVoiceSession(guildId, "Все пользователи покинули канал");
      }
    }
  }
});

client.once(Events.ClientReady, (readyClient) => {
  console.log(`🎵 ${readyClient.user.tag} успешно запущен!`);
});

client.on(Events.InteractionCreate, async (interaction) => {
  console.log("DISCORD INTERACTION:", {
    type: interaction.type,
    command: interaction.isChatInputCommand() ? interaction.commandName : null,
    user: interaction.user.tag,
  });
  if (
  interaction.isModalSubmit() &&
  interaction.customId === "music_add_track_modal"
) {
  await interaction.deferReply({ ephemeral: true });

  const hadActiveSession =
    !!interaction.guildId && audioStates.has(interaction.guildId);

  if (hadActiveSession && interaction.guildId) {
    trackSessionReply(interaction.guildId, interaction);
  }

  const song = interaction.fields
    .getTextInputValue("track_query")
    .trim();

  try {
    if (!interaction.guild || !interaction.guildId) {
      throw new Error("Эта функция работает только на сервере.");
    }

    // Сначала ищем в личной библиотеке пользователя.
    const libraryResults = await searchLibrary(
      interaction.user.id,
      song
    );

    if (libraryResults.length === 1) {
      const track = libraryResults[0];

      const state = await connectToVoiceChannel(
        interaction.guild,
        interaction.guildId,
        interaction.user.id
      );

      if (!hadActiveSession) {
        trackSessionReply(interaction.guildId, interaction);
      }

      state.textChannelId = interaction.channelId;

      const wasIdle =
        state.player.state.status === AudioPlayerStatus.Idle;

      const requesterName =
        interaction.user.globalName ?? interaction.user.username;

      const coverUrl = await getLibraryCoverUrl(track.cover_path);

      const position = addToQueue(interaction.guildId, {
        title: track.title,
        artist: track.artist,
        source: "library",
        sourceId: track.id,
        libraryTrackId: track.id,
        url: null,
        previewUrl: null,
        duration: null,
        cover: coverUrl,
        requesterId: interaction.user.id,
        requesterName,
      });

      if (wasIdle) {
        void startNextTrack(interaction.guildId);
      }
      else {
  void updateNowPlayingMessage(interaction.guildId);
}

      await interaction.editReply(
        `🎵 Добавлено из библиотеки: **${track.title}**\nПозиция: ${position}`
      );

      return;
    }

    if (libraryResults.length > 1) {
      await interaction.editReply(
        "В библиотеке найдено несколько совпадений. Уточни название трека."
      );
      return;
    }

    // Если в библиотеке ничего нет — ищем во внешних источниках.
    const rawResults = await searchExternalSources(song);
    const results = deduplicateTracks(rawResults).slice(0, 5);

    searchResults.set(interaction.user.id, results);

    if (results.length === 0) {
      await interaction.editReply("Ничего не найдено.");
      return;
    }

    const sourceNames = {
      youtube: "YouTube",
      itunes: "iTunes",
      soundcloud: "SoundCloud",
      library: "Библиотека",
    };

    const description = results.map((track, index) =>
      `**${index + 1}. ${track.title}**\n` +
      `Исполнитель: ${track.artist ?? "Неизвестен"} · ${sourceNames[track.source]}`
    ).join("\n\n");

    const buttons = new ActionRowBuilder<ButtonBuilder>()
      .addComponents(
        ...results.map((track, index) =>
          new ButtonBuilder()
            .setCustomId(`select_track_${interaction.user.id}_${index}`)
            .setLabel(`Выбрать ${index + 1}`)
            .setStyle(ButtonStyle.Primary)
        )
      );

    await interaction.editReply({
      content: `🔎 **Результаты поиска: ${song}**\n\n${description}\n\nВыбери трек:`,
      components: [buttons],
    });

  } catch (error) {
    console.error("Ошибка добавления трека через панель:", error);

    await interaction.editReply(
      error instanceof Error
        ? `Не удалось добавить трек: ${error.message}`
        : "Произошла ошибка при поиске."
    );
  }

  return;
}
    if (interaction.isButton()) {
      if (interaction.customId === "music_add") {
  const modal = new ModalBuilder()
    .setCustomId("music_add_track_modal")
    .setTitle("Добавить трек");

  const trackInput = new TextInputBuilder()
    .setCustomId("track_query")
    .setLabel("Название трека или исполнитель")
    .setStyle(TextInputStyle.Short)
    .setPlaceholder("Например: Daft Punk - Get Lucky")
    .setRequired(true)
    .setMaxLength(100);

  const inputRow = new ActionRowBuilder<TextInputBuilder>()
    .addComponents(trackInput);

  modal.addComponents(inputRow);

  await interaction.showModal(modal);
  return;
}
    const guildId = interaction.guildId;
    const match = interaction.customId.match(
  /^select_track_(\d+)_(\d+)$/
);

if (match) {

  const [, userId, indexText] = match;

  if (interaction.user.id !== userId) {
    await interaction.reply({
      content: "Эти кнопки принадлежат другому пользователю.",
      ephemeral: true,
    });
    return;
  }

  const results = searchResults.get(userId);
  const index = Number(indexText);
  const track = results?.[index];

  if (!track) {
    await interaction.reply({
      content: "Результат поиска больше недоступен. Выполни поиск заново.",
      ephemeral: true,
    });
    return;
  }

  if (!interaction.guildId) {
  await interaction.reply({
    content: "Эта кнопка работает только на сервере.",
    ephemeral: true,
  });
  return;
}
await interaction.message.delete().catch(() => {});
if (
  track.source !== "itunes" ||
  !track.playable ||
  !track.previewUrl
) {
  await interaction.reply({
    content:
      `Выбран трек: ${track.title}\n` +
      `Исполнитель: ${track.artist ?? "Неизвестен"}\n` +
      `Источник: ${track.source}\n` +
      `Ссылка: ${track.url}\n\n` +
      "Для этого результата воспроизведение пока недоступно.",
    ephemeral: true,
  });

  if (guildId && audioStates.has(guildId)) {
    trackSessionReply(guildId, interaction);
  }

  return;
}

await interaction.deferReply({ ephemeral: true });

try {
  if (!interaction.guild || !guildId) {
    throw new Error("Не удалось определить сервер.");
  }

 const state = await connectToVoiceChannel(
  interaction.guild,
  guildId,
  interaction.user.id
);

trackSessionReply(guildId, interaction);

  state.textChannelId = interaction.channelId;

  const wasIdle =
    state.player.state.status === AudioPlayerStatus.Idle;

  const requesterName =
    interaction.user.globalName ?? interaction.user.username;

  const position = addToQueue(guildId, {
  title: track.title,
  artist: track.artist,
  source: track.source,
  sourceId: track.sourceId,
  libraryTrackId: null,
  url: track.url,
  previewUrl: track.previewUrl,
  duration: track.duration,
  cover: track.cover,
  requesterId: interaction.user.id,
  requesterName: requesterName,
});

  if (wasIdle) {
  void startNextTrack(guildId);
} else {
  void updateNowPlayingMessage(guildId);
}

  await interaction.editReply({
  content:
    `🎵 **Добавлено в очередь!**\n` +
    `Название: ${track.title}\n` +
    `Исполнитель: ${track.artist ?? "Неизвестен"}\n` +
    `Позиция: ${position}\n\n` +
    "Это короткое аудиопревью iTunes, а не полная версия песни.",
});
} catch (error) {
  await interaction.editReply({
    content:
      error instanceof Error
        ? `Не удалось добавить трек: ${error.message}`
        : "Не удалось добавить трек в очередь.",
  });
}

return;
}

    if (!guildId) {
      await interaction.reply({
        content: "Эта кнопка работает только на сервере.",
        ephemeral: true,
      });
      return;
    }

    try {
  await interaction.deferUpdate();
} catch (error) {
  console.warn(
    "Не удалось подтвердить нажатие кнопки:",
    error
  );
  return;
}

const controlKey =
  interaction.customId === "music_previous" ||
  interaction.customId === "music_skip" ||
  interaction.customId === "music_disconnect"
    ? "track"
    : interaction.customId;

const controlExecuted = await runControl(guildId, controlKey, async () => {
  switch (interaction.customId) {
    case "music_previous":
      previousPlayback(guildId);
      break;

    case "music_pause":
      pausePlayback(guildId);
      break;

    case "music_disconnect":
      await cleanupVoiceSession(
        guildId,
        `Отключено пользователем ${interaction.user.tag}.`
      );
      break;

    case "music_resume":
      resumePlayback(guildId);
      break;

    case "music_skip":
      skipPlayback(guildId);
      break;

    case "music_repeat": {
      const state = audioStates.get(guildId);

      if (state) {
        state.repeat =
          state.repeat === "off"
            ? "one"
            : state.repeat === "one"
              ? "all"
              : "off";
      }
      break;
    }

    case "music_shuffle": {
      const shuffled = shuffleQueue(guildId);

      if (!shuffled) {
        const reply = await interaction.followUp({
          content: "Для перемешивания нужно минимум два трека в очереди.",
          ephemeral: true,
        });

        const messages = sessionMessages.get(guildId) ?? [];
        messages.push(reply);
        sessionMessages.set(guildId, messages);
      }
      break;
    }

    case "music_volume_down": {
      const state = audioStates.get(guildId);
      if (state) {
        setPlaybackVolume(guildId, state.volume - 0.1);
      }
      break;
    }

    case "music_volume_up": {
      const state = audioStates.get(guildId);
      if (state) {
        setPlaybackVolume(guildId, state.volume + 0.1);
      }
      break;
    }
  }
});

if (!controlExecuted) {
  await interaction.followUp({
    content: "⏳ Подожди, выполняется другая команда управления.",
    ephemeral: true,
  });
  return;
}

if (interaction.customId === "music_disconnect") {
  return;
}
    const state = audioStates.get(guildId);

    if (state) {
      const status =
        state.player.state.status === AudioPlayerStatus.Playing
          ? "▶️ Играет"
          : state.player.state.status === AudioPlayerStatus.Paused
            ? "⏸️ На паузе"
            : "⏹️ Остановлен";

      const panel = createMusicPanel(state);

await interaction.message.edit(panel);
    }

    return;
  }
  if (!interaction.isChatInputCommand()) return;

  const guildId = interaction.guildId;

  if (interaction.commandName === "ping") {
    await interaction.reply("🎵 ZXCTONE на связи!");
    return;
  }

  if (
    guildId &&
    audioStates.has(guildId) &&
    ["queue", "pause", "resume", "skip", "volume", "move"]
      .includes(interaction.commandName)
  ) {
    trackSessionReply(guildId, interaction);
  }

   if (interaction.commandName === "join") {
    if (!interaction.guild || !interaction.guildId) return;

    await interaction.deferReply();

    let joined = false;

try {
  joined = await runControl(
    interaction.guildId,
    "voice",
    async () => {
      await connectToVoiceChannel(
        interaction.guild!,
        interaction.guildId!,
        interaction.user.id
      );
    }
  );
} catch (error) {
  await interaction.editReply(
    error instanceof Error
      ? error.message
      : "Не удалось подключиться к голосовому каналу."
  );
  return;
}

    if (!joined) {
      await interaction.editReply(
        "⏳ Подключение уже выполняется. Подожди немного."
      );
      return;
    }

    trackSessionReply(interaction.guildId, interaction);

    await interaction.editReply(
      "Бот подключился к голосовому каналу!"
    );

    deleteReplyLater(interaction);
    return;
  }

  
if (interaction.commandName === "play") {
  await interaction.deferReply();

  const hadActiveSession =
    !!interaction.guildId && audioStates.has(interaction.guildId);

  if (hadActiveSession && interaction.guildId) {
    trackSessionReply(interaction.guildId, interaction);
  }

  const song = interaction.options.getString("название", true);

  if (!interaction.guild || !interaction.guildId) {
    await interaction.editReply("Эта команда работает только на сервере.");
    return;
  }

  try {
    // 1. Сначала ищем трек в личной библиотеке автора команды
    const libraryResults = await searchLibrary(
      interaction.user.id,
      song
    );

    console.log(
  `Поиск в библиотеке: "${song}", пользователь: ${interaction.user.id}`
);

console.log(
  `Найдено в личной библиотеке: ${libraryResults.length}`
);

    if (libraryResults.length === 1) {
      const track = libraryResults[0];

      // Подключаемся к голосовому каналу
      const state = await connectToVoiceChannel(
        interaction.guild,
        interaction.guildId,
        interaction.user.id
      );

      if (!hadActiveSession) {
        trackSessionReply(interaction.guildId, interaction);
      }

      state.textChannelId = interaction.channelId;

      const wasIdle =
        state.player.state.status === AudioPlayerStatus.Idle;

      const requesterName =
        interaction.user.globalName ?? interaction.user.username;

      // Добавляем личный трек в общую очередь сервера
      const coverUrl = await getLibraryCoverUrl(track.cover_path);
      console.log("Обложка трека:", {
  coverPath: track.cover_path,
  coverUrl,
});
      const position = addToQueue(interaction.guildId, {
  title: track.title,
  artist: track.artist,
  source: "library",
  sourceId: track.id,
  libraryTrackId: track.id,
  url: null,
  previewUrl: null,
  duration: null,
  cover: coverUrl,
  requesterId: interaction.user.id,
  requesterName,
});

      if (wasIdle) {
  void startNextTrack(interaction.guildId);
} else {
  void updateNowPlayingMessage(interaction.guildId);
}

      await interaction.editReply(
        `🎵 **Добавлено из твоей библиотеки!**\n` +
        `Название: ${track.title}\n` +
        `Исполнитель: ${track.artist ?? "Не указан"}\n` +
        `Добавил: ${requesterName}\n` +
        `Позиция в очереди: ${position}`
      );

      deleteReplyLater(interaction);
      return;
    }

    if (libraryResults.length > 1) {
      const description = libraryResults
        .slice(0, 10)
        .map((track, index) =>
          `**${index + 1}. ${track.title}** — ${track.artist ?? "Неизвестный исполнитель"}`
        )
        .join("\n");

      await interaction.editReply(
        `🎵 В личной библиотеке найдено несколько совпадений:\n\n` +
        `${description}\n\n` +
        `Уточни название или исполнителя в команде /play.`
      );

      deleteReplyLater(interaction);
      return;
    }

    // 2. Ищем во внешних источниках
const rawResults = await searchExternalSources(song);
const results = deduplicateTracks(rawResults).slice(0, 5);
searchResults.set(interaction.user.id, results);

if (results.length === 0) {
  await interaction.editReply("Ничего не найдено.");
  deleteReplyLater(interaction);
  return;
}

const sourceNames = {
  youtube: "YouTube",
  itunes: "iTunes",
  soundcloud: "SoundCloud",
  library: "Библиотека",
};

const description = results.map((track, index) => {
  const source = sourceNames[track.source];

  return (
    `**${index + 1}. ${track.title}**\n` +
    `Исполнитель: ${track.artist ?? "Неизвестен"} · ${source}`
  );
}).join("\n\n");

const buttons = new ActionRowBuilder<ButtonBuilder>()
  .addComponents(
    ...results.map((track, index) =>
      new ButtonBuilder()
        .setCustomId(`select_track_${interaction.user.id}_${index}`)
        .setLabel(`Выбрать ${index + 1}`)
        .setStyle(ButtonStyle.Primary)
    )
  );

await interaction.editReply({
  content:
    `🔎 **Результаты поиска: ${song}**\n\n` +
    description +
    "\n\nВыбери подходящий трек:",
  components: [buttons],
});

  } catch (error) {
    console.error("Ошибка команды /play:", error);

    await interaction.editReply(
      error instanceof Error
        ? `Не удалось выполнить поиск: ${error.message}`
        : "Не удалось выполнить поиск."
    );

    deleteReplyLater(interaction);
  }

  return;
}

  if (interaction.commandName === "queue") {
    if (!interaction.guildId) {
      await interaction.reply("Эта команда работает только на сервере.");
      return;
    }

    const queue = getQueue(interaction.guildId);

    if (queue.length === 0) {
      await interaction.reply("🎵 Очередь пока пуста.");
      return;
    }

    const description = queue
      .map((track, index) =>
        `**${index + 1}. ${track.title}** — ${track.artist ?? "Неизвестный исполнитель"}`
      )
      .join("\n");

    await interaction.reply({
      content: `📋 **Очередь музыки:**\n\n${description}`,
    });

    deleteReplyLater(interaction);
    return;
  }

  if (interaction.commandName === "pause") {
    if (!interaction.guildId) return;

    const success = pausePlayback(interaction.guildId);

    await interaction.reply(
      success
        ? "⏸️ Музыка поставлена на паузу."
        : "Сейчас музыку нельзя поставить на паузу."
    );
    if (success) {
  void updateNowPlayingMessage(interaction.guildId);
}
      deleteReplyLater(interaction);
    return;
  }

  if (interaction.commandName === "resume") {
    if (!interaction.guildId) return;

    const success = resumePlayback(interaction.guildId);

    await interaction.reply(
      success
        ? "▶️ Воспроизведение продолжено."
        : "Сейчас нечего продолжать."
    );
    if (success) {
  void updateNowPlayingMessage(interaction.guildId);
}
      deleteReplyLater(interaction);
    return;
  }

  if (interaction.commandName === "skip") {
    if (!interaction.guildId) return;

    const state = audioStates.get(interaction.guildId);

    if (state?.switchingTrack || state?.starting) {
      await interaction.reply("⏳ Уже переключаю трек. Подожди немного.");
      return;
    }

    const success = skipPlayback(interaction.guildId);

    await interaction.reply(
      success
        ? "⏭️ Переключаю на следующий трек."
        : "Сейчас нечего пропускать."
    );

    deleteReplyLater(interaction);
    return;
  }

  if (interaction.commandName === "volume") {
    if (!interaction.guildId) return;

    const value = interaction.options.getInteger("значение", true);

    const success = setPlaybackVolume(
      interaction.guildId,
      value / 100
    );

    await interaction.reply(
      success
        ? `🔊 Громкость установлена на ${value}%.`
        : "Сначала запусти музыку командой /play."
    );
    if (success) {
  void updateNowPlayingMessage(interaction.guildId);
}
      deleteReplyLater(interaction);
    return;
  }
      if (interaction.commandName === "move") {
    if (!interaction.guildId) {
      await interaction.reply("Эта команда работает только на сервере.");
      return;
    }

    const from = interaction.options.getInteger("from", true) - 1;
    const to = interaction.options.getInteger("to", true) - 1;

    const success = moveInQueue(interaction.guildId, from, to);

    if (!success) {
      await interaction.reply(
        "❌ Не удалось переместить трек. Проверь номера треков в очереди."
      );
      deleteReplyLater(interaction);
      return;
    }

    await interaction.reply(
      `✅ Трек перемещён с позиции ${from + 1} на позицию ${to + 1}.`
    );
    deleteReplyLater(interaction);
    return;
  }
});

startUploadServer();

client.login(token);
