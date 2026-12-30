import type {
  AdaptationWeights,
  DiceResult,
  EntertainmentState,
  Habit,
  NewsResponse,
  Profile,
  Sentiment,
  TarotResult,
} from "../shared/types.ts";

async function request<T>(url: string, method = "GET", payload?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: payload === undefined ? undefined : { "Content-Type": "application/json" },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = data && typeof data === "object" && "error" in data
      ? String(data.error)
      : `Request failed (${response.status})`;
    throw new Error(message);
  }
  return data as T;
}

export const api = {
  profile: () => request<Profile>("/api/profile"),
  updateProfile: (input: { name: string; birthDate: string | null; interests: string }) =>
    request<Profile>("/api/profile", "PUT", input),
  habits: (day: string) => request<Habit[]>(`/api/habits?day=${day}`),
  createHabit: (title: string) => request<{ id: number; title: string }>("/api/habits", "POST", { title }),
  setHabit: (id: number, day: string, completed: boolean) =>
    request<{ ok: boolean }>(`/api/habits/${id}`, "PUT", { day, completed }),
  deleteHabit: (id: number) => request<{ ok: boolean }>(`/api/habits/${id}`, "DELETE"),
  news: () => request<NewsResponse>("/api/news"),
  feedback: (id: string, sentiment: Sentiment | null) =>
    request<NewsResponse>(`/api/news/${id}/feedback`, "PUT", { sentiment }),
  updateAdaptation: (weights: AdaptationWeights) =>
    request<NewsResponse>("/api/adaptation", "PUT", { weights }),
  resetAdaptation: () => request<NewsResponse>("/api/adaptation/reset", "POST", {}),
  entertainment: (day: string) => request<EntertainmentState>(`/api/entertainment?day=${day}`),
  drawTarot: (choice: number) => request<TarotResult>("/api/tarot", "POST", { choice }),
  rollDice: () => request<DiceResult>("/api/dice", "POST", {}),
};
