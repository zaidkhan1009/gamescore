# Game Score

A table tennis score tracker.

Score singles or doubles matches, see game and match stats as you go, and group matches into tournaments.

## Run

```bash
npm install
npm run dev
```

Open http://localhost:5173. For a phone on the same Wi-Fi, use `npm run dev -- --host` and open the "Network" address it prints.

Settings come from `.env.local` (see `.env.example`).

## Setting up a match

Pick singles or doubles, then the players: choose a saved name, or type a new one and tap "Add". Each side can also have an optional team name, saved the same way. In tournament standings a named team is one entry, whoever played for it.

- **Games:** 1, best of 3, 5, 7, or unlimited (play until you tap "End match").
- **Points to win:** 11, 21 or any number from 3 to 99, always by 2.
- **Serve changes every:** 2 points (official) or 5.

## Teams and renaming

The Manage tab renames players, teams and tournaments, and sets up teams of 2 or 4 players with unique names. Everything is stored by id, so a new name also shows on past matches. Pick a team to switch to doubles and fill in its players, or pick the players and their team is filled in when only one fits.

Defaults for a new match: unlimited games, 16 points, serve changes every 5, no change of ends in a deciding game.

## Skipping the scorecard part-way

During a game, the "Final score" boxes under the scorecard record the result directly. Points already tapped stay saved, and Undo returns to the scorecard.

## Slow or lost connection

Every change is written to browser storage first, then sent. Failed sends retry after 1, 2, 4 seconds and so on, up to every 30 seconds, and at once when the phone reconnects. The header shows how many are waiting. A row the database rejects is set aside with a "Try again" button, so it does not block the others. Kafka is not used.

## Locking the phone

Phones often reload a web page after being locked. The match, the setup screen (teams, players, options, typed scores) and the scoring screen's choices (swapped sides, picked shot, next server, half-typed score) are kept in the browser and come back. Choices not touched for 6 hours are dropped; a started match is kept until it is ended. If the browser refuses to save, the scoring screen says so.

## Entering a result without the scorecard

Choose "Enter result" under "How to score", pick the players, then type each game's score and the date. Only possible final scores are accepted. Edit or remove it later under History.

A match with `final_score` set to true in the database has no "Edit result" button. Use it for results that must not change, such as old ones imported with games won only. In the app, only **Add a day's result** sets it.

## History

Matches by date (filter by player) and each player's record, both filterable by a period (this or last week, month or year, or the last 2 weeks or 2, 3 or 6 months; "This week" is selected first, and weeks start on Monday), a specific date or a date range. "Last 2 months" counts back from today, while "Last month" is the previous calendar month. A summary card totals matches and games won for the selection, with a colour for each team or pair that is also used on the result cards, where the winner comes first and is labelled; each team keeps its colour. **Add a day's result** records how many games each side won on a date (two teams, or players picked for singles or doubles), without single game scores; it asks for confirmation because it cannot be edited afterwards. Records show: wins and losses, games, points, deuce games, recent form and head to head. Shots and errors come from scorecard matches only.

A **share icon** is on each result card, the summary (for the dates and player selected), the player records table and a single player's details (tap a name). It makes a picture of the card in the colours on screen and opens the device's own share menu (iPhone, Android, Windows and Mac). A browser that has no share menu, such as desktop Firefox or an in-app preview, saves the picture to downloads instead. Meanwhile a small "Sharing…" note (or "Saving picture…") with a sliding bar shows at the bottom. The picture carries the names and figures shown, never a link to the app. Its file name says what it is, for example `table-tennis-summary-2026-12-07-to-2026-12-11.png`.

## Deuce and advantage

The scoreboard shows Deuce and Advantage, and the point-by-point list marks them. The `game_points` database view has a `call` column: `deuce`, `advantage` or `win`. Typed-in results keep final scores only.

## Sign-in (off while testing)

The app currently opens directly, so anyone who has the link can see, add and change matches. Turn sign-in on before sharing it:

1. Supabase dashboard, project `table-tennis-tracker`: Authentication, Users, Add user, Create new user. Add yourself and each friend, with "Auto Confirm User" ticked.
2. Authentication, Sign In / Providers: turn off "Allow new users to sign up".
3. SQL Editor: put those accounts on the members list.

   ```sql
   insert into public.members (user_id)
   select id from auth.users where email in ('you@example.com', 'friend@example.com')
   on conflict do nothing;
   ```

4. SQL Editor: run `supabase/lockdown/close_anonymous_access.sql`. Do this only after step 3, or nobody can get in.

Adding or removing friends later: [docs/SIGN_IN.md](docs/SIGN_IN.md).

## Deploying

Hosted on Vercel (free plan, personal use only). A merge into `main` deploys automatically; every pull request gets its own preview. `main` accepts changes only through pull requests.

```bash
git switch -c my-change
```

```bash
git commit -am "Describe the change"
```

```bash
git push -u origin my-change
```

```bash
gh pr create --fill
```

Previews use the same database as the live site. Sign-in for the app is off, so see the section above before sharing the live address. More: [docs/DEPLOY.md](docs/DEPLOY.md).

## Tournaments

Create one on the Tournaments tab. Put matches in it when setting one up, from a finished match, or from the tab's "Add finished matches" list. Standings rank by matches won, draws, game difference, then point difference. There are no brackets or fixtures.

## Scoring

1. **Shot played (optional):** under the player who hit it, tap Hit, Smash, Net placement, White line or Net drop. The shot cards then fold into one line and the screen moves so step 2 is in view; tap that line to pick again. Tap what the other side did; the point goes to the shot's side.
2. **How the point ended:** under the player who lost the rally, tap Net, Out, Missed or Other. For a bad serve, tap **Serve fault by (server)** below the cards. The point goes to the other side.

## Between games

The app handles what the rules carry over:

- Who served first now receives first. In doubles you pick the server and the receiver follows.
- Ends swap every game, and at 5 points in the deciding game.
- Expedite, once on, stays on for the rest of the match.

## Code

| File | Contents |
|---|---|
| `src/engine.ts` | Rules for a game: score, server, receiver, game end |
| `src/match.ts` | Rules for a match: games won, what carries over |
| `src/stats.ts` | Stats and insight sentences |
| `src/tournament.ts` | Standings |
| `src/manual.ts` | Checks for typed-in results |
| `src/records.ts` | Player records |
| `src/outbox.ts` | Save queue and retries |
| `src/teams.ts` | Team auto-pick |
| `src/store.ts` | Supabase and offline queue |
| `src/draft.ts` | Keeps screen choices across a reload |
| `supabase/migrations/` | Database schema |

## Known limits

- Sign-in is not switched on yet, so anyone with the publishable key can read, add and change data (not delete). Follow docs/SIGN_IN.md before putting the app on the internet.
- Players and teams cannot be removed in the app; use the Supabase dashboard.
- Expedite is switched on by hand; the 13-return count is not tracked.
- A scorecard match cannot be edited after you leave it.
- A match in progress lives in one browser; it cannot be continued on another device.
- The app needs the page already open to work offline.
