import { useEffect, useState } from 'react';
import { Sparkles, Send, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { UserProfile } from '../types';

interface DoubtRow {
  id: number;
  student_name: string;
  faculty_name?: string;
  subject: string;
  topic?: string;
  question: string;
  ai_explanation?: string;
  faculty_response?: string;
  status: string;
}

export function DoubtsModule({ user }: { user: UserProfile }) {
  const [doubts, setDoubts] = useState<DoubtRow[]>([]);
  const [subject, setSubject] = useState('Machine Learning');
  const [question, setQuestion] = useState('');
  const [notesExcerpt, setNotesExcerpt] = useState('');
  const [aiLoading, setAiLoading] = useState<number | null>(null);
  const [error, setError] = useState('');

  // Quick AI Tutor chat
  const [chatInput, setChatInput] = useState('');
  const [chatLog, setChatLog] = useState<Array<{ role: 'user' | 'ai'; text: string }>>([]);
  const [chatBusy, setChatBusy] = useState(false);

  async function load() {
    const res = await apiFetch<{ doubts: DoubtRow[] }>('/api/doubts');
    setDoubts(res.doubts);
  }

  useEffect(() => {
    load();
  }, []);

  async function submitDoubt(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/api/doubts', {
      method: 'POST',
      body: JSON.stringify({ subject, question, notesExcerpt, sharedToGroup: true }),
    });
    setQuestion('');
    setNotesExcerpt('');
    await load();
  }

  async function explainWithAi(id: number) {
    setAiLoading(id);
    setError('');
    try {
      await apiFetch(`/api/ai/explain-doubt/${id}`, { method: 'POST' });
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setAiLoading(null);
    }
  }

  async function sendTutorChat(e: React.FormEvent) {
    e.preventDefault();
    if (!chatInput.trim()) return;
    const prompt = chatInput.trim();
    setChatInput('');
    setChatLog((prev) => [...prev, { role: 'user', text: prompt }]);
    setChatBusy(true);
    try {
      const res = await apiFetch<{ reply: string }>('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ message: prompt, context: `User role: ${user.role}, branch: ${user.branch || 'CSE'}` }),
      });
      setChatLog((prev) => [...prev, { role: 'ai', text: res.reply }]);
    } catch (err) {
      setChatLog((prev) => [...prev, { role: 'ai', text: `Notice: ${(err as Error).message}` }]);
    } finally {
      setChatBusy(false);
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
          AI Doubt Clearing Centre & Tutor
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Submit questions with study notes, get step-by-step AI explanations, and request teacher clarification.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-950/40 px-4 py-3 text-xs text-red-200">{error}</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 space-y-6">
          <form onSubmit={submitDoubt} className="campus-surface rounded-2xl p-6 space-y-3.5">
            <h2 className="font-display text-lg font-semibold text-white">Post a Study Doubt</h2>
            <select value={subject} onChange={(e) => setSubject(e.target.value)} className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white">
              <option>Machine Learning</option>
              <option>Data Structures & Algorithms</option>
              <option>Database Management Systems</option>
              <option>Operating Systems</option>
              <option>Computer Networks</option>
              <option>Python Programming</option>
            </select>
            <textarea required rows={3} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Type your question clearly..." className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white" />
            <textarea rows={2} value={notesExcerpt} onChange={(e) => setNotesExcerpt(e.target.value)} placeholder="Optional: paste lecture note excerpt..." className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white" />
            <button type="submit" className="w-full py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-sm font-medium text-white">
              Submit Doubt
            </button>
          </form>

          {/* Live AI Tutor Chatbot */}
          <div className="campus-surface rounded-2xl p-6 space-y-3.5">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-violet-400" />
              <h3 className="font-display text-base font-semibold text-white">StudyAI Tutor Chat</h3>
            </div>
            <div className="max-h-56 overflow-y-auto space-y-2.5 pr-1">
              {chatLog.length === 0 ? (
                <p className="text-xs text-slate-400">Ask any concept question for an instant explanation.</p>
              ) : (
                chatLog.map((m, i) => (
                  <div key={i} className={`rounded-xl p-3 text-xs leading-relaxed ${m.role === 'user' ? 'bg-violet-600/25 text-white ml-6' : 'bg-slate-950/70 border border-slate-800 text-slate-200 mr-4'}`}>
                    {m.text}
                  </div>
                ))
              )}
            </div>
            <form onSubmit={sendTutorChat} className="flex gap-2">
              <input value={chatInput} onChange={(e) => setChatInput(e.target.value)} placeholder="Ask StudyAI..." className="flex-1 rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white" />
              <button disabled={chatBusy} type="submit" className="px-3 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white disabled:opacity-50">
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>

        {/* Doubt Queue */}
        <div className="lg:col-span-7 space-y-4">
          {doubts.map((d) => (
            <div key={d.id} className="campus-surface rounded-2xl p-6 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-400">
                    {d.subject} {d.topic ? `· ${d.topic}` : ''} · Asked by {d.student_name}
                  </div>
                  <h3 className="text-base font-semibold text-white mt-1">{d.question}</h3>
                </div>
                <span className={`text-xs font-medium shrink-0 ${d.status === 'resolved' ? 'text-emerald-300' : 'text-amber-300'}`}>
                  {d.status === 'resolved' ? 'Resolved' : 'Unresolved'}
                </span>
              </div>
              {d.ai_explanation ? (
                <div className="rounded-xl bg-violet-950/30 border border-violet-500/30 p-3.5 text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">
                  <span className="font-semibold text-violet-300">AI Explanation: </span>{d.ai_explanation}
                </div>
              ) : (
                <button
                  type="button"
                  disabled={aiLoading === d.id}
                  onClick={() => explainWithAi(d.id)}
                  className="px-3.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs text-white flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {aiLoading === d.id ? 'Generating...' : 'Generate AI Explanation'}
                </button>
              )}
              {d.faculty_response && (
                <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3.5 text-xs text-slate-200">
                  <span className="font-semibold text-amber-300">Faculty ({d.faculty_name || 'Instructor'}): </span>
                  {d.faculty_response}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function FeedbackModule({ user }: { user: UserProfile }) {
  const [sessions, setSessions] = useState<Array<{ id: number; subject_code: string; topic: string; session_date: string }>>([]);
  const [sessionId, setSessionId] = useState<number>(0);
  const [quality, setQuality] = useState(5);
  const [clarity, setClarity] = useState(5);
  const [understanding, setUnderstanding] = useState(4);
  const [interaction, setInteraction] = useState(5);
  const [suggestions, setSuggestions] = useState('');
  const [doubtsNote, setDoubtsNote] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [reports, setReports] = useState<{ aggregate: Array<Record<string, unknown>>; anonymizedNotes: Array<Record<string, unknown>> } | null>(null);

  useEffect(() => {
    apiFetch<{ sessions: typeof sessions }>('/api/attendance/summary').then((d) => {
      setSessions(d.sessions);
      if (d.sessions[0]) setSessionId(d.sessions[0].id);
    });
    if (user.role === 'faculty' || user.role === 'admin') {
      apiFetch<NonNullable<typeof reports>>('/api/feedback/reports').then(setReports);
    }
  }, [user.role]);

  async function submitFeedback(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg('');
    try {
      const res = await apiFetch<{ message: string }>('/api/feedback', {
        method: 'POST',
        body: JSON.stringify({
          sessionId,
          teachingQuality: quality,
          clarityRating: clarity,
          understandingRating: understanding,
          interactionRating: interaction,
          suggestions,
          doubtsNote,
        }),
      });
      setStatusMsg(res.message);
      setSuggestions('');
      setDoubtsNote('');
    } catch (err) {
      setStatusMsg((err as Error).message);
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
          Private Teacher Feedback & Class Review
        </h1>
        <p className="text-sm text-slate-400 mt-1 flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-violet-400" />
          Individual student identities are never exposed in teacher reports.
        </p>
      </div>

      {user.role === 'student' ? (
        <form onSubmit={submitFeedback} className="campus-surface rounded-2xl p-6 max-w-2xl space-y-5">
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Select Completed Class Session</label>
            <select value={sessionId} onChange={(e) => setSessionId(Number(e.target.value))} className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2.5 text-sm text-white">
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>{s.subject_code} · {s.topic} ({s.session_date})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[
              ['Teaching Quality', quality, setQuality],
              ['Explanation Clarity', clarity, setClarity],
              ['Subject Understanding', understanding, setUnderstanding],
              ['Class Interaction', interaction, setInteraction],
            ].map(([label, val, setter]) => (
              <div key={String(label)} className="space-y-1.5">
                <div className="flex justify-between text-xs text-slate-300">
                  <span>{String(label)}</span>
                  <span className="font-mono text-violet-300">{String(val)} / 5</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={5}
                  value={Number(val)}
                  onChange={(e) => (setter as (n: number) => void)(Number(e.target.value))}
                  className="w-full accent-violet-500"
                />
              </div>
            ))}
          </div>
          <textarea rows={3} value={suggestions} onChange={(e) => setSuggestions(e.target.value)} placeholder="Constructive suggestions for future classes (anonymous)..." className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white" />
          <textarea rows={2} value={doubtsNote} onChange={(e) => setDoubtsNote(e.target.value)} placeholder="Topics needing further clarification..." className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white" />
          <button type="submit" className="px-5 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-sm font-medium text-white">
            Submit Anonymous Review
          </button>
          {statusMsg && <p className="text-xs text-violet-200">{statusMsg}</p>}
        </form>
      ) : (
        <div className="space-y-6">
          <div className="campus-surface rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-800">
              <h2 className="font-display text-lg font-semibold text-white">Aggregated Anonymous Class Ratings</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-400 border-b border-slate-800 bg-slate-950/50">
                  <tr>
                    <th className="py-3 px-6">Subject / Session</th>
                    <th className="py-3 px-4 text-center">Responses</th>
                    <th className="py-3 px-4 text-center">Quality</th>
                    <th className="py-3 px-4 text-center">Clarity</th>
                    <th className="py-3 px-4 text-center">Understanding</th>
                    <th className="py-3 px-6 text-center">Interaction</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {reports?.aggregate.map((r, i) => (
                    <tr key={i}>
                      <td className="py-3 px-6 text-white">{String(r.subject_code)} · {String(r.topic)}</td>
                      <td className="py-3 px-4 text-center font-mono tabular-nums text-slate-300">{String(r.responses)}</td>
                      <td className="py-3 px-4 text-center font-mono tabular-nums text-violet-300">{String(r.avg_quality)}</td>
                      <td className="py-3 px-4 text-center font-mono tabular-nums text-violet-300">{String(r.avg_clarity)}</td>
                      <td className="py-3 px-4 text-center font-mono tabular-nums text-violet-300">{String(r.avg_understanding)}</td>
                      <td className="py-3 px-6 text-center font-mono tabular-nums text-violet-300">{String(r.avg_interaction)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div className="campus-surface rounded-2xl p-6 space-y-3">
            <h3 className="font-display text-base font-semibold text-white">Anonymized Student Notes</h3>
            {reports?.anonymizedNotes.map((n, i) => (
              <div key={i} className="p-3 rounded-lg bg-slate-950/60 border border-slate-800 text-xs text-slate-300">
                <div className="font-medium text-violet-300 mb-1">{String(n.subject_name)}</div>
                {n.suggestions ? <div>Suggestion: {String(n.suggestions)}</div> : null}
                {n.doubts_note ? <div>Clarification needed: {String(n.doubts_note)}</div> : null}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
