import type {
  AdaptationWeights,
  NewsItem,
  Sentiment,
} from "./shared/types.ts";

export const DEFAULT_WEIGHTS: AdaptationWeights = {
  interestWeight: 3,
  feedbackWeight: 5,
};

export interface NewsItemInput {
  id: string;
  title: string;
  source: string;
  url: string;
  summary: string;
  topics: string[];
  publishedAt: string;
  discussionUrl?: string;
}

export type MockNewsItem = NewsItemInput;

// Reserved example.com URLs make it impossible to mistake this demo feed for live news.
export const MOCK_NEWS: MockNewsItem[] = [
  {
    id: "demo-tech-1",
    title: "A small guide to calmer personal software",
    source: "Demo Wire",
    url: "https://example.com/news/calmer-personal-software",
    summary: "A fictional demo story about simple tools and fewer notifications.",
    topics: ["technology", "productivity"],
    publishedAt: "2026-12-30T09:00:00.000Z",
  },
  {
    id: "demo-science-1",
    title: "Why sleep routines are worth a closer look",
    source: "Demo Science Desk",
    url: "https://example.com/news/sleep-routines",
    summary: "A mocked science item used to demonstrate interest-based ranking.",
    topics: ["science", "health"],
    publishedAt: "2026-12-30T08:30:00.000Z",
  },
  {
    id: "demo-music-1",
    title: "Five ways to make a practice session more fun",
    source: "Demo Culture",
    url: "https://example.com/news/practice-session",
    summary: "A fictional culture item for the music and creativity interests.",
    topics: ["music", "culture"],
    publishedAt: "2026-12-30T08:00:00.000Z",
  },
  {
    id: "demo-tech-2",
    title: "Local-first apps are having a moment",
    source: "Demo Wire",
    url: "https://example.com/news/local-first-apps",
    summary: "A mocked technology story; no live request is made by this PoC.",
    topics: ["technology"],
    publishedAt: "2026-12-29T18:00:00.000Z",
  },
  {
    id: "demo-science-2",
    title: "A beginner’s guide to reading research",
    source: "Demo Science Desk",
    url: "https://example.com/news/reading-research",
    summary: "A fictional science item with a clear topic signal.",
    topics: ["science", "education"],
    publishedAt: "2026-12-29T16:00:00.000Z",
  },
  {
    id: "demo-sport-1",
    title: "A realistic warm-up for a busy week",
    source: "Demo Sport",
    url: "https://example.com/news/weekly-warm-up",
    summary: "A mocked sport and wellbeing story.",
    topics: ["sport", "health"],
    publishedAt: "2026-12-29T12:00:00.000Z",
  },
  {
    id: "demo-culture-1",
    title: "The joy of making something by hand",
    source: "Demo Culture",
    url: "https://example.com/news/making-by-hand",
    summary: "A fictional culture item for creative interests.",
    topics: ["culture", "creativity"],
    publishedAt: "2026-12-28T12:00:00.000Z",
  },
  {
    id: "demo-productivity-1",
    title: "A tiny system for finishing one thing",
    source: "Demo Productivity",
    url: "https://example.com/news/finish-one-thing",
    summary: "A mocked productivity item, useful for testing habit-related interests.",
    topics: ["productivity"],
    publishedAt: "2026-12-28T08:00:00.000Z",
  },
];

export function rankItems(
  items: NewsItemInput[],
  interests: string[],
  feedback: Record<string, Sentiment>,
  weights: AdaptationWeights,
): NewsItem[] {
  const normalizedInterests = new Set(interests.map((interest) => interest.toLowerCase()));
  return items.map((item) => {
    let score = 0;
    const reasons: string[] = [];
    const matchedTopics = item.topics.filter((topic) => normalizedInterests.has(topic));
    if (matchedTopics.length > 0) {
      score += matchedTopics.length * weights.interestWeight;
      reasons.push(
        `Interest match: ${matchedTopics.join(", ")} (+${matchedTopics.length * weights.interestWeight})`,
      );
    }
    const sentiment = feedback[item.id] ?? null;
    if (sentiment === "interested") {
      score += weights.feedbackWeight;
      reasons.push(`You marked interested (+${weights.feedbackWeight})`);
    } else if (sentiment === "not_interested") {
      score -= weights.feedbackWeight;
      reasons.push(`You marked not interested (−${weights.feedbackWeight})`);
    }
    if (reasons.length === 0) reasons.push("No profile or feedback signal; recency breaks ties");
    return {
      ...item,
      feedback: sentiment,
      score,
      reasons,
    };
  }).sort((a, b) => {
    if (a.score !== b.score) return b.score - a.score;
    if (a.publishedAt !== b.publishedAt) return b.publishedAt.localeCompare(a.publishedAt);
    return a.id.localeCompare(b.id);
  });
}

export function rankNews(
  interests: string[],
  feedback: Record<string, Sentiment>,
  weights: AdaptationWeights,
): NewsItem[] {
  return rankItems(MOCK_NEWS, interests, feedback, weights);
}

export const TAROT_DECK = [
  { id: "fool", name: "The Fool", meaning: "A good day to begin something small." },
  { id: "magician", name: "The Magician", meaning: "Turn attention into one clear action." },
  { id: "star", name: "The Star", meaning: "Make room for hope and curiosity." },
  { id: "moon", name: "The Moon", meaning: "Notice what is not said directly." },
  { id: "sun", name: "The Sun", meaning: "Share something positive today." },
  { id: "world", name: "The World", meaning: "Finish a small cycle with care." },
] as const;

export const AFFIRMATIONS = [
  "One small step is enough for today.",
  "I can choose what deserves my attention.",
  "Progress does not have to be loud.",
  "I am allowed to take a break.",
  "Curiosity is a useful compass.",
] as const;

export const HOROSCOPE_LINES = [
  "A unexpected message can open a useful conversation.",
  "Keep the next task small and visible.",
  "A change of scenery may help your focus.",
  "Say the thing you have been saving for later.",
  "Let rest be part of the plan, not a reward.",
] as const;

export function hashString(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0;
  }
  return Math.abs(hash);
}
