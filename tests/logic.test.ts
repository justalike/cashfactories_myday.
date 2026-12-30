import { describe, expect, test } from "bun:test";
import { DEFAULT_WEIGHTS, rankItems, rankNews } from "../domain.ts";
import { calculateAge, getZodiac, isValidISODate } from "../shared/dates.ts";

 describe("dates", () => {
  test("rejects impossible and malformed dates", () => {
    expect(isValidISODate("2026-02-30")).toBe(false);
    expect(isValidISODate("30/12/2026")).toBe(false);
    expect(isValidISODate("2026-12-30")).toBe(true);
  });

  test("calculates age around a birthday", () => {
    expect(calculateAge("2000-06-15", "2026-06-14")).toBe(25);
    expect(calculateAge("2000-06-15", "2026-06-15")).toBe(26);
    expect(calculateAge("2027-01-01", "2026-12-30")).toBeNull();
  });

  test("calculates zodiac sign at boundaries", () => {
    expect(getZodiac("1996-03-20")).toBe("Pisces");
    expect(getZodiac("1996-03-21")).toBe("Aries");
    expect(getZodiac("1996-12-22")).toBe("Capricorn");
    expect(getZodiac("not-a-date")).toBeNull();
  });
});

 describe("news ranking", () => {
  test("interest matches increase score and appear as reasons", () => {
    const items = rankNews(["technology"], {}, DEFAULT_WEIGHTS);
    expect(items[0].id).toBe("demo-tech-1");
    expect(items[0].score).toBe(3);
    expect(items[0].reasons.join(" ")).toContain("Interest match");
  });

  test("positive and negative feedback change the order", () => {
    const positive = rankNews(["technology"], { "demo-science-1": "interested" }, DEFAULT_WEIGHTS);
    expect(positive[0].id).toBe("demo-science-1");
    expect(positive[0].score).toBe(5);
    const negative = rankNews(["technology"], { "demo-tech-1": "not_interested" }, DEFAULT_WEIGHTS);
    expect(negative[0].id).toBe("demo-tech-2");
    expect(negative.find((item) => item.id === "demo-tech-1")?.score).toBe(-2);
  });

  test("zero weights leave recency as the tie breaker", () => {
    const items = rankNews([], {}, { interestWeight: 0, feedbackWeight: 0 });
    expect(items[0].id).toBe("demo-tech-1");
    expect(items.every((item) => item.score === 0)).toBe(true);
  });

  test("live-style items use the same ranking rules", () => {
    const liveItem = {
      id: "hn-123",
      title: "A real story",
      source: "Hacker News",
      url: "https://example.com/real-story",
      summary: "Real story metadata",
      topics: ["technology"],
      publishedAt: "2026-12-30T10:00:00.000Z",
      discussionUrl: "https://news.ycombinator.com/item?id=123",
    };
    const items = rankItems([liveItem], ["technology"], { "hn-123": "interested" }, DEFAULT_WEIGHTS);
    expect(items[0].score).toBe(8);
    expect(items[0].discussionUrl).toBe(liveItem.discussionUrl);
  });
});
