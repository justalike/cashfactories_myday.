# My day — personal calendar and news PoC

An interactive proof of concept for the unpaid **Personal calendar and news** test task. It is a local application draft, not a production service.

## Run

Requirements: Bun 1.5+ (the project was verified with Bun 1.5.0). No API keys or paid services are needed.

```bash
# From the project root
bun install
bun run build
bun run start
```

Open <http://localhost:3100>. The server defaults to port 3100 and serves the built React app and the JSON API from the same origin. `data/dashboard.db` is created automatically.

For frontend development, run `bun run dev:api` and `bun run dev:web` in separate terminals. The Vite proxy targets port 3100; if you use another API port, change `server.proxy["/api"]` in `vite.config.ts` or use the production build.

## Verify

```bash
bun run typecheck
bun test tests
bun run build
```

The tests cover date validation, age/zodiac boundaries, interest matching, positive/negative feedback, recency tie-breaking, and live-style item ranking. The live API was also checked for profile validation, per-day habit logs, live feedback persistence, adaptation reset, Tarot/dice persistence, source fallback, and static frontend serving.

## What works in this draft

- **Profile:** name, birth date, and comma-separated interests. The API rejects malformed/future birth dates. Age is calculated in UTC as of the server’s current date; zodiac is calculated from the birth date.
- **Calendar and habits:** choose a date with the date input, arrows, or week strip. Create habits and toggle them for that exact day. Each habit shows a seven-day history ending on the selected day plus its total completion count. Deleting a habit also deletes its logs.
- **Live news:** by default, the server fetches real Hacker News stories through the free Algolia HN API. It needs no API key, caches responses for five minutes, and uses up to four profile interests as queries. Each item has a real external link and, when available, a Hacker News discussion link. Summaries are real story metadata (points/comments), not fabricated article summaries.
- **Demo fallback:** if the live source is unavailable, the API returns the eight fictional demo stories with a visible warning and a `mock` source badge. They use reserved `example.com` links and are never presented as live reporting. Set `NEWS_MODE=mock` to force the demo feed or `NEWS_OFFLINE=1` to test a hard 503 error. `HN_API_BASE` can override the API endpoint for testing.
- **Adaptation:** `Interested` / `Not interested` buttons save feedback. Clicking the active button again clears that feedback. Interest matches add `interestWeight` per matching topic; interested adds `feedbackWeight`; not interested subtracts it. Ties use newest publication time, then id. Weights are whole numbers from 0 to 10; defaults are **3** and **5**. The controls save weights, and **Reset adaptation** clears all news feedback and restores those defaults without deleting the profile or habits.
- **Entertainment:** a deterministic affirmation/horoscope for the selected day and zodiac, three face-down Tarot choices, and a virtual dice roll. Every explicit Tarot click or dice click creates a new random result; repeats are allowed and nothing is drawn automatically. The last Tarot and dice results are saved locally and labeled as such. All of these tiles are entertainment only.
- **Interaction and motion:** profile editing and feed tuning open drawers; story titles open a detail drawer with original/discussion links; news has **For you** and **Latest** tabs; habits have expandable history accordions; entertainment has **Daily**, **Tarot**, and **Dice** tabs. Toasts confirm actions, tiles and drawers animate, and `prefers-reduced-motion` disables non-essential motion.
- **Persistence:** profile, habits/logs, news feedback, adaptation weights, and last Tarot/dice results are stored in SQLite. Reloading the page restores them. There is no account system.
- **UI states:** loading indicators, empty states, and retryable error states are present. The layout collapses to one column on narrow screens.

## Data and reset

SQLite file: `data/dashboard.db` (override with the `DATA_DIR` environment variable). The `data/` directory is gitignored. Tables are `profile`, `habits`, `habit_logs`, `news_feedback`, `adaptation_state`, and `entertainment_state`.

The server reads only non-secret environment variables: `PORT`, `DATA_DIR`, `NEWS_MODE`, `NEWS_OFFLINE`, and `HN_API_BASE`. It does not read credentials or API keys.

To reset **all** PoC data, stop the server and delete `data/dashboard.db` (and any `dashboard.db-wal` / `dashboard.db-shm` files), then restart. To reset only personalization, use **Reset adaptation** in the UI. No secrets are stored in the repository.

## External services and limitations

- Live news uses `https://hn.algolia.com/api/v1/search_by_date` by default and requires no key. To test the unavailable-source state, start with `NEWS_OFFLINE=1 bun run start`; `/api/news` returns 503 and the news tile shows a retryable error. With an ordinary live fetch failure, the API instead returns the labeled mock fallback.
- Tarot, dice, horoscope, and affirmations use local random/deterministic logic. They are not predictive or professional advice.
- Hacker News is technology-focused rather than a general newspaper feed, and its API can rate-limit or be unavailable. Live story summaries contain metadata only. Authentication, multi-user support, and production deployment remain outside this PoC.
- The database is local to this folder. No database or personalization data is sent to any external service.

## Screenshots

- `screenshots/dashboard-wide.png` — wide dashboard with live Hacker News.
- `screenshots/dashboard-narrow.png` — narrow/mobile layout.
- `screenshots/story-drawer.png` — animated story-detail drawer with real links and feedback controls.

The screenshots use a fictional demo profile; news is fetched live when the source is available.

## Main code map

- `server.ts` — Bun HTTP API, SQLite schema, persistence, static serving.
- `domain.ts` — mocked feed, shared live/mock ranking, Tarot/deck and entertainment text.
- `shared/dates.ts`, `shared/types.ts` — shared validation/date logic and types.
- `src/App.tsx`, `src/ui.tsx`, `src/api.ts`, `src/styles.css` — React dashboard, drawers/toasts, and responsive styling/motion.
- `tests/logic.test.ts` — pure logic tests.
