import { Database } from "bun:sqlite";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  AFFIRMATIONS,
  DEFAULT_WEIGHTS,
  HOROSCOPE_LINES,
  MOCK_NEWS,
  TAROT_DECK,
  hashString,
  rankItems,
  rankNews,
} from "./domain.ts";
import type { NewsItemInput } from "./domain.ts";
import {
  calculateAge,
  getZodiac,
  isValidISODate,
  todayISO,
} from "./shared/dates.ts";
import type {
  AdaptationWeights,
  DiceResult,
  EntertainmentState,
  Profile,
  Sentiment,
  TarotResult,
} from "./shared/types.ts";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, "data");
mkdirSync(DATA_DIR, { recursive: true });
const db = new Database(path.join(DATA_DIR, "dashboard.db"));
db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
db.exec(`
  CREATE TABLE IF NOT EXISTS profile (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    name TEXT NOT NULL DEFAULT '',
    birth_date TEXT,
    interests TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL
  );
  INSERT OR IGNORE INTO profile (id, name, birth_date, interests, updated_at)
    VALUES (1, '', NULL, '[]', '${new Date().toISOString()}');
  CREATE TABLE IF NOT EXISTS habits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS habit_logs (
    habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
    day TEXT NOT NULL,
    completed INTEGER NOT NULL DEFAULT 1 CHECK (completed IN (0, 1)),
    PRIMARY KEY (habit_id, day)
  );
  CREATE TABLE IF NOT EXISTS news_feedback (
    news_id TEXT PRIMARY KEY,
    sentiment TEXT NOT NULL CHECK (sentiment IN ('interested', 'not_interested')),
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS adaptation_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    weights TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  INSERT OR IGNORE INTO adaptation_state (id, weights, updated_at)
    VALUES (1, '${JSON.stringify(DEFAULT_WEIGHTS)}', '${new Date().toISOString()}');
  CREATE TABLE IF NOT EXISTS entertainment_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    tarot TEXT,
    dice TEXT,
    updated_at TEXT NOT NULL
  );
  INSERT OR IGNORE INTO entertainment_state (id, tarot, dice, updated_at)
    VALUES (1, NULL, NULL, '${new Date().toISOString()}');
`);

class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    const value: unknown = await req.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new ApiError(400, "Expected a JSON object");
    }
    return value as Record<string, unknown>;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, "Invalid JSON body");
  }
}

function parseInterests(value: unknown): string[] {
  if (typeof value !== "string") throw new ApiError(400, "Interests must be comma-separated text");
  const interests = [...new Set(value.split(",").map((item) => item.trim().toLowerCase()).filter(Boolean))];
  if (interests.length > 12 || interests.some((item) => item.length > 40)) {
    throw new ApiError(400, "Use at most 12 interests, each no longer than 40 characters");
  }
  return interests;
}

function readProfile(): Profile {
  const row = db.query("SELECT name, birth_date, interests FROM profile WHERE id = 1").get() as {
    name: string;
    birth_date: string | null;
    interests: string;
  };
  const birthDate = row.birth_date;
  return {
    name: row.name,
    birthDate,
    interests: JSON.parse(row.interests) as string[],
    age: birthDate ? calculateAge(birthDate) : null,
    zodiac: birthDate ? getZodiac(birthDate) : null,
  };
}

function readWeights(): AdaptationWeights {
  const row = db.query("SELECT weights FROM adaptation_state WHERE id = 1").get() as { weights: string };
  return JSON.parse(row.weights) as AdaptationWeights;
}

function readFeedback(): Record<string, Sentiment> {
  const rows = db.query("SELECT news_id, sentiment FROM news_feedback").all() as {
    news_id: string;
    sentiment: Sentiment;
  }[];
  return Object.fromEntries(rows.map((row) => [row.news_id, row.sentiment]));
}

interface HNHit {
  objectID?: string;
  title?: string | null;
  url?: string | null;
  created_at?: string;
  points?: number | null;
  num_comments?: number | null;
}

interface LiveCacheEntry {
  key: string;
  items: NewsItemInput[];
  expiresAt: number;
}

let liveCache: LiveCacheEntry | null = null;
let livePending: { key: string; promise: Promise<NewsItemInput[]> } | null = null;
const liveEndpoint = process.env.HN_API_BASE || "https://hn.algolia.com/api/v1/search_by_date";

function safeExternalUrl(value: string | null | undefined, fallback: string): string {
  if (!value) return fallback;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : fallback;
  } catch {
    return fallback;
  }
}

async function fetchLiveItems(interests: string[]): Promise<NewsItemInput[]> {
  const queries = (interests.length > 0 ? interests : ["technology"]).slice(0, 4);
  const key = queries.join("|");
  if (liveCache?.key === key && liveCache.expiresAt > Date.now()) return liveCache.items;
  if (livePending?.key === key) return livePending.promise;

  const promise = (async () => {
    const responses = await Promise.all(queries.map(async (query) => {
      const endpoint = new URL(liveEndpoint);
      endpoint.searchParams.set("query", query);
      endpoint.searchParams.set("tags", "story");
      endpoint.searchParams.set("hitsPerPage", "3");
      const response = await fetch(endpoint, { signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error(`Hacker News returned ${response.status}`);
      const payload = await response.json() as { hits?: HNHit[] };
      return (payload.hits || []).map((hit): NewsItemInput | null => {
        if (!hit.objectID || !hit.title) return null;
        const discussionUrl = `https://news.ycombinator.com/item?id=${hit.objectID}`;
        return {
          id: `hn-${hit.objectID}`,
          title: hit.title,
          source: "Hacker News",
          url: safeExternalUrl(hit.url, discussionUrl),
          discussionUrl,
          summary: `Real Hacker News story · ${hit.points || 0} points · ${hit.num_comments || 0} comments`,
          topics: [query],
          publishedAt: hit.created_at || new Date().toISOString(),
        };
      }).filter((item): item is NewsItemInput => item !== null);
    }));
    const items = responses.flat();
    if (items.length === 0) throw new Error("Hacker News returned no stories");
    return [...new Map(items.map((item) => [item.id, item])).values()];
  })();

  livePending = { key, promise };
  try {
    const items = await promise;
    liveCache = { key, items, expiresAt: Date.now() + 5 * 60 * 1000 };
    return items;
  } finally {
    if (livePending?.promise === promise) livePending = null;
  }
}

async function getNews() {
  if (process.env.NEWS_OFFLINE === "1") {
    throw new ApiError(503, "News source is unavailable (demo outage mode)");
  }
  const profile = readProfile();
  const feedback = readFeedback();
  const weights = readWeights();
  if (process.env.NEWS_MODE === "mock") {
    return { items: rankNews(profile.interests, feedback, weights), weights, source: "mock" as const };
  }
  try {
    const items = await fetchLiveItems(profile.interests);
    return {
      items: rankItems(items, profile.interests, feedback, weights),
      weights,
      source: "live" as const,
      fetchedAt: new Date().toISOString(),
    };
  } catch (error) {
    console.warn("Live news unavailable; using labeled demo feed:", error instanceof Error ? error.message : error);
    return {
      items: rankNews(profile.interests, feedback, weights),
      weights,
      source: "mock" as const,
      warning: "Live news is unavailable. Showing clearly labeled demo stories.",
    };
  }
}

function validDay(value: string | null): string {
  const day = value || todayISO();
  if (!isValidISODate(day)) throw new ApiError(400, "Day must use YYYY-MM-DD format");
  return day;
}

function listHabits(day: string) {
  const habits = db.query(`
    SELECT h.id, h.title,
      COALESCE(selected.completed, 0) AS completed,
      (SELECT COUNT(*) FROM habit_logs total
        WHERE total.habit_id = h.id AND total.completed = 1) AS total_completed
    FROM habits h
    LEFT JOIN habit_logs selected
      ON selected.habit_id = h.id AND selected.day = ?
    ORDER BY h.id
  `).all(day) as { id: number; title: string; completed: number; total_completed: number }[];
  const historyQuery = db.query(
    "SELECT day, completed FROM habit_logs WHERE habit_id = ? ORDER BY day DESC",
  );
  return habits.map((habit) => ({
    id: habit.id,
    title: habit.title,
    completed: Boolean(habit.completed),
    totalCompleted: habit.total_completed,
    history: historyQuery.all(habit.id) as { day: string; completed: number }[],
  })).map((habit) => ({
    ...habit,
    history: habit.history.map((item) => ({ day: item.day, completed: Boolean(item.completed) })),
  }));
}

function readEntertainment(day: string): EntertainmentState {
  const profile = readProfile();
  const seed = `${profile.birthDate || "guest"}:${day}`;
  const hash = hashString(seed);
  const state = db.query("SELECT tarot, dice FROM entertainment_state WHERE id = 1").get() as {
    tarot: string | null;
    dice: string | null;
  };
  return {
    affirmation: AFFIRMATIONS[hash % AFFIRMATIONS.length],
    horoscope: profile.zodiac
      ? `${profile.zodiac}: ${HOROSCOPE_LINES[hash % HOROSCOPE_LINES.length]}`
      : "Add your birth date to personalize this entertainment horoscope.",
    zodiac: profile.zodiac,
    lastTarot: state.tarot ? JSON.parse(state.tarot) as TarotResult : null,
    lastDice: state.dice ? JSON.parse(state.dice) as DiceResult : null,
  };
}

function validateWeights(value: unknown): AdaptationWeights {
  if (!value || typeof value !== "object") throw new ApiError(400, "Weights must be an object");
  const candidate = value as Record<string, unknown>;
  const interestWeight = candidate.interestWeight;
  const feedbackWeight = candidate.feedbackWeight;
  if (
    typeof interestWeight !== "number" || !Number.isInteger(interestWeight) || interestWeight < 0 || interestWeight > 10 ||
    typeof feedbackWeight !== "number" || !Number.isInteger(feedbackWeight) || feedbackWeight < 0 || feedbackWeight > 10
  ) {
    throw new ApiError(400, "Weights must be whole numbers from 0 to 10");
  }
  return { interestWeight, feedbackWeight };
}

async function handleApi(req: Request, url: URL): Promise<Response> {
  const { pathname } = url;
  if (req.method === "GET" && pathname === "/api/health") {
    return json({ ok: true, database: "sqlite", news: process.env.NEWS_MODE || "live" });
  }
  if (req.method === "GET" && pathname === "/api/profile") return json(readProfile());
  if (req.method === "PUT" && pathname === "/api/profile") {
    const input = await body(req);
    const name = typeof input.name === "string" ? input.name.trim() : "";
    if (name.length > 80) throw new ApiError(400, "Name must be no longer than 80 characters");
    const birthDate = input.birthDate === null || input.birthDate === "" ? null : input.birthDate;
    if (birthDate !== null && (!isValidISODate(birthDate) || birthDate > todayISO())) {
      throw new ApiError(400, "Birth date must be a valid date in the past or today");
    }
    const interests = parseInterests(input.interests);
    db.query(`
      UPDATE profile SET name = ?, birth_date = ?, interests = ?, updated_at = ? WHERE id = 1
    `).run(name, birthDate, JSON.stringify(interests), new Date().toISOString());
    return json(readProfile());
  }
  if (req.method === "GET" && pathname === "/api/habits") {
    return json(listHabits(validDay(url.searchParams.get("day"))));
  }
  if (req.method === "POST" && pathname === "/api/habits") {
    const input = await body(req);
    const title = typeof input.title === "string" ? input.title.trim() : "";
    if (!title || title.length > 100) throw new ApiError(400, "Habit title is required (maximum 100 characters)");
    const result = db.query("INSERT INTO habits (title, created_at) VALUES (?, ?)").run(
      title,
      new Date().toISOString(),
    );
    return json({ id: Number(result.lastInsertRowid), title }, 201);
  }
  const habitMatch = pathname.match(/^\/api\/habits\/(\d+)$/);
  if (habitMatch && req.method === "PUT") {
    const id = Number(habitMatch[1]);
    const input = await body(req);
    const day = validDay(typeof input.day === "string" ? input.day : null);
    if (typeof input.completed !== "boolean") throw new ApiError(400, "Completed must be a boolean");
    const exists = db.query("SELECT id FROM habits WHERE id = ?").get(id);
    if (!exists) throw new ApiError(404, "Habit not found");
    db.query(`
      INSERT INTO habit_logs (habit_id, day, completed) VALUES (?, ?, ?)
      ON CONFLICT(habit_id, day) DO UPDATE SET completed = excluded.completed
    `).run(id, day, input.completed ? 1 : 0);
    return json({ ok: true });
  }
  if (habitMatch && req.method === "DELETE") {
    const result = db.query("DELETE FROM habits WHERE id = ?").run(Number(habitMatch[1]));
    if (result.changes === 0) throw new ApiError(404, "Habit not found");
    return json({ ok: true });
  }
  if (req.method === "GET" && pathname === "/api/news") {
    if (process.env.NEWS_OFFLINE === "1") throw new ApiError(503, "News source is unavailable (demo outage mode)");
    return json(await getNews());
  }
  const newsMatch = pathname.match(/^\/api\/news\/([a-z0-9-]+)\/feedback$/);
  if (newsMatch && req.method === "PUT") {
    const id = newsMatch[1];
    if (!MOCK_NEWS.some((item) => item.id === id) && !id.startsWith("hn-")) {
  throw new ApiError(404, "News item not found");
}
    const input = await body(req);
    const sentiment = input.sentiment;
    if (sentiment !== null && sentiment !== "interested" && sentiment !== "not_interested") {
      throw new ApiError(400, "Sentiment must be interested, not_interested, or null");
    }
    if (sentiment === null) {
      db.query("DELETE FROM news_feedback WHERE news_id = ?").run(id);
    } else {
      db.query(`
        INSERT INTO news_feedback (news_id, sentiment, updated_at) VALUES (?, ?, ?)
        ON CONFLICT(news_id) DO UPDATE SET sentiment = excluded.sentiment, updated_at = excluded.updated_at
      `).run(id, sentiment, new Date().toISOString());
    }
    return json(await getNews());
  }
  if (req.method === "PUT" && pathname === "/api/adaptation") {
    const input = await body(req);
    const weights = validateWeights(input.weights);
    db.query("UPDATE adaptation_state SET weights = ?, updated_at = ? WHERE id = 1").run(
      JSON.stringify(weights),
      new Date().toISOString(),
    );
    return json(await getNews());
  }
  if (req.method === "POST" && pathname === "/api/adaptation/reset") {
    db.query("DELETE FROM news_feedback").run();
    db.query("UPDATE adaptation_state SET weights = ?, updated_at = ? WHERE id = 1").run(
      JSON.stringify(DEFAULT_WEIGHTS),
      new Date().toISOString(),
    );
    return json(await getNews());
  }
  if (req.method === "GET" && pathname === "/api/entertainment") {
    return json(readEntertainment(validDay(url.searchParams.get("day"))));
  }
  if (req.method === "POST" && pathname === "/api/tarot") {
    const input = await body(req);
    const choice = input.choice;
    if (typeof choice !== "number" || !Number.isInteger(choice) || choice < 1 || choice > 3) {
      throw new ApiError(400, "Choose tarot card 1, 2, or 3");
    }
    const card = TAROT_DECK[Math.floor(Math.random() * TAROT_DECK.length)];
    const result: TarotResult = { ...card, choice, drawnAt: new Date().toISOString() };
    db.query("UPDATE entertainment_state SET tarot = ?, updated_at = ? WHERE id = 1").run(
      JSON.stringify(result),
      new Date().toISOString(),
    );
    return json(result);
  }
  if (req.method === "POST" && pathname === "/api/dice") {
    const result: DiceResult = { value: 1 + Math.floor(Math.random() * 6), rolledAt: new Date().toISOString() };
    db.query("UPDATE entertainment_state SET dice = ?, updated_at = ? WHERE id = 1").run(
      JSON.stringify(result),
      new Date().toISOString(),
    );
    return json(result);
  }
  return json({ error: "Not found" }, 404);
}

const distDir = path.join(ROOT, "dist");
async function serveStatic(pathname: string): Promise<Response> {
  const requested = pathname === "/" ? "/index.html" : pathname;
  const candidate = path.resolve(distDir, `.${requested}`);
  if (!candidate.startsWith(`${distDir}${path.sep}`)) return new Response("Forbidden", { status: 403 });
  const file = existsSync(candidate) && !candidate.endsWith(path.sep) ? candidate : path.join(distDir, "index.html");
  if (!existsSync(file)) return new Response("Build the frontend first with `bun run build`.", { status: 503 });
  return new Response(Bun.file(file));
}

const port = Number(process.env.PORT || 3100);
Bun.serve({
  port,
  hostname: "0.0.0.0",
  async fetch(req) {
    const url = new URL(req.url);
    try {
      if (url.pathname.startsWith("/api/")) return await handleApi(req, url);
      if (req.method !== "GET" && req.method !== "HEAD") return json({ error: "Method not allowed" }, 405);
      return await serveStatic(url.pathname);
    } catch (error) {
      if (error instanceof ApiError) return json({ error: error.message }, error.status);
      console.error(error);
      return json({ error: "Internal server error" }, 500);
    }
  },
});
console.log(`Personal dashboard: http://localhost:${port} (SQLite: ${path.join(path.basename(DATA_DIR), "dashboard.db")})`);

