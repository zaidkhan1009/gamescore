// Turning a card into a picture and handing it to the phone's share menu.
import type { Card } from "./cards";
import { drawCard, WIDTH, type Theme } from "./draw";

const SCALE = 3;

function screenTheme(): Theme {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string) => style.getPropertyValue(name).trim();
  return {
    bg: read("--bg"),
    surface: read("--surface"),
    text: read("--text"),
    muted: read("--muted"),
    line: read("--line"),
    resolve: (colour) => (colour.startsWith("var(") ? read(colour.slice(4, -1)) : colour),
  };
}

/**
 * A PNG of the card in the colours on screen. It is made without waiting, because
 * a phone only opens its share menu straight after a tap.
 */
export function cardImage(card: Card): { url: string; file: File } {
  const theme = screenTheme();
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const height = drawCard(ctx, card, theme, 0);
  canvas.width = WIDTH * SCALE;
  canvas.height = height * SCALE;
  ctx.scale(SCALE, SCALE);
  drawCard(ctx, card, theme, height);

  const url = canvas.toDataURL("image/png");
  const bytes = Uint8Array.from(atob(url.split(",")[1]), (c) => c.charCodeAt(0));
  return { url, file: new File([bytes], card.file, { type: "image/png" }) };
}

export type ShareOutcome = "shared" | "cancelled" | "unavailable";

export async function shareImage(file: File, device: Partial<Pick<Navigator, "share" | "canShare">> = navigator): Promise<ShareOutcome> {
  const data = { files: [file] };
  if (!device.share || !device.canShare?.(data)) return "unavailable";
  try {
    await device.share(data);
    return "shared";
  } catch (err) {
    return (err as Error).name === "AbortError" ? "cancelled" : "unavailable";
  }
}
