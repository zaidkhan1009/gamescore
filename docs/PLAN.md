# Table Tennis Score Tracker: Phase 1 plan (one game)

Status: Phases 1 (one game) and 2 (matches, unlimited games, custom points, tournaments, team names, recorded shots) and 3 (history, player records, typed-in results) built. Deployment: see DEPLOY.md. Chosen: option B, Supabase storage, one tap per point under the player who ended the rally (replaces the tiers in section 4 and the browser-only storage in section 7).

## 1. Goal and scope

Score one game of singles or doubles live, courtside, and show stats and insights during and after it.

| In Phase 1 | Later |
|---|---|
| Singles and doubles, one game to 11 | Best-of-N matches |
| Automatic server and receiver | Player profiles, head-to-head |
| Point, let, undo, correction | History by date, trends |
| Live stats and end-of-game summary | Multi-device live view, accounts |
| Game survives a page refresh | Rankings, export, tournaments |

Assumed (change if wrong): one person scores on a phone or tablet, casual or club play, works offline.

## 2. Rules the app must enforce

From the [Table Tennis England 2026-27 Laws](https://www.tabletennisengland.co.uk/content/uploads/2026/07/Laws-of-Table-Tennis-2026-27.pdf), which reproduce the ITTF Laws. The text was extracted by script and some lines dropped out, so the lines marked * come from general knowledge and need a check against the PDF.

| Rule | Law | App behaviour |
|---|---|---|
| First to 11; from 10-10, win by 2 * | 2.11 | Detect game end automatically |
| Serve changes every 2 points; every point from 10-10 | 2.13.3 | Derive server from the score |
| Doubles: previous receiver serves, previous server's partner receives | 2.13.5 | Rotation A→X, X→B, B→Y, Y→A |
| Doubles: players hit in strict sequence; serve goes right half to right half | 2.6, 2.8 | Court diagram showing who serves to whom |
| A let is not scored | 2.5.3, 2.9 | "Let" button, logged, score unchanged |
| Wrong server or receiver: correct it, points already scored stand | 2.14 | No rescoring; app shows who should serve |
| Last possible game: ends change at 5 *; doubles receiving pair swaps order | 2.13.6, 2.13.7 | Setup toggle |
| Expedite: after 10 minutes unless 18+ points scored, or on request; serve alternates each point; receiver wins on 13th return | 2.15 | Phase 1: manual button only, no rally counter |

**Edge case to decide:** a one-game match is by definition the last possible game, so the 5-point change strictly applies. Casual players often skip it. Proposal: toggle, off by default.

## 3. What others do

- The table tennis apps that turned up are mainly scoreboards: [PingpongPoints](https://apps.apple.com/ba/app/pingpongpoints/id6747377184) rotates serve automatically; [Table Tennis SB](https://apps.apple.com/app/id6751131004) adds win rates and head-to-head.
- Tennis trackers go further with serve and return win rates and momentum views, for example [SportTrack](https://apps.apple.com/app/id6761398799) and [TennisTrend](https://apps.apple.com/bf/app/tennistrend/id1074409649).
- Match-analysis research centres on serve, receive, rally length and the first attacking shot ([example](https://link.springer.com/content/pdf/10.1007%2Fs12662-019-00575-4.pdf)).

This was a short search of store listings and paper summaries, not hands-on testing. The apparent gap: serve and momentum insights for table tennis, including doubles.

## 4. Stats

The key trade-off is taps per point. More detail means more mistakes courtside.

### Tier 1: one tap per point (who won it)
- Points won on serve and on receive, per side and per server
- Momentum chart (score difference after each point)
- Longest run, lead changes, times level, biggest lead, biggest comeback
- Game points held, converted and saved
- Record after 10-10
- Game duration

### Tier 2: optional second tap (how it ended, and by whom)
- Winner, opponent's error, service ace, service fault, net or edge
- Per-player contribution in doubles
- Forehand or backhand

### Tier 3: not planned
Rally length, ball placement, spin, third-ball analysis. These need video or a second scorer.

**Limits to show honestly**
- A game has few points, so show counts with percentages ("6 of 9", not only "67%").
- With Tier 1 alone, doubles stats are per team and per serving turn. They cannot say which partner won a point.

### Insights
Plain rules turned into sentences, no AI needed. Examples:
- "A won 8 of 10 points on serve but only 3 of 9 receiving."
- "Turning point: B took 5 in a row from 4-6 to 9-6."
- "A saved 2 game points."

## 5. Screens

1. **Setup:** singles or doubles, names, who serves first, who receives first (doubles), toggles.
2. **Live:** two large tap zones, score, server marker, court diagram, Let, Undo, Swap sides, game point banner.
3. **Summary:** result, momentum chart, stat tiles, insights, point timeline, New game.

Live stats sit below the scoring area so they never get in the way of a tap.

## 6. Design

**Store the events, calculate everything else.** A game is its setup plus an ordered list of events. Score, server, winner and stats are recalculated from that list. Undo is removing the last event.

```ts
type Player = { id: string; name: string };
type Game = {
  id: string; matchId: string | null; gameNumber: number;
  createdAt: string;                       // ISO date
  format: "singles" | "doubles";
  sides: { A: Player[]; B: Player[] };
  firstServer: string; firstReceiver: string;
  options: { decidingGameSwitch: boolean };
  events: Event[];
};
type Event =
  | { type: "point"; to: "A" | "B"; at: string; how?: string; by?: string }
  | { type: "let"; at: string }
  | { type: "expedite"; at: string };
```

`matchId`, `gameNumber`, player ids and timestamps are there now so sets and dates can be added without rewriting saved games.

## 7. Build options

| | A. Single HTML file | B. React + TypeScript web app | C. Web app + database |
|---|---|---|---|
| Setup | None | Install Node.js (not on this Mac) | Node.js plus Supabase or a server |
| Speed to first version | Fastest | Medium | Slowest |
| Adding sets, history | Gets messy | Clean | Clean |
| Offline | Yes | Yes | Extra work |
| Several devices | No | No | Yes |

**Recommendation: B**, saving in the browser for now. The rules engine stays separate from the screens and gets its own tests, and a database can be added later. Choose A if you do not want to install anything.

## 8. Build steps

1. Rules engine with tests, no UI.
2. Setup and live scoring screens.
3. Stats, momentum chart, insights.
4. Save and resume, phone layout, full playthrough.

### Done means
- 11-9 ends the game; 11-10 does not; 12-10 does.
- Singles and doubles server order is correct before and after 10-10.
- Undo works across a serve change and after the winning point.
- A let changes neither score nor server.
- Expedite cannot start once 18 points are scored.
- Refreshing mid-game loses nothing.
- Stats match a hand count of a recorded game.

## 9. Roadmap

Phase 2: matches (best of 3, 5, 7; ends and serve carry-over). Phase 3: players, dates, history, head-to-head. Phase 4: sync across devices.

## 10. Decisions needed

1. Build option: B (recommended), A or C?
2. Stats input: Tier 1 only, or Tier 1 with optional Tier 2 (recommended)?
3. Main scoring device: phone (assumed), tablet or laptop?
