import { useEffect, useState } from 'react';
import { Award, CheckCircle2, Flame, Coins } from 'lucide-react';
import { apiFetch, getInitials } from '../lib/api';
import { LeaderboardPodium3D } from './LeaderboardPodium3D';

interface RankingRow {
  rank: number;
  id: number;
  name: string;
  roll_number: string;
  branch: string;
  avatar_url?: string | null;
  xp: number;
  coins: number;
  streak: number;
  level: number;
  category_score: number;
  badge_count: number;
  is_demo: number;
}

const DAILY_QUIZ = [
  {
    q: 'What is the worst-case time complexity of binary search on a sorted array of size n?',
    options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
    answer: 1,
  },
  {
    q: 'Which SQL clause filters aggregated groups after GROUP BY?',
    options: ['WHERE', 'ORDER BY', 'HAVING', 'LIMIT'],
    answer: 2,
  },
  {
    q: 'In regularization, which penalty encourages sparse feature weights (exact zeros)?',
    options: ['L1 (Lasso)', 'L2 (Ridge)', 'Dropout only', 'BatchNorm'],
    answer: 0,
  },
];

export function LeaderboardModule() {
  const [category, setCategory] = useState<'overall' | 'daily' | 'weekly' | 'monthly' | 'coding'>('overall');
  const [rankings, setRankings] = useState<RankingRow[]>([]);
  const [badges, setBadges] = useState<Array<{ id: number; title: string; description: string; tier: string }>>([]);
  const [rules, setRules] = useState<string[]>([]);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [quizSubject, setQuizSubject] = useState('DSA & ML');
  const [quizResult, setQuizResult] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function loadBoard(cat: string) {
    const res = await apiFetch<{
      rankings: RankingRow[];
      myBadges: typeof badges;
      scoringRules: string[];
    }>(`/api/leaderboard?category=${cat}`);
    setRankings(res.rankings);
    setBadges(res.myBadges);
    setRules(res.scoringRules);
  }

  useEffect(() => {
    loadBoard(category);
  }, [category]);

  async function handleQuizSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setQuizResult('');
    let correct = 0;
    DAILY_QUIZ.forEach((item, idx) => {
      if (answers[idx] === item.answer) correct += 1;
    });
    const pct = Math.round((correct / DAILY_QUIZ.length) * 100);
    try {
      const res = await apiFetch<{ xpEarned: number; coinsEarned: number; newXp: number }>(
        '/api/quizzes/submit',
        {
          method: 'POST',
          body: JSON.stringify({
            subject: quizSubject,
            category: 'daily',
            score: pct,
            maxScore: 100,
          }),
        }
      );
      setQuizResult(`Scored ${pct}% (${correct}/${DAILY_QUIZ.length}). Earned +${res.xpEarned} XP and +${res.coinsEarned} coins! Leaderboard updated.`);
      await loadBoard(category);
    } catch (err) {
      setQuizResult((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            3D Gamification & Leaderboard
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Rankings derived strictly from recorded attendance, completed academy lessons, and verified quiz scores.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-900 border border-slate-800">
          {(['overall', 'daily', 'weekly', 'monthly', 'coding'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg capitalize transition-colors whitespace-nowrap ${
                category === cat ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Three.js 3D Gold / Silver / Bronze Podium */}
      <LeaderboardPodium3D topThree={rankings.slice(0, 3)} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Standings Table */}
        <div className="lg:col-span-7 campus-surface rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-white capitalize">
              {category} Student Rankings
            </h2>
            <span className="text-xs text-slate-400">DEMO standings clearly tagged</span>
          </div>
          <div className="divide-y divide-slate-800/80">
            {rankings.map((r) => (
              <div key={r.id} className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-800/25">
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="font-mono text-sm font-bold text-slate-400 w-6 tabular-nums">
                    #{r.rank}
                  </span>
                  {r.avatar_url ? (
                    <img
                      src={r.avatar_url}
                      alt={r.name}
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-lg object-cover shrink-0 bg-slate-800"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-lg bg-violet-950/90 border border-violet-500/30 flex items-center justify-center text-xs font-semibold text-violet-200 shrink-0">
                      {getInitials(r.name)}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-white truncate">
                      {r.name} {r.is_demo ? <span className="text-xs text-slate-500 font-normal">· DEMO</span> : null}
                    </div>
                    <div className="text-xs text-slate-400 truncate">
                      {r.branch} · {r.roll_number || 'Student'}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-sm font-mono font-semibold text-violet-300 tabular-nums">
                    {category === 'overall' ? `${r.xp} XP` : `${r.category_score} pts`}
                  </div>
                  <div className="text-xs text-slate-400 tabular-nums flex items-center justify-end gap-2 mt-0.5">
                    <span className="flex items-center gap-0.5"><Flame className="w-3 h-3 text-amber-400" /> {r.streak}d</span>
                    <span className="flex items-center gap-0.5"><Coins className="w-3 h-3 text-yellow-400" /> {r.coins}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Daily AI Quiz + Badges + Scoring Rules */}
        <div className="lg:col-span-5 space-y-6">
          <form onSubmit={handleQuizSubmit} className="campus-surface rounded-2xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-white">
                Take Daily Assessment Quiz
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Submitting records your actual score in SQLite and updates the leaderboard immediately.
              </p>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Topic Label</label>
              <input
                value={quizSubject}
                onChange={(e) => setQuizSubject(e.target.value)}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
              />
            </div>
            {DAILY_QUIZ.map((item, idx) => (
              <div key={idx} className="space-y-2 border-t border-slate-800/80 pt-3">
                <div className="text-xs font-medium text-slate-200">
                  {idx + 1}. {item.q}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {item.options.map((opt, oi) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setAnswers((prev) => ({ ...prev, [idx]: oi }))}
                      className={`text-left px-2.5 py-1.5 rounded-lg text-xs border transition-colors ${
                        answers[idx] === oi
                          ? 'bg-violet-600/30 border-violet-500 text-white'
                          : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <button
              type="submit"
              disabled={submitting || Object.keys(answers).length < DAILY_QUIZ.length}
              className="w-full py-2.5 px-4 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : 'Submit Quiz & Update Rank'}
            </button>
            {quizResult && (
              <div className="text-xs text-emerald-300 flex items-start gap-2 bg-emerald-950/40 p-3 rounded-lg border border-emerald-500/30">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{quizResult}</span>
              </div>
            )}
          </form>

          <div className="campus-surface rounded-2xl p-6 space-y-3">
            <h3 className="font-display text-base font-semibold text-white">Your Achievement Badges</h3>
            {badges.length > 0 ? (
              <div className="space-y-2.5">
                {badges.map((b) => (
                  <div key={b.id} className="flex items-start gap-3 py-2 border-b border-slate-800/70">
                    <Award className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-sm font-medium text-white">{b.title}</div>
                      <div className="text-xs text-slate-400">{b.description}</div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400">Score 90%+ on a quiz to earn your first gold badge.</p>
            )}
            <div className="pt-2 border-t border-slate-800 space-y-1">
              <div className="text-xs font-medium text-slate-300">Transparent Scoring Rules</div>
              {rules.map((r, i) => (
                <div key={i} className="text-xs text-slate-400">• {r}</div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
