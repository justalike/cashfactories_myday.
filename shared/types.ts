export type Sentiment = "interested" | "not_interested";

export interface Profile {
  name: string;
  birthDate: string | null;
  interests: string[];
  age: number | null;
  zodiac: string | null;
}

export interface AdaptationWeights {
  interestWeight: number;
  feedbackWeight: number;
}

export interface HabitHistoryItem {
  day: string;
  completed: boolean;
}

export interface Habit {
  id: number;
  title: string;
  completed: boolean;
  totalCompleted: number;
  history: HabitHistoryItem[];
}

export interface NewsItem {
  id: string;
  title: string;
  source: string;
  url: string;
  summary: string;
  topics: string[];
  publishedAt: string;
  discussionUrl?: string;
  feedback: Sentiment | null;
  score: number;
  reasons: string[];
}

export interface NewsResponse {
  items: NewsItem[];
  weights: AdaptationWeights;
  source: "live" | "mock";
  fetchedAt?: string;
  warning?: string;
}

export interface TarotResult {
  id: string;
  name: string;
  meaning: string;
  choice: number;
  drawnAt: string;
}

export interface DiceResult {
  value: number;
  rolledAt: string;
}

export interface EntertainmentState {
  affirmation: string;
  horoscope: string;
  zodiac: string | null;
  lastTarot: TarotResult | null;
  lastDice: DiceResult | null;
}
