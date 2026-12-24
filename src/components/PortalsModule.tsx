import { useEffect, useMemo, useState } from 'react';
import { ShieldCheck, CheckCircle2, Megaphone } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { ChartCanvas } from './ChartCanvas';
import type { ChartConfiguration } from 'chart.js';

export function FacultyPortal() {
  const [data, setData] = useState<{
    subjects: Array<{ id: number; code: string; name: string }>;
    students: Array<{ id: number; name: string; roll_number: string; branch: string; semester: number; xp: number; is_demo: number }>;
    sessions: Array<{ id: number; subject_code: string; topic: string; room: string; session_date: string; is_active: number; present_count: number }>;
    unresolvedDoubts: Array<{ id: number; student_name: string; subject: string; question: string }>;
  } | null>(null);
  const [msg, setMsg] = useState('');

  // Create session form
  const [subjectId, setSubjectId] = useState(1);
  const [topic, setTopic] = useState('');
  const [room, setRoom] = useState('AI Lab 401');
  const [startTime, setStartTime] = useState('14:00');

  // Marks form
  const [stuId, setStuId] = useState(0);
  const [asgnTitle, setAsgnTitle] = useState('');
  const [asgnCat, setAsgnCat] = useState<'assignment' | 'internal_exam' | 'quiz' | 'lab' | 'practical' | 'project'>('assignment');
  const [marks, setMarks] = useState(9);
  const [maxMarks, setMaxMarks] = useState(10);

  // Doubt replies
  const [replies, setReplies] = useState<Record<number, string>>({});
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');

  async function load() {
    const res = await apiFetch<NonNullable<typeof data>>('/api/faculty/overview');
    setData(res);
    if (res.subjects[0] && !subjectId) setSubjectId(res.subjects[0].id);
    if (res.students[0] && !stuId) setStuId(res.students[0].id);
  }

  useEffect(() => {
    load();
  }, []);

  async function createSession(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/api/attendance/sessions', {
      method: 'POST',
      body: JSON.stringify({
        subjectId,
        topic,
        room,
        sessionDate: new Date().toISOString().slice(0, 10),
        startTime,
      }),
    });
    setTopic('');
    setMsg('Live QR attendance session opened. Switch to Attendance to display rotating QR.');
    await load();
  }

  async function postMarks(e: React.FormEvent) {
    e.preventDefault();
    const subj = data?.subjects.find((s) => s.id === subjectId) || data?.subjects[0];
    if (!subj || !stuId) return;
    await apiFetch('/api/academics/assignments', {
      method: 'POST',
      body: JSON.stringify({
        studentId: stuId,
        subjectCode: subj.code,
        subjectName: subj.name,
        title: asgnTitle,
        category: asgnCat,
        marksObtained: marks,
        maxMarks,
      }),
    });
    setAsgnTitle('');
    setMsg('Faculty internal/assignment marks recorded and student notified.');
    await load();
  }

  async function replyDoubt(id: number) {
    const text = (replies[id] || '').trim();
    if (!text) return;
    await apiFetch(`/api/doubts/${id}/faculty-reply`, {
      method: 'POST',
      body: JSON.stringify({ reply: text }),
    });
    setReplies((p) => ({ ...p, [id]: '' }));
    setMsg('Doubt resolved with faculty guidance.');
    await load();
  }

  async function postAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/api/announcements', {
      method: 'POST',
      body: JSON.stringify({ title: annTitle, body: annBody, audience: 'student' }),
    });
    setAnnTitle('');
    setAnnBody('');
    setMsg('Class announcement published.');
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Faculty Portal</h1>
        <p className="text-sm text-slate-400 mt-1">
          Create live QR attendance sessions, enter internal assessment marks, respond to doubts, and publish class notices.
        </p>
      </div>

      {msg && <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-4 py-2.5 text-xs text-emerald-200">{msg}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={createSession} className="campus-surface rounded-2xl p-6 space-y-3.5">
          <h2 className="font-display text-lg font-semibold text-white">Open Live QR Session</h2>
          <select value={subjectId} onChange={(e) => setSubjectId(Number(e.target.value))} className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white">
            {data?.subjects.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
          </select>
          <input required value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Lecture topic" className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white" />
          <div className="grid grid-cols-2 gap-3">
            <input required value={room} onChange={(e) => setRoom(e.target.value)} placeholder="Room / Lab" className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white" />
            <input required value={startTime} onChange={(e) => setStartTime(e.target.value)} placeholder="HH:MM" className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white" />
          </div>
          <button type="submit" className="w-full py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-sm font-medium text-white">
            Start QR Attendance Session
          </button>
        </form>

        <form onSubmit={postMarks} className="campus-surface rounded-2xl p-6 space-y-3.5">
          <h2 className="font-display text-lg font-semibold text-white">Enter Assignment / Internal Marks</h2>
          <select value={stuId} onChange={(e) => setStuId(Number(e.target.value))} className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white">
            {data?.students.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.roll_number || 'Student'})</option>)}
          </select>
          <input required value={asgnTitle} onChange={(e) => setAsgnTitle(e.target.value)} placeholder="Assessment title" className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white" />
          <div className="grid grid-cols-3 gap-2">
            <select value={asgnCat} onChange={(e) => setAsgnCat(e.target.value as typeof asgnCat)} className="rounded-lg bg-slate-950 border border-slate-700 px-2 py-2 text-xs text-white">
              <option value="assignment">Assignment</option>
              <option value="internal_exam">Internal Exam</option>
              <option value="quiz">Quiz</option>
              <option value="lab">Lab</option>
              <option value="practical">Practical</option>
              <option value="project">Project</option>
            </select>
            <input type="number" min={0} value={marks} onChange={(e) => setMarks(Number(e.target.value))} className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white tabular-nums" placeholder="Obtained" />
            <input type="number" min={1} value={maxMarks} onChange={(e) => setMaxMarks(Number(e.target.value))} className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white tabular-nums" placeholder="Max" />
          </div>
          <button type="submit" className="w-full py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm font-medium text-white">
            Save Internal Marks
          </button>
        </form>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="campus-surface rounded-2xl p-6 space-y-3">
          <h2 className="font-display text-lg font-semibold text-white">Unresolved Student Doubts</h2>
          {data?.unresolvedDoubts.length ? (
            data.unresolvedDoubts.map((d) => (
              <div key={d.id} className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2">
                <div className="text-xs text-slate-400">{d.subject} · {d.student_name}</div>
                <div className="text-sm text-white">{d.question}</div>
                <div className="flex gap-2">
                  <input value={replies[d.id] || ''} onChange={(e) => setReplies((p) => ({ ...p, [d.id]: e.target.value }))} placeholder="Write clarification..." className="flex-1 rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs text-white" />
                  <button type="button" onClick={() => replyDoubt(d.id)} className="px-3 py-1.5 rounded-lg bg-violet-600 text-xs text-white">Reply</button>
                </div>
              </div>
            ))
          ) : (
            <p className="text-xs text-slate-400">All student doubts are currently resolved.</p>
          )}
        </div>

        <form onSubmit={postAnnouncement} className="campus-surface rounded-2xl p-6 space-y-3">
          <h2 className="font-display text-lg font-semibold text-white flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-violet-400" /> Publish Class Announcement
          </h2>
          <input required value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} placeholder="Announcement title" className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white" />
          <textarea required rows={3} value={annBody} onChange={(e) => setAnnBody(e.target.value)} placeholder="Details for students..." className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white" />
          <button type="submit" className="w-full py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-sm font-medium text-white">
            Broadcast to Students
          </button>
        </form>
      </div>
    </div>
  );
}

export function AdminPortal() {
  const [data, setData] = useState<{
    counts: { students: number; faculty: number; subjects: number; colleges: number; openReports: number };
    students: Array<{ id: number; name: string; email: string; roll_number: string; branch: string; verification_status: string; is_demo: number; xp: number; level: number }>;
    reports: Array<{ id: number; reporter_name: string; reported_name?: string; context: string; reason: string; status: string }>;
    auditLogs: Array<{ id: number; actor_name: string; action: string; details: string; created_at: string }>;
  } | null>(null);
  const [msg, setMsg] = useState('');
  const [resStudentId, setResStudentId] = useState(0);
  const [resSem, setResSem] = useState(4);
  const [resCode, setResCode] = useState('CS401');
  const [resName, setResName] = useState('Data Structures & Algorithms');
  const [resInt, setResInt] = useState(27);
  const [resExt, setResExt] = useState(61);

  async function load() {
    const res = await apiFetch<NonNullable<typeof data>>('/api/admin/overview');
    setData(res);
    if (res.students[0] && !resStudentId) setResStudentId(res.students[0].id);
  }

  useEffect(() => {
    load();
  }, []);

  async function verifyStudent(id: number, status: 'verified' | 'pending_verification' | 'unverified') {
    await apiFetch(`/api/admin/users/${id}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    setMsg('Student verification status updated.');
    await load();
  }

  async function generateResetCode(id: number, name: string) {
    try {
      const res = await apiFetch<{ resetCode: string; expiresInMinutes: number; email: string }>(
        `/api/admin/users/${id}/reset-code`,
        { method: 'POST' },
      );
      setMsg(`One-time reset code for ${name} (${res.email}): ${res.resetCode} (expires in ${res.expiresInMinutes} min).`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Unable to generate reset code.');
    }
  }

  async function resolveReport(id: number) {
    await apiFetch(`/api/admin/reports/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'resolved' }),
    });
    setMsg('Moderation report marked resolved.');
    await load();
  }

  async function publishResult(e: React.FormEvent) {
    e.preventDefault();
    if (!resStudentId) return;
    await apiFetch('/api/academics/results', {
      method: 'POST',
      body: JSON.stringify({
        studentId: resStudentId,
        semester: resSem,
        subjectCode: resCode,
        subjectName: resName,
        internalMarks: resInt,
        externalMarks: resExt,
        credits: 4,
        sourceType: 'official_university',
      }),
    });
    setMsg('Official university result published and student notified.');
  }

  const xpChart = useMemo<ChartConfiguration>(() => {
    const st = data?.students || [];
    return {
      type: 'bar',
      data: {
        labels: st.map((s) => s.name.split(' ')[0]),
        datasets: [
          {
            label: 'Student XP',
            data: st.map((s) => s.xp),
            backgroundColor: 'rgba(139, 92, 246, 0.82)',
            borderRadius: 6,
            maxBarThickness: 42,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: { beginAtZero: true, grid: { color: 'rgba(148,163,184,0.12)' }, ticks: { color: '#94A3B8' } },
          x: { grid: { display: false }, ticks: { color: '#CBD5E1' } },
        },
        plugins: { legend: { display: false } },
      },
    };
  }, [data]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
          Admin Governance Portal
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Student verification approvals, official semester result publishing, moderation queue, and institutional analytics.
        </p>
      </div>

      {msg && <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-4 py-2.5 text-xs text-emerald-200">{msg}</div>}

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          ['Students', data?.counts.students ?? 0],
          ['Faculty', data?.counts.faculty ?? 0],
          ['Subjects', data?.counts.subjects ?? 0],
          ['Colleges', data?.counts.colleges ?? 0],
          ['Open Reports', data?.counts.openReports ?? 0],
        ].map(([label, val]) => (
          <div key={String(label)} className="campus-surface rounded-xl p-4">
            <div className="text-xs text-slate-400">{String(label)}</div>
            <div className="font-display text-2xl font-bold text-white mt-1 tabular-nums">{String(val)}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 campus-surface rounded-2xl p-6">
          <h2 className="font-display text-lg font-semibold text-white mb-4">Institutional Engagement (XP)</h2>
          <ChartCanvas config={xpChart} heightClass="h-60" ariaLabel="Student engagement XP bar chart" />
        </div>

        <form onSubmit={publishResult} className="lg:col-span-5 campus-surface rounded-2xl p-6 space-y-3">
          <h2 className="font-display text-lg font-semibold text-white">Publish Official Result</h2>
          <select value={resStudentId} onChange={(e) => setResStudentId(Number(e.target.value))} className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white">
            {data?.students.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.roll_number || 'Student'})</option>)}
          </select>
          <div className="grid grid-cols-3 gap-2">
            <input type="number" min={1} max={8} value={resSem} onChange={(e) => setResSem(Number(e.target.value))} placeholder="Sem" className="rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-2 text-xs text-white" />
            <input value={resCode} onChange={(e) => setResCode(e.target.value)} placeholder="Code" className="col-span-2 rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-2 text-xs text-white" />
          </div>
          <input value={resName} onChange={(e) => setResName(e.target.value)} placeholder="Subject name" className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white" />
          <div className="grid grid-cols-2 gap-2">
            <input type="number" value={resInt} onChange={(e) => setResInt(Number(e.target.value))} placeholder="Internal" className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white" />
            <input type="number" value={resExt} onChange={(e) => setResExt(Number(e.target.value))} placeholder="External" className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white" />
          </div>
          <button type="submit" className="w-full py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-medium text-white">
            Publish Official University Result
          </button>
        </form>
      </div>

      {/* Student Verification Table */}
      <div className="campus-surface rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800 flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-violet-400" />
          <h2 className="font-display text-lg font-semibold text-white">Student Records & Verification</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-slate-400 border-b border-slate-800 bg-slate-950/50">
              <tr>
                <th className="py-3 px-6">Student</th>
                <th className="py-3 px-4">Roll No</th>
                <th className="py-3 px-4">Branch</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-6 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {data?.students.map((s) => (
                <tr key={s.id}>
                  <td className="py-3 px-6 text-white">
                    {s.name} {s.is_demo ? <span className="text-xs text-slate-500">· DEMO</span> : null}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-300">{s.roll_number || '—'}</td>
                  <td className="py-3 px-4 text-xs text-slate-300">{s.branch}</td>
                  <td className="py-3 px-4 text-xs capitalize text-violet-300">{s.verification_status.replace('_', ' ')}</td>
                  <td className="py-3 px-6 text-right space-x-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => verifyStudent(s.id, 'verified')}
                      className="text-xs text-emerald-300 hover:underline underline-offset-4"
                    >
                      Mark Verified
                    </button>
                    {!s.is_demo && (
                      <button
                        type="button"
                        onClick={() => generateResetCode(s.id, s.name)}
                        className="text-xs text-cyan-300 hover:underline underline-offset-4"
                      >
                        Reset Code
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Moderation Reports */}
      <div className="campus-surface rounded-2xl p-6 space-y-3">
        <h2 className="font-display text-lg font-semibold text-white">Community Moderation Reports</h2>
        {data?.reports.length ? (
          data.reports.map((r) => (
            <div key={r.id} className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center justify-between gap-4 text-xs">
              <div>
                <div className="text-white font-medium">{r.context} · Reported by {r.reporter_name}</div>
                <div className="text-slate-400 mt-0.5">{r.reason}</div>
              </div>
              {r.status !== 'resolved' ? (
                <button type="button" onClick={() => resolveReport(r.id)} className="px-3 py-1.5 rounded-lg bg-violet-600 text-white shrink-0">
                  Resolve
                </button>
              ) : (
                <span className="text-emerald-300 flex items-center gap-1 shrink-0"><CheckCircle2 className="w-3.5 h-3.5" /> Resolved</span>
              )}
            </div>
          ))
        ) : (
          <p className="text-xs text-slate-400">No active moderation reports.</p>
        )}
      </div>

      {/* Admin-Only Biometric Governance Registry */}
      <BiometricRegistryCard />
    </div>
  );
}

function BiometricRegistryCard() {
  const [rows, setRows] = useState<
    Array<{
      user_id: number;
      name: string;
      roll_number: string | null;
      branch: string | null;
      role: string;
      consent_given: number;
      guardian_consent: number;
      liveness_score: number;
      updated_at: string;
    }>
  >([]);
  const [notice, setNotice] = useState('');

  async function loadBio() {
    try {
      const res = await apiFetch<{ enrollments: typeof rows }>('/api/admin/biometrics');
      setRows(res.enrollments || []);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadBio();
  }, []);

  async function purge(userId: number, name: string) {
    await apiFetch(`/api/admin/biometrics/${userId}`, { method: 'DELETE' });
    setNotice(`Permanently purged encrypted face verification record for ${name}.`);
    await loadBio();
  }

  return (
    <div className="campus-surface rounded-2xl p-6 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-bold text-[#0b2545]">
            Encrypted Biometric Registry (Admin Only)
          </h2>
          <p className="text-xs text-[#486581]">
            Shows consent &amp; encryption metadata only. Raw face images are never collected and encrypted vectors are never sent to browsers.
          </p>
        </div>
        <span className="text-xs font-mono text-sky-700">{rows.length} enrolled</span>
      </div>
      {notice && <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{notice}</div>}
      {rows.length ? (
        <div className="divide-y divide-sky-100">
          {rows.map((r) => (
            <div key={r.user_id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <div className="font-semibold text-[#0b2545]">
                  {r.name} <span className="font-mono text-[#5c7a99]">({r.roll_number || r.role})</span>
                </div>
                <div className="text-[#486581] mt-0.5">
                  Consent: Yes · Guardian: {r.guardian_consent ? 'Confirmed' : 'N/A'} · Liveness: {Math.round(r.liveness_score * 100)}% · Updated {r.updated_at}
                </div>
              </div>
              <button
                type="button"
                onClick={() => purge(r.user_id, r.name)}
                className="px-3 py-1.5 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold"
              >
                Delete Biometric Data
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-[#5c7a99]">No encrypted biometric enrollments are currently stored.</p>
      )}
    </div>
  );
}
