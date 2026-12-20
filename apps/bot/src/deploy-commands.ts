import path from "node:path";
import dotenv from "dotenv";
import { REST, Routes, SlashCommandBuilder } from "discord.js";

dotenv.config({
  path: path.resolve(process.cwd(), "../../.env"),
});

const token = process.env.DISCORD_TOKEN;
const clientId = "1582550077409329265";
const guildId = "1531682401380470917";

if (!token) {
  throw new Error("Не найден DISCORD_TOKEN в .env");
}

const commands = [
  new SlashCommandBuilder()
    .setName("ping")
    .setDescription("Проверить работу бота"),

  new SlashCommandBuilder()
    .setName("play")
    .setDescription("Найти музыку")
    .addStringOption(option =>
      option
        .setName("название")
        .setDescription("Название песни или исполнителя")
        .setRequired(true)
    ),

  new SlashCommandBuilder()
  .setName("pause")
  .setDescription("Поставить музыку на паузу"),

  new SlashCommandBuilder()
  .setName("resume")
  .setDescription("Продолжить воспроизведение"),

  new SlashCommandBuilder()
  .setName("skip")
  .setDescription("Пропустить текущий трек"),

  new SlashCommandBuilder()
  .setName("volume")
  .setDescription("Изменить громкость")
  .addIntegerOption((option) =>
    option
      .setName("значение")
      .setDescription("Громкость от 0 до 100")
      .setMinValue(0)
      .setMaxValue(100)
      .setRequired(true)
  ),

  new SlashCommandBuilder()
    .setName("join")
    .setDescription("Подключить бота к голосовому каналу"),

  new SlashCommandBuilder()
    .setName("queue")
    .setDescription("Показать очередь музыки"),

  new SlashCommandBuilder()
    .setName("move")
    .setDescription("Переместить трек в очереди")
    .addIntegerOption(option =>
      option
        .setName("from")
        .setDescription("Номер трека")
        .setMinValue(1)
        .setRequired(true)
    )
    .addIntegerOption(option =>
      option
        .setName("to")
        .setDescription("Новое место трека")
        .setMinValue(1)
        .setRequired(true)
    ),
].map(command => command.toJSON());
const rest = new REST({ version: "10" }).setToken(token);

async function main() {
  await rest.put(
    Routes.applicationGuildCommands(clientId, guildId),
    { body: commands },
  );

  console.log("Команды успешно зарегистрированы!");
}

main().catch(console.error);