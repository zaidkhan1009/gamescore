// Draws a shared card on a canvas, following the look of the cards on screen.
import type { Card, Section, Tile } from "./cards";

export type Theme = { bg: string; surface: string; text: string; muted: string; line: string; resolve: (colour: string) => string };

export const WIDTH = 360;
const OUT = 12;
const PAD = 12;
const GAP = 10;
const LEFT = OUT + PAD;
const INNER = WIDTH - LEFT * 2;
const FONT = "system-ui, -apple-system, sans-serif";

type Ctx = CanvasRenderingContext2D;

function write(ctx: Ctx, text: string, x: number, y: number, size: number, weight: number, colour: string, align: CanvasTextAlign = "center") {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = colour;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y);
}

/** Splits at spaces so each line fits `width`. A single long word is left whole. */
function wrap(ctx: Ctx, text: string, width: number, size: number, weight = 400): string[] {
  ctx.font = `${weight} ${size}px ${FONT}`;
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const joined = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
    if (lines.length && ctx.measureText(joined).width <= width) lines[lines.length - 1] = joined;
    else lines.push(word);
  }
  return lines;
}

/** Writes wrapped lines from `y` downwards and returns the new `y`. */
function paragraph(ctx: Ctx, text: string, x: number, y: number, width: number, size: number, weight: number, colour: string, align: CanvasTextAlign = "center") {
  const height = Math.round(size * 1.4);
  for (const line of wrap(ctx, text, width, size, weight)) {
    write(ctx, line, x, y + height / 2, size, weight, colour, align);
    y += height;
  }
  return y;
}

function box(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

/** The height a tile's contents need. */
function tileHeight(ctx: Ctx, tile: Tile, width: number): number {
  const count = (text: string, size: number, weight = 400) => wrap(ctx, text, width - 8, size, weight).length * Math.round(size * 1.4);
  return (
    6 + 6 + count(tile.name, 15, 700) + (tile.detail ? count(tile.detail, 12) : 0) + 48 +
    tile.lines.reduce((sum, line) => sum + count(line, 13), 0) + (tile.badge ? 18 : 0) + 6
  );
}

function drawTile(ctx: Ctx, tile: Tile, x: number, y: number, w: number, h: number, theme: Theme) {
  const colour = theme.resolve(tile.colour);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.clip();
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = colour;
  ctx.fillRect(x, y, w, h);
  ctx.globalAlpha = 1;
  ctx.fillRect(x, y, w, 6);
  ctx.restore();

  const middle = x + w / 2;
  let at = paragraph(ctx, tile.name, middle, y + 12, w - 8, 15, 700, theme.text);
  if (tile.detail) at = paragraph(ctx, tile.detail, middle, at, w - 8, 12, 400, theme.muted);
  write(ctx, tile.big, middle, at + 24, 40, 800, theme.text);
  at += 48;
  for (const line of tile.lines) at = paragraph(ctx, line, middle, at, w - 8, 13, 400, theme.text);
  if (tile.badge) write(ctx, tile.badge, middle, at + 9, 12, 700, theme.text);
}

function drawSection(ctx: Ctx, section: Section, y: number, theme: Theme): number {
  if (section.heading) {
    write(ctx, section.heading, LEFT, y + 10, 14, 700, theme.text, "left");
    y += 22;
  }
  const cells = section.columns ? [section.columns, ...section.rows] : section.rows;
  const count = cells[0].length;
  // Each column is as wide as its widest cell; the room left over is shared out after the first.
  ctx.font = `700 13px ${FONT}`;
  const widths = cells[0].map((_, c) => Math.max(...cells.map((row) => ctx.measureText(row[c]).width)));
  const spare = (INNER - widths.reduce((sum, w) => sum + w, 0)) / (widths.length - 1);
  const edges = widths.map((_, c) => LEFT + widths.slice(0, c + 1).reduce((sum, w) => sum + w, 0) + spare * c);
  cells.forEach((row, i) => {
    const heading = section.columns !== undefined && i === 0;
    row.forEach((cell, c) => {
      if (c === 0) write(ctx, cell, LEFT, y + 13, 13, 500, theme.muted, "left");
      else write(ctx, cell, edges[c], y + 13, 13, heading ? 700 : 400, theme.text, "right");
    });
    y += 26;
    ctx.fillStyle = theme.line;
    ctx.fillRect(LEFT, y - 1, INNER, 1);
  });
  return y;
}

/** Draws the whole picture and returns its height. */
export function drawCard(ctx: Ctx, card: Card, theme: Theme, height: number): number {
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, WIDTH, height);

  let y = OUT;
  y = paragraph(ctx, card.context, WIDTH / 2, y, WIDTH - OUT * 2, 13, 700, theme.muted) + 6;
  const top = y;
  // The card behind: `height` is known once a first pass has measured it.
  const bottom = height - OUT - 24;
  if (bottom > top) {
    box(ctx, OUT, top, WIDTH - OUT * 2, bottom - top, 12, theme.line);
    box(ctx, OUT + 1, top + 1, WIDTH - OUT * 2 - 2, bottom - top - 2, 11, theme.surface);
  }

  const x = card.centred ? WIDTH / 2 : LEFT;
  const align: CanvasTextAlign = card.centred ? "center" : "left";
  y = paragraph(ctx, card.title, x, y + PAD, INNER, 16, 700, theme.text, align);
  if (card.subtitle) y = paragraph(ctx, card.subtitle, x, y, INNER, 13, 400, theme.muted, align);
  y += GAP;

  const tiles = card.tiles ?? [];
  const width = (INNER - GAP) / 2;
  for (let i = 0; i < tiles.length; i += 2) {
    const two = tiles.slice(i, i + 2);
    const h = Math.max(...two.map((t) => tileHeight(ctx, t, width)));
    two.forEach((tile, n) => drawTile(ctx, tile, LEFT + n * (width + GAP), y, width, h, theme));
    y += h + GAP;
  }

  if (card.bar) {
    const parts = card.bar.filter((p) => p.value > 0);
    const total = parts.reduce((sum, p) => sum + p.value, 0);
    const room = INNER - 2 * (parts.length - 1);
    let at = LEFT;
    for (const part of parts) {
      const w = (part.value / total) * room;
      box(ctx, at, y, w, 14, 3, theme.resolve(part.colour));
      at += w + 2;
    }
    y += 20;
  }
  if (card.caption) y = paragraph(ctx, card.caption, WIDTH / 2, y, INNER, 13, 400, theme.muted) + GAP;
  for (const section of card.sections ?? []) y = drawSection(ctx, section, y, theme) + GAP;

  const end = y - GAP + PAD;
  write(ctx, "🏓 Table Tennis Game Score", WIDTH / 2, end + 14, 12, 700, theme.muted);
  return end + 24 + OUT;
}
