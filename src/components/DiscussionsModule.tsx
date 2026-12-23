import { useEffect, useState } from 'react';
import { Calendar, Sparkles, CheckCircle2, MessageSquare } from 'lucide-react';
import { apiFetch } from '../lib/api';

const CATEGORIES = [
  'Academic doubts',
  'Classroom explanations',
  'College maintenance',
  'Student problems',
  'Faculty clarification requests',
  'Technical discussions',
  'AI and technology',
  'Project collaboration',
  'Career guidance',
];

interface Discussion {
  id: number;
  title: string;
  category: string;
  schedule_day: string;
  body: string;
  author_name: string;
  status: 'resolved' | 'unresolved';
  ai_summary?: string | null;
  replies: Array<{ id: number; author_name: string; author_role: string; body: string; is_faculty: number }>;
  polls: Array<{ id: number; question: string; options_json: string; votes_json: string }>;
}

export function DiscussionsModule() {
  const [schedule, setSchedule] = useState<{ days: string[]; timeSlot: string }>({ days: ['Monday', 'Wednesday', 'Friday'], timeSlot: '17:00 - 18:15 IST' });
  const [discussions, setDiscussions] = useState<Discussion[]>([]);
  const [filterCat, setFilterCat] = useState('All');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [scheduleDay, setScheduleDay] = useState('Monday');
  const [body, setBody] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});
  const [summaryLoading, setSummaryLoading] = useState<number | null>(null);
  const [error, setError] = useState('');

  async function load() {
    const res = await apiFetch<{ schedule: typeof schedule; discussions: Discussion[] }>('/api/discussions');
    setSchedule(res.schedule);
    setDiscussions(res.discussions);
  }

  useEffect(() => {
    load();
  }, []);

  async function createTopic(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    await apiFetch('/api/discussions', {
      method: 'POST',
      body: JSON.stringify({ title, category, scheduleDay, body }),
    });
    setTitle('');
    setBody('');
    await load();
  }

  async function postReply(id: number) {
    const text = (replyDrafts[id] || '').trim();
    if (!text) return;
    await apiFetch(`/api/discussions/${id}/replies`, {
      method: 'POST',
      body: JSON.stringify({ body: text }),
    });
    setReplyDrafts((prev) => ({ ...prev, [id]: '' }));
    await load();
  }

  async function votePoll(pollId: number, idx: number) {
    await apiFetch(`/api/discussions/polls/${pollId}/vote`, {
      method: 'POST',
      body: JSON.stringify({ optionIndex: idx }),
    });
    await load();
  }

  async function toggleStatus(id: number, status: 'resolved' | 'unresolved') {
    await apiFetch(`/api/discussions/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: status === 'resolved' ? 'unresolved' : 'resolved' }),
    });
    await load();
  }

  async function summarize(id: number) {
    setSummaryLoading(id);
    setError('');
    try {
      await apiFetch(`/api/ai/discussion-summary/${id}`, { method: 'POST' });
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSummaryLoading(null);
    }
  }

  const shown = filterCat === 'All' ? discussions : discussions.filter((d) => d.category === filterCat);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Three-Day Group Discussion System
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Teacher-supervised campus forums covering academic doubts, maintenance, and career guidance.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-violet-300">
          <Calendar className="w-4 h-4" />
          <span>{schedule.days.join(' · ')} · {schedule.timeSlot}</span>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-950/40 px-4 py-3 text-xs text-red-200">{error}</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* New Topic Form */}
        <form onSubmit={createTopic} className="lg:col-span-4 campus-surface rounded-2xl p-6 space-y-3.5">
          <h2 className="font-display text-lg font-semibold text-white">Start a Discussion Topic</h2>
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Topic headline" className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white" />
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white">
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
          <select value={scheduleDay} onChange={(e) => setScheduleDay(e.target.value)} className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white">
            {schedule.days.map((d) => <option key={d}>{d}</option>)}
          </select>
          <textarea required rows={4} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Describe your question, classroom clarification, or campus issue..." className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white" />
          <button type="submit" className="w-full py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-sm font-medium text-white">
            Publish Topic
          </button>
        </form>

        {/* Thread List */}
        <div className="lg:col-span-8 space-y-5">
          <select value={filterCat} onChange={(e) => setFilterCat(e.target.value)} className="rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-white">
            <option value="All">All 9 Categories</option>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>

          {shown.map((d) => (
            <div key={d.id} className="campus-surface rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-400">
                    {d.category} · {d.schedule_day} · By {d.author_name}
                  </div>
                  <h3 className="font-display text-lg font-semibold text-white mt-1">{d.title}</h3>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={summaryLoading === d.id}
                    onClick={() => summarize(d.id)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-violet-200 flex items-center gap-1"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {summaryLoading === d.id ? 'Summarizing...' : 'AI Summary'}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleStatus(d.id, d.status)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1 ${
                      d.status === 'resolved'
                        ? 'border-emerald-500/40 text-emerald-300 bg-emerald-950/30'
                        : 'border-amber-500/40 text-amber-300 bg-amber-950/30'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {d.status === 'resolved' ? 'Resolved' : 'Unresolved'}
                  </button>
                </div>
              </div>

              <p className="text-sm text-slate-300 leading-relaxed">{d.body}</p>

              {d.ai_summary && (
                <div className="rounded-xl bg-violet-950/30 border border-violet-500/30 p-3.5 text-xs text-violet-100 leading-relaxed">
                  <span className="font-semibold">AI Summary: </span>{d.ai_summary}
                </div>
              )}

              {/* Polls */}
              {d.polls.map((poll) => {
                const options = JSON.parse(poll.options_json) as string[];
                const votes = JSON.parse(poll.votes_json) as number[];
                const total = votes.reduce((a, b) => a + b, 0) || 1;
                return (
                  <div key={poll.id} className="rounded-xl bg-slate-950/60 border border-slate-800 p-4 space-y-2.5">
                    <div className="text-xs font-semibold text-white">Poll: {poll.question}</div>
                    {options.map((opt, idx) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => votePoll(poll.id, idx)}
                        className="w-full text-left space-y-1 group"
                      >
                        <div className="flex justify-between text-xs text-slate-300">
                          <span className="group-hover:text-violet-300">{opt}</span>
                          <span className="font-mono tabular-nums">{votes[idx] || 0} votes</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                          <div className="h-full bg-violet-500 rounded-full" style={{ width: `${Math.round(((votes[idx] || 0) / total) * 100)}%` }} />
                        </div>
                      </button>
                    ))}
                  </div>
                );
              })}

              {/* Replies */}
              <div className="space-y-2 border-t border-slate-800 pt-3">
                {d.replies.map((r) => (
                  <div key={r.id} className="text-xs bg-slate-950/50 rounded-lg p-3 border border-slate-800/70">
                    <span className={`font-semibold ${r.is_faculty ? 'text-amber-300' : 'text-violet-300'}`}>
                      {r.author_name} {r.is_faculty ? '(Faculty/Admin)' : ''}:
                    </span>{' '}
                    <span className="text-slate-300">{r.body}</span>
                  </div>
                ))}
                <div className="flex gap-2 pt-1">
                  <input
                    value={replyDrafts[d.id] || ''}
                    onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [d.id]: e.target.value }))}
                    placeholder="Add a reply..."
                    className="flex-1 rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => postReply(d.id)}
                    className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white flex items-center gap-1"
                  >
                    <MessageSquare className="w-3.5 h-3.5" /> Reply
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
