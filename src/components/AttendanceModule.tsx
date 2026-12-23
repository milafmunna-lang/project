import { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  QrCode,
  AlertTriangle,
  CheckCircle2,
  Shield,
  RefreshCw,
  ScanFace,
  FileSpreadsheet,
  FileText,
  Download,
  UserCheck,
} from 'lucide-react';
import { apiFetch, getAuthToken } from '../lib/api';
import type { UserProfile } from '../types';
import { ChartCanvas } from './ChartCanvas';
import { FaceAttendancePanel } from './FaceAttendancePanel';
import type { VerifiedAttendanceReceipt } from '../lib/faceCapture';
import type { ChartConfiguration } from 'chart.js';

interface AttendanceModuleProps {
  user: UserProfile;
  initialTab?: 'qr' | 'face' | 'reports';
  signInVerified?: boolean;
  signInReceipt?: VerifiedAttendanceReceipt | null;
}

interface AttSubject {
  id: number;
  code: string;
  name: string;
  faculty_name: string;
  total_sessions: number;
  attended_sessions: number;
  percentage: number;
  shortage: boolean;
}

interface AttSession {
  id: number;
  subject_code: string;
  subject_name: string;
  faculty_name: string;
  topic: string;
  room: string;
  session_date: string;
  start_time: string;
  is_active: number;
  my_status?: string | null;
  present_count: number;
}

interface AuditLog {
  id: number;
  actor_name: string;
  action: string;
  details: string;
  created_at: string;
}

interface ReportRow {
  id: number;
  session_date: string;
  start_time: string;
  subject_code: string;
  topic: string;
  student_name: string;
  roll_number: string;
  status: string;
  method: string;
  checked_in_at: string;
}

export function AttendanceModule({
  user,
  initialTab = 'qr',
  signInVerified = false,
  signInReceipt = null,
}: AttendanceModuleProps) {
  const isStaff = user.role === 'faculty' || user.role === 'admin';
  const [tab, setTab] = useState<'qr' | 'face' | 'reports'>(initialTab);
  const [data, setData] = useState<{
    overallPct: number;
    totalAttended: number;
    totalConducted: number;
    shortageAlert: boolean;
    subjects: AttSubject[];
    sessions: AttSession[];
    auditLogs: AuditLog[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  // Student QR check-in state
  const [selectedSessionId, setSelectedSessionId] = useState<number>(0);
  const [qrInput, setQrInput] = useState('');

  // Faculty QR viewer state
  const [activeQrSession, setActiveQrSession] = useState<number | null>(null);
  const [qrToken, setQrToken] = useState('');
  const [qrImageUrl, setQrImageUrl] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(30);

  // Reports & Exports state
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('monthly');
  const [reportRows, setReportRows] = useState<ReportRow[]>([]);
  const [reportSummary, setReportSummary] = useState<{
    total: number;
    present: number;
    late: number;
    absent: number;
    percentage: number;
    cutoffDate: string;
  } | null>(null);

  // Manual attendance correction (Faculty/Admin)
  const [overrideStudents, setOverrideStudents] = useState<Array<{ id: number; name: string; roll_number: string }>>([]);
  const [ovSessionId, setOvSessionId] = useState(0);
  const [ovStudentId, setOvStudentId] = useState(0);
  const [ovStatus, setOvStatus] = useState<'present' | 'late' | 'absent'>('present');
  const [ovReason, setOvReason] = useState('');

  const loadSummary = useCallback(async () => {
    try {
      const res = await apiFetch<NonNullable<typeof data>>('/api/attendance/summary');
      setData(res);
      const live = res.sessions.find((s) => s.is_active === 1);
      if (live && !selectedSessionId) setSelectedSessionId(live.id);
      if (res.sessions[0] && !ovSessionId) setOvSessionId(res.sessions[0].id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [selectedSessionId, ovSessionId]);

  const loadReports = useCallback(async (p: 'daily' | 'weekly' | 'monthly') => {
    try {
      const res = await apiFetch<{
        rows: ReportRow[];
        summary: NonNullable<typeof reportSummary>;
      }>(`/api/attendance/reports?period=${p}`);
      setReportRows(res.rows || []);
      setReportSummary(res.summary);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    if (tab === 'reports') {
      loadReports(period);
      if (isStaff && overrideStudents.length === 0) {
        apiFetch<{ students: Array<{ id: number; name: string; roll_number: string }> }>('/api/faculty/overview')
          .then((res) => {
            setOverrideStudents(res.students || []);
            if (res.students?.[0]) setOvStudentId(res.students[0].id);
          })
          .catch(() => {});
      }
    }
  }, [tab, period, loadReports, isStaff, overrideStudents.length]);

  useEffect(() => {
    if (!activeQrSession || !isStaff) return;
    let active = true;
    const fetchQr = async () => {
      try {
        const res = await apiFetch<{ token: string; secondsRemaining: number }>(
          `/api/attendance/sessions/${activeQrSession}/qr`
        );
        if (!active) return;
        setQrToken(res.token);
        setSecondsLeft(res.secondsRemaining);
        const url = await QRCode.toDataURL(res.token, {
          width: 240,
          margin: 1,
          color: { dark: '#0B2545', light: '#FFFFFF' },
        });
        if (active) setQrImageUrl(url);
      } catch (e) {
        if (active) setError((e as Error).message);
      }
    };
    fetchQr();
    const interval = setInterval(fetchQr, 2000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [activeQrSession, isStaff]);

  const chartConfig = useMemo<ChartConfiguration>(() => {
    const subjects = data?.subjects || [];
    return {
      type: 'bar',
      data: {
        labels: subjects.map((s) => s.code),
        datasets: [
          {
            label: 'Attendance %',
            data: subjects.map((s) => s.percentage),
            backgroundColor: subjects.map((s) =>
              s.percentage < 75 ? 'rgba(251, 113, 133, 0.85)' : 'rgba(34, 211, 238, 0.86)'
            ),
            borderRadius: 8,
            maxBarThickness: 44,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: {
            beginAtZero: true,
            max: 100,
            grid: { color: 'rgba(103, 232, 249, 0.14)' },
            ticks: { color: '#bae6fd', callback: (v) => `${v}%` },
          },
          x: {
            grid: { display: false },
            ticks: { color: '#e0f2fe' },
          },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: { label: (ctx) => `${ctx.parsed.y}% attended` },
          },
        },
      },
    };
  }, [data]);

  async function handleCheckIn(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const res = await apiFetch<{ message: string }>('/api/attendance/checkin', {
        method: 'POST',
        body: JSON.stringify({
          sessionId: selectedSessionId,
          qrToken: qrInput.trim(),
        }),
      });
      setMessage(res.message);
      setQrInput('');
      await loadSummary();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleToggleSession(sid: number) {
    setError('');
    try {
      await apiFetch(`/api/attendance/sessions/${sid}/toggle`, { method: 'PATCH' });
      await loadSummary();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleExport(format: 'excel' | 'csv') {
    try {
      const token = getAuthToken();
      const res = await fetch(`/api/attendance/reports/export?period=${period}&format=${format}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Unable to export attendance report.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `studyai-attendance-${period}.${format === 'excel' ? 'xls' : 'csv'}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleOverride(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await apiFetch('/api/attendance/override', {
        method: 'POST',
        body: JSON.stringify({
          sessionId: ovSessionId,
          studentId: ovStudentId,
          status: ovStatus,
          reason: ovReason.trim(),
        }),
      });
      setOvReason('');
      setMessage('Manual attendance correction saved and recorded in the audit log.');
      await loadReports(period);
      await loadSummary();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  if (loading) {
    return <div className="text-sm text-[#486581] py-12">Loading attendance records...</div>;
  }

  const liveSessions = data?.sessions.filter((s) => s.is_active === 1) || [];

  return (
    <div className="space-y-7">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0b2545]">
            Smart Attendance System
          </h1>
          <p className="text-sm text-[#486581] mt-1">
            Rotating QR check-in, encrypted facial recognition with liveness checks, and PDF/Excel reporting.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 campus-surface rounded-xl p-1">
            <button
              type="button"
              onClick={() => setTab('qr')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap ${
                tab === 'qr' ? 'ice-btn-primary' : 'text-[#335474] hover:bg-white/70'
              }`}
            >
              <QrCode className="w-3.5 h-3.5" /> QR &amp; Summary
            </button>
            <button
              type="button"
              onClick={() => setTab('face')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap ${
                tab === 'face' ? 'ice-btn-primary' : 'text-[#335474] hover:bg-white/70'
              }`}
            >
              <ScanFace className="w-3.5 h-3.5" /> Face Verification
            </button>
            <button
              type="button"
              onClick={() => setTab('reports')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap ${
                tab === 'reports' ? 'ice-btn-primary' : 'text-[#335474] hover:bg-white/70'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> Reports
            </button>
          </div>
          <button
            type="button"
            onClick={loadSummary}
            className="ice-btn-ghost px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-300 bg-rose-50/90 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50/90 px-4 py-3 text-sm text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {message}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="campus-surface ice-card-hover rounded-2xl p-5">
          <div className="text-xs text-[#486581]">Overall Attendance</div>
          <div className="font-display text-2xl font-bold text-[#0b2545] mt-1 tabular-nums">
            {data?.overallPct ?? 0}%
          </div>
          <div className="text-xs text-[#5c7a99] mt-1">(Attended / Conducted) × 100</div>
        </div>
        <div className="campus-surface ice-card-hover rounded-2xl p-5">
          <div className="text-xs text-[#486581]">Classes Attended</div>
          <div className="font-display text-2xl font-bold text-[#0b2545] mt-1 tabular-nums">
            {data?.totalAttended ?? 0} / {data?.totalConducted ?? 0}
          </div>
          <div className="text-xs text-[#5c7a99] mt-1">Across all subjects</div>
        </div>
        <div className="campus-surface ice-card-hover rounded-2xl p-5">
          <div className="text-xs text-[#486581]">Live Sessions Open</div>
          <div className="font-display text-2xl font-bold text-sky-700 mt-1 tabular-nums">
            {liveSessions.length}
          </div>
          <div className="text-xs text-[#5c7a99] mt-1">QR &amp; Face check-in open</div>
        </div>
        <div className="campus-surface ice-card-hover rounded-2xl p-5">
          <div className="text-xs text-[#486581]">Threshold Status</div>
          <div className="mt-1 flex items-center gap-1.5 text-sm font-semibold">
            {data?.shortageAlert ? (
              <span className="text-rose-700 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" /> Below 75% Alert
              </span>
            ) : (
              <span className="text-emerald-700 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" /> Standing Nominal
              </span>
            )}
          </div>
          <div className="text-xs text-[#5c7a99] mt-1">Minimum required: 75%</div>
        </div>
      </div>

      {tab === 'face' && (
        <FaceAttendancePanel
          user={user}
          liveSessions={liveSessions}
          onAttendanceMarked={loadSummary}
          signInVerified={signInVerified}
          signInReceipt={signInReceipt}
        />
      )}

      {tab === 'qr' && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-7 campus-surface rounded-2xl p-6 flex flex-col">
              <h2 className="font-display text-lg font-bold text-[#0b2545] mb-1">
                Subject-Wise Attendance Percentage
              </h2>
              <p className="text-xs text-[#486581] mb-5">
                Rose bars highlight subjects currently below the 75% threshold.
              </p>
              <div className="flex-1 min-h-[240px]">
                <ChartCanvas config={chartConfig} heightClass="h-64" ariaLabel="Subject attendance percentage chart" />
              </div>
            </div>

            <div className="lg:col-span-5 campus-surface rounded-2xl p-6 flex flex-col justify-between gap-5">
              {user.role === 'student' ? (
                <form onSubmit={handleCheckIn} className="space-y-4">
                  <div className="flex items-center gap-2">
                    <QrCode className="w-5 h-5 text-sky-600" />
                    <h2 className="font-display text-lg font-bold text-[#0b2545]">
                      QR-Verified Check-In
                    </h2>
                  </div>
                  <p className="text-xs text-[#486581] leading-relaxed">
                    Non-biometric attendance option: enter the rotating 30-second token displayed by your faculty member. Duplicates and expired codes are blocked automatically.
                  </p>

                  <div>
                    <label className="block text-xs font-medium text-[#335474] mb-1.5">Active Class Session</label>
                    <select
                      value={selectedSessionId}
                      onChange={(e) => setSelectedSessionId(Number(e.target.value))}
                      className="ice-input w-full rounded-xl px-3 py-2.5 text-sm"
                    >
                      <option value={0}>Select a live session</option>
                      {liveSessions.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.subject_code} · {s.topic} ({s.room})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#335474] mb-1.5">Rotating QR Token</label>
                    <input
                      type="text"
                      required
                      value={qrInput}
                      onChange={(e) => setQrInput(e.target.value)}
                      placeholder="SAI-..."
                      className="ice-input w-full rounded-xl px-3 py-2.5 text-sm font-mono"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={!selectedSessionId || !qrInput.trim()}
                    className="ice-btn-primary w-full py-2.5 px-4 rounded-xl text-sm font-semibold disabled:opacity-50"
                  >
                    Verify &amp; Mark Present
                  </button>
                </form>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-lg font-bold text-[#0b2545]">
                      Rotating QR Broadcast
                    </h2>
                    {activeQrSession && (
                      <span className="text-xs font-mono text-sky-700 tabular-nums">
                        Rotates in {secondsLeft}s
                      </span>
                    )}
                  </div>
                  {activeQrSession && qrImageUrl ? (
                    <div className="flex flex-col items-center gap-3 bg-white/85 rounded-xl p-4 border border-sky-200">
                      <img src={qrImageUrl} alt="Rotating attendance QR code" className="w-44 h-44 rounded-lg bg-white p-1 shadow-sm" />
                      <div className="text-xs font-mono text-[#0b2545] break-all text-center">{qrToken}</div>
                    </div>
                  ) : (
                    <p className="text-xs text-[#486581]">
                      Select an open session below to project a live 30-second rotating QR verification code.
                    </p>
                  )}
                  <div className="space-y-2">
                    {liveSessions.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setActiveQrSession(s.id)}
                        className={`w-full text-left px-3 py-2 rounded-xl text-xs border transition-colors ${
                          activeQrSession === s.id
                            ? 'border-sky-500 bg-sky-50 text-[#0b2545] font-semibold'
                            : 'border-sky-200/70 bg-white/70 text-[#335474] hover:border-sky-400'
                        }`}
                      >
                        {s.subject_code} · {s.topic}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="border-t border-sky-200/70 pt-3 flex items-start gap-2 text-xs text-[#486581]">
                <Shield className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                <span>
                  Students can choose between Rotating QR or optional AES-256-GCM encrypted Face Verification with anti-spoofing liveness checks.
                </span>
              </div>
            </div>
          </div>

          {/* Sessions History */}
          <div className="campus-surface rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-sky-200/70">
              <h2 className="font-display text-lg font-bold text-[#0b2545]">Class Sessions &amp; History</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-[#486581] border-b border-sky-200/70 bg-sky-50/70">
                  <tr>
                    <th className="py-3 px-6 font-semibold">Subject</th>
                    <th className="py-3 px-4 font-semibold">Topic</th>
                    <th className="py-3 px-4 font-semibold">Date &amp; Time</th>
                    <th className="py-3 px-4 font-semibold">Room</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    {isStaff && <th className="py-3 px-6 font-semibold text-right">Session Control</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-sky-100">
                  {data?.sessions.map((s) => (
                    <tr key={s.id} className="hover:bg-sky-50/50">
                      <td className="py-3 px-6 font-semibold text-[#0b2545] whitespace-nowrap">{s.subject_code}</td>
                      <td className="py-3 px-4 text-[#24476b]">{s.topic}</td>
                      <td className="py-3 px-4 text-[#486581] font-mono text-xs tabular-nums whitespace-nowrap">
                        {s.session_date} · {s.start_time}
                      </td>
                      <td className="py-3 px-4 text-[#486581] whitespace-nowrap">{s.room}</td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs">
                        {user.role === 'student' ? (
                          <span
                            className={
                              s.my_status === 'present'
                                ? 'text-emerald-700 font-semibold'
                                : s.my_status === 'late'
                                  ? 'text-amber-700 font-semibold'
                                  : s.my_status === 'absent'
                                    ? 'text-rose-700 font-semibold'
                                    : s.is_active
                                      ? 'text-sky-700 font-semibold'
                                      : 'text-[#5c7a99]'
                            }
                          >
                            {s.my_status ? s.my_status.toUpperCase() : s.is_active ? 'OPEN' : 'CLOSED'}
                          </span>
                        ) : (
                          <span className="text-[#24476b] tabular-nums">
                            {s.is_active ? 'Open' : 'Closed'} · {s.present_count} present
                          </span>
                        )}
                      </td>
                      {isStaff && (
                        <td className="py-3 px-6 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleToggleSession(s.id)}
                            className="text-xs font-semibold text-sky-700 hover:text-sky-900 underline underline-offset-4"
                          >
                            {s.is_active ? 'Close Session' : 'Reopen'}
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === 'reports' && (
        <div className="space-y-6">
          <div className="campus-surface rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print">
            <div className="flex items-center gap-1.5">
              {(['daily', 'weekly', 'monthly'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold capitalize whitespace-nowrap ${
                    period === p ? 'ice-btn-primary' : 'ice-btn-ghost'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleExport('excel')}
                className="ice-btn-primary px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> Export Excel (.xls)
              </button>
              <button
                type="button"
                onClick={() => handleExport('csv')}
                className="ice-btn-ghost px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" /> Export CSV
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="ice-btn-ghost px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5" /> Print / Save PDF
              </button>
            </div>
          </div>

          <div className="print-area campus-surface rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-sky-200/70 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-[#0b2545] capitalize">
                  {period} Attendance Report
                </h2>
                <p className="text-xs text-[#486581]">
                  Since {reportSummary?.cutoffDate || '—'} · Rate: {reportSummary?.percentage ?? 0}% ({reportSummary?.present ?? 0} Present, {reportSummary?.late ?? 0} Late, {reportSummary?.absent ?? 0} Absent)
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-[#486581] border-b border-sky-200/70 bg-sky-50/70">
                  <tr>
                    <th className="py-3 px-6 font-semibold">Date</th>
                    <th className="py-3 px-4 font-semibold">Subject</th>
                    <th className="py-3 px-4 font-semibold">Student</th>
                    <th className="py-3 px-4 font-semibold">ID</th>
                    <th className="py-3 px-4 font-semibold">Method</th>
                    <th className="py-3 px-6 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sky-100">
                  {reportRows.length ? (
                    reportRows.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2.5 px-6 font-mono text-xs text-[#335474] whitespace-nowrap">{r.session_date}</td>
                        <td className="py-2.5 px-4 text-xs font-medium text-[#0b2545]">{r.subject_code} · {r.topic}</td>
                        <td className="py-2.5 px-4 text-xs text-[#0b2545] font-medium whitespace-nowrap">{r.student_name}</td>
                        <td className="py-2.5 px-4 font-mono text-xs text-[#486581] whitespace-nowrap">{r.roll_number}</td>
                        <td className="py-2.5 px-4 text-xs text-[#486581] capitalize whitespace-nowrap">{r.method.replace('_', ' ')}</td>
                        <td className="py-2.5 px-6 text-xs font-semibold uppercase whitespace-nowrap">
                          <span className={r.status === 'present' ? 'text-emerald-700' : r.status === 'late' ? 'text-amber-700' : 'text-rose-700'}>
                            {r.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-xs text-[#5c7a99]">
                        No attendance entries recorded within this {period} window yet. Try switching to Monthly.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {isStaff && (
            <form onSubmit={handleOverride} className="campus-surface rounded-2xl p-6 space-y-4 no-print">
              <div className="flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-sky-600" />
                <h3 className="font-display text-base font-bold text-[#0b2545]">
                  Authorized Manual Attendance Correction
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <select value={ovSessionId} onChange={(e) => setOvSessionId(Number(e.target.value))} className="ice-input rounded-xl px-3 py-2 text-xs">
                  {data?.sessions.map((s) => (
                    <option key={s.id} value={s.id}>{s.subject_code} · {s.session_date}</option>
                  ))}
                </select>
                <select value={ovStudentId} onChange={(e) => setOvStudentId(Number(e.target.value))} className="ice-input rounded-xl px-3 py-2 text-xs">
                  {overrideStudents.map((st) => (
                    <option key={st.id} value={st.id}>{st.name} ({st.roll_number || 'STU'})</option>
                  ))}
                </select>
                <select value={ovStatus} onChange={(e) => setOvStatus(e.target.value as typeof ovStatus)} className="ice-input rounded-xl px-3 py-2 text-xs">
                  <option value="present">Present</option>
                  <option value="late">Late</option>
                  <option value="absent">Absent</option>
                </select>
                <input
                  required
                  minLength={4}
                  value={ovReason}
                  onChange={(e) => setOvReason(e.target.value)}
                  placeholder="Audit reason (required)"
                  className="ice-input rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <button type="submit" className="ice-btn-primary px-4 py-2 rounded-xl text-xs font-semibold">
                Save Correction &amp; Log Audit Entry
              </button>
            </form>
          )}
        </div>
      )}

      {/* Immutable Audit Log (Faculty & Admin only) */}
      {isStaff && data && data.auditLogs.length > 0 && tab === 'qr' && (
        <div className="campus-surface rounded-2xl p-6 no-print">
          <h2 className="font-display text-lg font-bold text-[#0b2545] mb-3">
            Attendance Security Audit Log
          </h2>
          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {data.auditLogs.map((log) => (
              <div key={log.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs py-2 border-b border-sky-100">
                <div>
                  <span className="font-mono font-semibold text-sky-700">{log.action}</span>
                  <span className="text-[#335474]"> · {log.actor_name} — {log.details}</span>
                </div>
                <span className="font-mono text-[#5c7a99] tabular-nums shrink-0">{log.created_at}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
