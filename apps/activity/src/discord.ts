
import {
  DiscordSDK,
  patchUrlMappings,
} from "@discord/embedded-app-sdk";
if (window.parent !== window) {
  patchUrlMappings([
    { prefix: "/api", target: "zxctone.onrender.com" },
    { prefix: "/lrclib", target: "lrclib.net" },
  ]);
}

const CLIENT_ID = import.meta.env.VITE_DISCORD_CLIENT_ID;
console.log("ZXCTONE: URL", window.location.href);
console.log("ZXCTONE: iframe", window.parent !== window);
console.log(
  "ZXCTONE: frame_id",
  new URLSearchParams(window.location.search).get("frame_id")
);
console.log("ZXCTONE: CLIENT_ID exists", Boolean(CLIENT_ID));

export const isDiscordActivity =
  window.parent !== window &&
  new URLSearchParams(window.location.search).has("frame_id");

export const discordSdk = isDiscordActivity
  ? new DiscordSDK(CLIENT_ID)
  : null;

let readyPromise: Promise<void> | null = null;

export function readyDiscordSdk(): Promise<void> {
  if (!discordSdk) {
    return Promise.reject(
      new Error("Страница открыта не внутри Discord Activity")
    );
  }

  if (!readyPromise) {
    readyPromise = discordSdk.ready();
  }

  return readyPromise;
}
