import { useEffect, useMemo, useState, type FormEvent } from "react";
import { api } from "./api.ts";
import { Drawer, ErrorState, Loading, Toast } from "./ui.tsx";
import { addDaysISO, formatDay, isValidISODate } from "../shared/dates.ts";
import type {
  AdaptationWeights,
  EntertainmentState,
  Habit,
  NewsItem,
  NewsResponse,
  Profile,
  Sentiment,
} from "../shared/types.ts";

type NewsTab = "personal" | "latest";
type FunTab = "daily" | "tarot" | "dice";
type DrawerKind = "profile" | "adaptation" | "news" | null;

function localToday(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const date = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${date}`;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong";
}

function FeedbackButtons({
  item,
  onFeedback,
}: {
  item: NewsItem;
  onFeedback: (id: string, current: Sentiment | null, next: Sentiment) => void;
}) {
  return <div className="feedback-row"><span>Teach the feed:</span><button className={item.feedback === "interested" ? "feedback-button selected positive" : "feedback-button"} onClick={() => onFeedback(item.id, item.feedback, "interested")}>Interested</button><button className={item.feedback === "not_interested" ? "feedback-button selected negative" : "feedback-button"} onClick={() => onFeedback(item.id, item.feedback, "not_interested")}>Not interested</button></div>;
}

export default function App() {
  const [day, setDay] = useState(localToday);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileDraft, setProfileDraft] = useState({ name: "", birthDate: "", interests: "" });
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState("");
  const [habits, setHabits] = useState<Habit[]>([]);
  const [habitsLoading, setHabitsLoading] = useState(true);
  const [habitsError, setHabitsError] = useState("");
  const [habitTitle, setHabitTitle] = useState("");
  const [expandedHabit, setExpandedHabit] = useState<number | null>(null);
  const [news, setNews] = useState<NewsResponse | null>(null);
  const [newsLoading, setNewsLoading] = useState(true);
  const [newsError, setNewsError] = useState("");
  const [newsTab, setNewsTab] = useState<NewsTab>("personal");
  const [weightsDraft, setWeightsDraft] = useState<AdaptationWeights>({ interestWeight: 3, feedbackWeight: 5 });
  const [entertainment, setEntertainment] = useState<EntertainmentState | null>(null);
  const [entertainmentLoading, setEntertainmentLoading] = useState(true);
  const [entertainmentError, setEntertainmentError] = useState("");
  const [funTab, setFunTab] = useState<FunTab>("daily");
  const [drawer, setDrawer] = useState<DrawerKind>(null);
  const [selectedNewsId, setSelectedNewsId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const loadProfile = async () => {
    setProfileLoading(true);
    setProfileError("");
    try {
      const value = await api.profile();
      setProfile(value);
      setProfileDraft({ name: value.name, birthDate: value.birthDate || "", interests: value.interests.join(", ") });
    } catch (error) {
      setProfileError(errorMessage(error));
    } finally {
      setProfileLoading(false);
    }
  };

  const loadHabits = async (selectedDay = day) => {
    setHabitsLoading(true);
    setHabitsError("");
    try {
      setHabits(await api.habits(selectedDay));
    } catch (error) {
      setHabitsError(errorMessage(error));
    } finally {
      setHabitsLoading(false);
    }
  };

  const loadNews = async () => {
    setNewsLoading(true);
    setNewsError("");
    try {
      const value = await api.news();
      setNews(value);
      setWeightsDraft(value.weights);
    } catch (error) {
      setNewsError(errorMessage(error));
    } finally {
      setNewsLoading(false);
    }
  };

  const loadEntertainment = async (selectedDay = day) => {
    setEntertainmentLoading(true);
    setEntertainmentError("");
    try {
      setEntertainment(await api.entertainment(selectedDay));
    } catch (error) {
      setEntertainmentError(errorMessage(error));
    } finally {
      setEntertainmentLoading(false);
    }
  };

  useEffect(() => { void loadProfile(); void loadNews(); }, []);
  useEffect(() => { void loadHabits(day); void loadEntertainment(day); }, [day]);
  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(""), 4500);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, index) => addDaysISO(day, index - 3)), [day]);
  const visibleNews = useMemo(() => {
    if (!news) return [];
    if (newsTab === "personal") return news.items;
    return [...news.items].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  }, [news, newsTab]);
  const selectedNews = drawer === "news" && selectedNewsId
    ? news?.items.find((item) => item.id === selectedNewsId) || null
    : null;

  const changeDay = (value: string) => {
    if (isValidISODate(value)) setDay(value);
  };

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setActionError("");
    setNotice("");
    try {
      const value = await api.updateProfile(profileDraft);
      setProfile(value);
      setProfileDraft({ name: value.name, birthDate: value.birthDate || "", interests: value.interests.join(", ") });
      setDrawer(null);
      setNotice("Profile saved; news ranking recalculated.");
      await Promise.all([loadNews(), loadEntertainment(day)]);
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const createHabit = async (event: FormEvent) => {
    event.preventDefault();
    if (!habitTitle.trim()) return;
    setBusy(true);
    setActionError("");
    try {
      await api.createHabit(habitTitle);
      setHabitTitle("");
      await loadHabits(day);
      setNotice("Habit added. It is saved in SQLite.");
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const toggleHabit = async (habit: Habit, completed: boolean) => {
    setActionError("");
    try {
      await api.setHabit(habit.id, day, completed);
      await loadHabits(day);
      setNotice(completed ? "Habit checked for this day." : "Habit unchecked for this day.");
    } catch (error) {
      setActionError(errorMessage(error));
    }
  };

  const removeHabit = async (id: number) => {
    setActionError("");
    try {
      await api.deleteHabit(id);
      if (expandedHabit === id) setExpandedHabit(null);
      await loadHabits(day);
      setNotice("Habit deleted.");
    } catch (error) {
      setActionError(errorMessage(error));
    }
  };

  const giveFeedback = async (id: string, current: Sentiment | null, next: Sentiment) => {
    setActionError("");
    try {
      const value = await api.feedback(id, current === next ? null : next);
      setNews(value);
      setWeightsDraft(value.weights);
      setNotice(current === next ? "Feedback cleared; ranking recalculated." : "Feedback saved; ranking and reasons updated.");
    } catch (error) {
      setActionError(errorMessage(error));
    }
  };

  const saveWeights = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setActionError("");
    try {
      const value = await api.updateAdaptation(weightsDraft);
      setNews(value);
      setWeightsDraft(value.weights);
      setDrawer(null);
      setNotice("Adaptation weights saved; feed recalculated.");
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const resetAdaptation = async () => {
    setBusy(true);
    setActionError("");
    try {
      const value = await api.resetAdaptation();
      setNews(value);
      setWeightsDraft(value.weights);
      setDrawer(null);
      setNotice("Adaptation reset: feedback cleared and default weights restored.");
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const openNews = (item: NewsItem) => {
    setSelectedNewsId(item.id);
    setDrawer("news");
  };

  const drawTarot = async (choice: number) => {
    setActionError("");
    try {
      const result = await api.drawTarot(choice);
      setEntertainment((current) => current ? { ...current, lastTarot: result } : current);
      setFunTab("tarot");
      setNotice(`Tarot draw: ${result.name}. Each click is a new draw.`);
    } catch (error) {
      setActionError(errorMessage(error));
    }
  };

  const rollDice = async () => {
    setActionError("");
    try {
      const result = await api.rollDice();
      setEntertainment((current) => current ? { ...current, lastDice: result } : current);
      setFunTab("dice");
      setNotice(`Dice roll: ${result.value}. Each click is a new roll.`);
    } catch (error) {
      setActionError(errorMessage(error));
    }
  };

  return <div className="app-shell">
    <header className="topbar">
      <div>
        <div className="eyebrow">PERSONAL CABINET · INTERACTIVE POC</div>
        <h1>My day<span>.</span></h1>
        <p className="subtitle">A calm place for habits, perspectives, and a feed that learns from you.</p>
      </div>
      <div className="date-control" aria-label="Selected day">
        <button className="icon-button" onClick={() => setDay(addDaysISO(day, -1))} aria-label="Previous day">←</button>
        <input type="date" value={day} onChange={(event) => changeDay(event.target.value)} aria-label="Selected date" />
        <button className="icon-button" onClick={() => setDay(addDaysISO(day, 1))} aria-label="Next day">→</button>
      </div>
    </header>

    {actionError && <div className="banner error-banner" role="alert">{actionError}<button onClick={() => setActionError("")} aria-label="Dismiss error">×</button></div>}

    <main className="dashboard-grid">
      <section className="tile profile-tile">
        <div className="tile-heading"><div><div className="eyebrow">01 · PROFILE</div><h2>Your starting point</h2></div>{profile?.zodiac && <span className="badge">{profile.zodiac}</span>}</div>
        {profileLoading ? <Loading label="Loading profile…" /> : profileError ? <ErrorState message={profileError} retry={() => void loadProfile()} /> : <>
          <div className="profile-summary"><div className="avatar">{profile?.name?.trim() ? profile.name.trim()[0].toUpperCase() : "?"}</div><div><strong>{profile?.name || "Guest explorer"}</strong><p>{profile?.age !== null && profile?.age !== undefined ? `${profile.age} years old` : "Add a birth date for age and zodiac"}</p></div></div>
          <div className="interest-chips">{profile?.interests.length ? profile.interests.map((interest) => <span key={interest}>{interest}</span>) : <span className="empty-chip">No interests yet</span>}</div>
          <button className="secondary-button full-width" onClick={() => setDrawer("profile")}>{profile?.birthDate ? "Edit profile" : "Set up your profile"}</button>
          <p className="fine-print">Your birth date stays local and is never sent to the news provider.</p>
        </>}
      </section>

      <section className="tile habits-tile">
        <div className="tile-heading"><div><div className="eyebrow">02 · CALENDAR + HABITS</div><h2>{formatDay(day)}</h2></div><span className="badge soft">{habits.filter((habit) => habit.completed).length}/{habits.length} done</span></div>
        <div className="week-strip" aria-label="Choose a day">{weekDays.map((weekDay) => <button key={weekDay} className={weekDay === day ? "day-chip active" : "day-chip"} onClick={() => setDay(weekDay)}><span>{new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" }).format(new Date(`${weekDay}T00:00:00Z`))}</span><strong>{Number(weekDay.slice(-2))}</strong></button>)}</div>
        <form className="habit-form" onSubmit={createHabit}><input value={habitTitle} onChange={(event) => setHabitTitle(event.target.value)} placeholder="Add a habit, e.g. Read for 20 minutes" maxLength={100} aria-label="New habit title" /><button className="primary-button" disabled={busy || !habitTitle.trim()} type="submit">Add habit</button></form>
        {habitsLoading ? <Loading label="Loading habits…" /> : habitsError ? <ErrorState message={habitsError} retry={() => void loadHabits(day)} /> : habits.length === 0 ? <div className="empty-state"><strong>No habits yet</strong><p>Add one above. Checkmarks belong to the selected day.</p></div> : <div className="habit-list">{habits.map((habit) => {
          const history = new Map(habit.history.map((item) => [item.day, item.completed]));
          const historyDays = Array.from({ length: 7 }, (_, index) => addDaysISO(day, index - 6));
          const expanded = expandedHabit === habit.id;
          return <div className="habit-item" key={habit.id}>
            <div className="habit-row"><label className="habit-check"><input type="checkbox" checked={habit.completed} onChange={(event) => void toggleHabit(habit, event.target.checked)} /><span>{habit.title}</span></label><div className="history-dots" aria-label={`${habit.totalCompleted} total completions`}>{historyDays.map((historyDay) => <span key={historyDay} title={`${formatDay(historyDay)}: ${history.get(historyDay) ? "done" : "not done"}`} className={history.get(historyDay) ? "history-dot done" : "history-dot"} />)}<small>{habit.totalCompleted} total</small></div><div className="habit-actions"><button className="text-button" onClick={() => setExpandedHabit(expanded ? null : habit.id)} aria-expanded={expanded}>{expanded ? "Hide" : "History"}</button><button className="text-button danger" onClick={() => void removeHabit(habit.id)} aria-label={`Delete ${habit.title}`}>Delete</button></div></div>
            {expanded && <div className="history-detail"><div className="history-detail-title">Last seven days · {formatDay(day)}</div><div className="history-detail-grid">{historyDays.map((historyDay) => <div key={historyDay} className={history.get(historyDay) ? "history-day done" : "history-day"}><span>{formatDay(historyDay)}</span><strong>{history.get(historyDay) ? "Completed" : "Not completed"}</strong></div>)}</div></div>}
          </div>;
        })}</div>}
        <p className="fine-print">Open History for a day-by-day accordion. Changing days changes the checkmarks.</p>
      </section>

      <section className="tile news-tile">
        <div className="tile-heading"><div><div className="eyebrow">03 · YOUR FEED</div><h2>News, with a reason</h2></div><span className={news?.source === "live" ? "badge live-badge" : "badge warning"}>{news?.source === "live" ? "LIVE · HACKER NEWS" : "MOCKED · NOT LIVE"}</span></div>
        <div className="feed-note">{news?.source === "live" ? "Real Hacker News stories fetched without an API key. Your profile and feedback determine the order." : "Demo stories use reserved example.com links. The feed does not present them as real news."}{news?.warning && <div className="inline-warning">{news.warning}</div>}</div>
        <div className="feed-toolbar"><div className="tabs" role="tablist" aria-label="News view"><button role="tab" aria-selected={newsTab === "personal"} className={newsTab === "personal" ? "tab active" : "tab"} onClick={() => setNewsTab("personal")}>For you</button><button role="tab" aria-selected={newsTab === "latest"} className={newsTab === "latest" ? "tab active" : "tab"} onClick={() => setNewsTab("latest")}>Latest</button></div><button className="secondary-button compact" onClick={() => setDrawer("adaptation")}>Tune feed</button></div>
        {newsLoading ? <Loading label="Loading news…" /> : newsError ? <ErrorState message={newsError} retry={() => void loadNews()} /> : news && visibleNews.length === 0 ? <div className="empty-state"><strong>No stories</strong><p>Try another interest or check the news source.</p></div> : news && <div className="news-list">{visibleNews.map((item) => <article className="news-item" key={item.id}><div className="news-meta"><span>{item.source}</span><time>{new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(item.publishedAt))}</time><span className="score">score {item.score}</span></div><h3><button className="news-title-button" onClick={() => openNews(item)}>{item.title}<span aria-hidden="true">↗</span></button></h3><p>{item.summary}</p><div className="reason-list">{item.reasons.map((reason) => <span className="reason" key={reason}>{reason}</span>)}</div><FeedbackButtons item={item} onFeedback={(id, current, next) => void giveFeedback(id, current, next)} /></article>)}</div>}
        {news && <div className="feed-footer"><span>Weights: interests {news.weights.interestWeight} · feedback {news.weights.feedbackWeight}</span><button className="text-button" onClick={() => setDrawer("adaptation")}>Adjustment details</button></div>}
      </section>

      <section className="tile entertainment-tile">
        <div className="tile-heading"><div><div className="eyebrow">04 · FOR FUN</div><h2>A little perspective</h2></div><span className="badge soft">ENTERTAINMENT</span></div>
        {entertainmentLoading ? <Loading label="Loading entertainment…" /> : entertainmentError ? <ErrorState message={entertainmentError} retry={() => void loadEntertainment(day)} /> : entertainment && <>
          <div className="tabs fun-tabs" role="tablist" aria-label="Entertainment"><button role="tab" aria-selected={funTab === "daily"} className={funTab === "daily" ? "tab active" : "tab"} onClick={() => setFunTab("daily")}>Daily</button><button role="tab" aria-selected={funTab === "tarot"} className={funTab === "tarot" ? "tab active" : "tab"} onClick={() => setFunTab("tarot")}>Tarot</button><button role="tab" aria-selected={funTab === "dice"} className={funTab === "dice" ? "tab active" : "tab"} onClick={() => setFunTab("dice")}>Dice</button></div>
          {funTab === "daily" && <div className="tab-panel"><div className="affirmation"><span>Today’s installation</span><p>{entertainment.affirmation}</p></div><div className="horoscope"><span>{entertainment.zodiac || "Horoscope"} · {formatDay(day)}</span><p>{entertainment.horoscope}</p></div></div>}
          {funTab === "tarot" && <div className="tab-panel tarot-section"><h3>Choose a face-down Tarot card</h3><div className="tarot-choices">{[1, 2, 3].map((choice) => <button key={choice} className="tarot-card" onClick={() => void drawTarot(choice)}><span>{choice}</span><small>Draw</small></button>)}</div>{entertainment.lastTarot ? <div className="draw-result animated-result" key={entertainment.lastTarot.drawnAt}><strong>{entertainment.lastTarot.name}</strong><p>{entertainment.lastTarot.meaning}</p><small>Last draw · card {entertainment.lastTarot.choice} · saved locally</small></div> : <p className="fine-print">No card drawn yet. Choose one above.</p>}</div>}
          {funTab === "dice" && <div className="tab-panel dice-section"><div><h3>Virtual dice</h3><p className="fine-print">A fresh roll on every click; repeats are allowed.</p></div><button key={entertainment.lastDice?.rolledAt || "empty"} className="dice-button animated-dice" onClick={() => void rollDice()} aria-label="Roll dice">{entertainment.lastDice ? entertainment.lastDice.value : "⚄"}</button>{entertainment.lastDice && <small>Last roll saved locally</small>}</div>}
          <p className="fine-print">Tarot, dice, horoscope, and affirmations are entertainment only. Last Tarot/dice results persist; nothing is drawn automatically on reload.</p>
        </>}
      </section>
    </main>
    <footer>React + TypeScript + Bun + SQLite · Live Hacker News with labeled demo fallback · No account required.</footer>

    {drawer === "profile" && <Drawer title="Edit your profile" eyebrow="LOCAL PROFILE" onClose={() => setDrawer(null)}><form onSubmit={saveProfile} className="stack-form drawer-form"><label>Name<input value={profileDraft.name} onChange={(event) => setProfileDraft({ ...profileDraft, name: event.target.value })} placeholder="What should we call you?" maxLength={80} /></label><label>Date of birth<input type="date" value={profileDraft.birthDate} max={localToday()} onChange={(event) => setProfileDraft({ ...profileDraft, birthDate: event.target.value })} /></label><label>Interests <span className="label-hint">comma separated</span><input value={profileDraft.interests} onChange={(event) => setProfileDraft({ ...profileDraft, interests: event.target.value })} placeholder="technology, science, music" /></label><button className="primary-button" disabled={busy} type="submit">Save profile & recalculate</button><p className="fine-print">Changing interests immediately changes the news ranking and its explanations.</p></form></Drawer>}
    {drawer === "adaptation" && <Drawer title="Tune your feed" eyebrow="ADAPTATION" onClose={() => setDrawer(null)}><div className="adaptation-explainer"><strong>How the order is calculated</strong><p>Each matching interest adds the interest weight. Interested adds the feedback weight; not interested subtracts it. Ties use publication time.</p><div className="formula">score = interest matches × {weightsDraft.interestWeight} ± feedback × {weightsDraft.feedbackWeight}</div></div><form onSubmit={saveWeights} className="drawer-adaptation-form"><label>Interest match <input type="number" min="0" max="10" step="1" value={weightsDraft.interestWeight} onChange={(event) => setWeightsDraft({ ...weightsDraft, interestWeight: Number(event.target.value) })} /></label><label>Feedback <input type="number" min="0" max="10" step="1" value={weightsDraft.feedbackWeight} onChange={(event) => setWeightsDraft({ ...weightsDraft, feedbackWeight: Number(event.target.value) })} /></label><div className="adaptation-actions"><button className="primary-button" disabled={busy} type="submit">Save weights</button><button className="secondary-button" disabled={busy} type="button" onClick={() => void resetAdaptation()}>Reset adaptation</button></div></form><p className="fine-print">Reset clears news feedback and restores defaults (3 and 5). It does not delete your profile or habits.</p></Drawer>}
    {drawer === "news" && selectedNews && <Drawer title="Story details" eyebrow={selectedNews.source} onClose={() => setDrawer(null)}><div className="drawer-story"><div className="news-meta"><span>{selectedNews.source}</span><time>{formatDay(selectedNews.publishedAt.slice(0, 10))}</time><span className="score">score {selectedNews.score}</span></div><h3>{selectedNews.title}</h3><p>{selectedNews.summary}</p><div className="reason-list">{selectedNews.reasons.map((reason) => <span className="reason" key={reason}>{reason}</span>)}</div><div className="drawer-links"><a className="primary-button" href={selectedNews.url} target="_blank" rel="noreferrer">Open original ↗</a>{selectedNews.discussionUrl && <a className="secondary-button" href={selectedNews.discussionUrl} target="_blank" rel="noreferrer">Discussion</a>}</div><FeedbackButtons item={selectedNews} onFeedback={(id, current, next) => void giveFeedback(id, current, next)} /></div></Drawer>}
    {notice && <Toast message={notice} onClose={() => setNotice("")} />}
  </div>;
}
