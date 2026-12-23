import { useEffect, useMemo, useState } from 'react';
import {
  Video,
  QrCode,
  IdCard,
  Award,
  BookOpen,
  Users,
  GraduationCap,
  ShieldCheck,
  ArrowRight,
  Calendar,
  Clock,
  Megaphone,
  ScanFace,
} from 'lucide-react';
import { apiFetch, getInitials } from '../lib/api';
import type { NavSection, UserProfile } from '../types';
import { ChartCanvas } from './ChartCanvas';
import type { ChartConfiguration } from 'chart.js';

interface DashboardHomeProps {
  user: UserProfile;
  onNavigate: (section: NavSection) => void;
}

interface DashboardPayload {
  metrics: {
    attendancePct: number;
    overallCampusPct: number;
    attended: number;
    conducted: number;
    unreadNotifications: number;
    lessonsCompleted: number;
    totalLessons: number;
    cgpa: number | null;
    activeLiveSessions: number;
    totalStudents: number;
    totalTeachers: number;
    activeCourses: number;
    totalRecordings: number;
    enrolledBiometrics: number;
    unresolvedDoubtsCount: number;
    myFaceEnrolled: boolean;
    attendanceStats: { present: number; late: number; absent: number };
  };
  topStudents: Array<{
    id: number;
    name: string;
    branch: string;
    xp: number;
    level: number;
    avatar_url?: string | null;
    is_demo: number;
  }>;
  announcements: Array<{
    id: number;
    title: string;
    body: string;
    author_name: string;
    created_at: string;
  }>;
  liveSessions: Array<{
    id: number;
    subject_code: string;
    topic: string;
    room: string;
    faculty_name: string;
  }>;
  upcomingClasses: Array<{
    id: number;
    subject_code: string;
    title: string;
    faculty_name: string;
    scheduled_date: string;
    start_time: string;
    duration_min: number;
    status: string;
    participant_count: number;
  }>;
  learningProgress: Array<{
    id: number;
    title: string;
    category: string;
    total_lessons: number;
    done_lessons: number;
  }>;
}

export function DashboardHome({ user, onNavigate }: DashboardHomeProps) {
  const [data, setData] = useState<DashboardPayload | null>(null);

  useEffect(() => {
    apiFetch<DashboardPayload>('/api/dashboard/overview').then(setData).catch(() => {});
  }, []);

  const attChartConfig = useMemo<ChartConfiguration>(() => {
    const stats = data?.metrics.attendanceStats || { present: 0, late: 0, absent: 0 };
    return {
      type: 'doughnut',
      data: {
        labels: ['Present', 'Late', 'Absent'],
        datasets: [
          {
            data: [stats.present || 1, stats.late, stats.absent],
            backgroundColor: ['#0284c7', '#22d3ee', '#fb7185'],
            borderWidth: 0,
            hoverOffset: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '66%',
        plugins: {
          legend: {
            position: 'bottom',
            labels: { color: '#e0f2fe', font: { size: 12 }, boxWidth: 12, padding: 14 },
          },
        },
      },
    };
  }, [data]);

  const roleTitle =
    user.role === 'admin'
      ? 'Admin Command Dashboard'
      : user.role === 'faculty'
        ? 'Faculty Teaching Dashboard'
        : 'Student Learning Dashboard';

  const kpis =
    user.role === 'admin'
      ? [
          { label: 'Total Students', value: data?.metrics.totalStudents ?? 0, sub: 'Registered campus accounts', icon: GraduationCap },
          { label: 'Total Teachers', value: data?.metrics.totalTeachers ?? 0, sub: 'Active faculty mentors', icon: Users },
          { label: 'Active Courses', value: data?.metrics.activeCourses ?? 0, sub: `${data?.metrics.totalRecordings ?? 0} recorded lectures`, icon: BookOpen },
          { label: 'Campus Attendance', value: `${data?.metrics.overallCampusPct ?? 0}%`, sub: `${data?.metrics.enrolledBiometrics ?? 0} encrypted face opt-ins`, icon: ShieldCheck },
        ]
      : user.role === 'faculty'
        ? [
            { label: 'Total Students', value: data?.metrics.totalStudents ?? 0, sub: 'Enrolled across subjects', icon: GraduationCap },
            { label: 'Active Courses', value: data?.metrics.activeCourses ?? 0, sub: `${data?.metrics.totalRecordings ?? 0} lecture recordings`, icon: BookOpen },
            { label: 'Open Doubts', value: data?.metrics.unresolvedDoubtsCount ?? 0, sub: 'Waiting for clarification', icon: Megaphone },
            { label: 'Attendance Rate', value: `${data?.metrics.overallCampusPct ?? 0}%`, sub: `${data?.metrics.activeLiveSessions ?? 0} live QR sessions open`, icon: QrCode },
          ]
        : [
            { label: 'My Attendance', value: `${data?.metrics.attendancePct ?? 0}%`, sub: `${data?.metrics.attended ?? 0} / ${data?.metrics.conducted ?? 0} sessions`, icon: QrCode },
            { label: 'Active Courses', value: data?.metrics.activeCourses ?? 0, sub: `${data?.metrics.lessonsCompleted ?? 0} lessons completed`, icon: BookOpen },
            { label: 'Official CGPA', value: data?.metrics.cgpa ? data.metrics.cgpa.toFixed(2) : '—', sub: 'Published university record', icon: Award },
            { label: 'XP & Level', value: `${user.xp} XP`, sub: `Level ${user.level} · ${user.coins} coins`, icon: GraduationCap },
          ];

  return (
    <div className="space-y-7">
      {/* Luminous Ice Blue Glass Hero */}
      <div className="campus-surface rounded-3xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative overflow-hidden">
        <div className="absolute -right-12 -top-12 w-56 h-56 rounded-full bg-cyan-300/25 blur-3xl pointer-events-none" />
        <div className="relative z-10 max-w-2xl">
          <div className="text-xs font-semibold text-sky-700 uppercase tracking-wide mb-1.5">
            {roleTitle} · {user.college_name || 'StudyAI Smart Campus'}
          </div>
          <h1 className="font-display text-2xl sm:text-4xl font-bold text-[#0b2545] leading-tight">
            Welcome back, {user.name}
          </h1>
          <p className="text-sm text-[#335474] mt-2 leading-relaxed">
            {user.department || 'Smart Campus'}
            {user.branch ? ` · ${user.branch}` : ''}
            {user.roll_number ? ` · ID ${user.roll_number}` : ''}
          </p>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('video-classes')}
            className="ice-btn-primary px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2 whitespace-nowrap"
          >
            <Video className="w-4 h-4" /> Online Classes
          </button>
          <button
            type="button"
            onClick={() => onNavigate('attendance')}
            className="ice-btn-ghost px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2 whitespace-nowrap"
          >
            <ScanFace className="w-4 h-4 text-sky-600" /> Attendance
          </button>
          <button
            type="button"
            onClick={() => onNavigate('digital-id')}
            className="ice-btn-ghost px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2 whitespace-nowrap"
          >
            <IdCard className="w-4 h-4 text-cyan-600" /> 3D ID
          </button>
        </div>
      </div>

      {/* Role-Specific KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="campus-surface ice-card-hover rounded-2xl p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#486581]">{k.label}</span>
                <div className="w-8 h-8 rounded-lg bg-sky-100/90 border border-sky-200 flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4 text-sky-700" />
                </div>
              </div>
              <div className="font-display text-2xl sm:text-3xl font-bold text-[#0b2545] mt-2 tabular-nums">
                {k.value}
              </div>
              <div className="text-xs text-[#5c7a99] mt-1">{k.sub}</div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Upcoming Online Classes + Announcements */}
        <div className="lg:col-span-7 space-y-6">
          <div className="campus-surface rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-[#0b2545] flex items-center gap-2">
                <Video className="w-5 h-5 text-sky-600" /> Upcoming Online Classes
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('video-classes')}
                className="text-xs font-semibold text-sky-700 hover:underline underline-offset-4 whitespace-nowrap"
              >
                View all classes
              </button>
            </div>
            <div className="space-y-3">
              {data?.upcomingClasses.length ? (
                data.upcomingClasses.map((vc) => (
                  <div
                    key={vc.id}
                    className="rounded-xl bg-white/75 border border-sky-200/75 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-sky-700">{vc.subject_code}</span>
                        <span className={vc.status === 'live' ? 'text-cyan-700 font-semibold' : 'text-[#5c7a99]'}>
                          {vc.status === 'live' ? 'Live Now' : 'Scheduled'}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-[#0b2545] mt-0.5 truncate">{vc.title}</div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[#486581] mt-1">
                        <span className="inline-flex items-center gap-1"><Calendar className="w-3 h-3" /> {vc.scheduled_date}</span>
                        <span className="inline-flex items-center gap-1 tabular-nums"><Clock className="w-3 h-3" /> {vc.start_time} · {vc.duration_min}m</span>
                        <span>{vc.faculty_name}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('video-classes')}
                      className="ice-btn-primary px-4 py-2 rounded-xl text-xs font-semibold shrink-0 whitespace-nowrap"
                    >
                      {vc.status === 'live' ? 'Join Class' : 'Open Room'}
                    </button>
                  </div>
                ))
              ) : (
                <p className="text-xs text-[#5c7a99]">No upcoming online classes scheduled right now.</p>
              )}
            </div>
          </div>

          {/* Learning Progress */}
          <div className="campus-surface rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-[#0b2545] flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-cyan-600" /> Learning Progress
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('academy')}
                className="text-xs font-semibold text-sky-700 hover:underline underline-offset-4 whitespace-nowrap"
              >
                Open Academy
              </button>
            </div>
            <div className="space-y-3.5">
              {data?.learningProgress.map((c) => {
                const pct = c.total_lessons > 0 ? Math.round((c.done_lessons / c.total_lessons) * 100) : 0;
                return (
                  <div key={c.id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#0b2545]">{c.title}</span>
                      <span className="font-mono text-sky-700 tabular-nums">
                        {c.done_lessons}/{c.total_lessons} · {pct}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-sky-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-sky-500 to-cyan-400 transition-all duration-500"
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Recent Announcements */}
          <div className="campus-surface rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-[#0b2545] flex items-center gap-2">
              <Megaphone className="w-5 h-5 text-sky-600" /> Recent Announcements
            </h2>
            <div className="divide-y divide-sky-100">
              {data?.announcements.map((a) => (
                <div key={a.id} className="py-3.5 first:pt-0 last:pb-0">
                  <div className="text-sm font-bold text-[#0b2545]">{a.title}</div>
                  <p className="text-xs text-[#335474] mt-1 leading-relaxed">{a.body}</p>
                  <div className="text-xs text-[#5c7a99] mt-1.5">Posted by {a.author_name}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Attendance Statistics + Top Performers + Quick Portals */}
        <div className="lg:col-span-5 space-y-6">
          <div className="campus-surface rounded-2xl p-6">
            <h2 className="font-display text-lg font-bold text-[#0b2545] mb-1">
              Attendance Statistics
            </h2>
            <p className="text-xs text-[#486581] mb-4">
              Campus-wide present, late, and absent distribution.
            </p>
            <ChartCanvas config={attChartConfig} heightClass="h-56" ariaLabel="Attendance breakdown doughnut chart" />
          </div>

          <div className="campus-surface rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#0b2545] flex items-center gap-2">
                <Award className="w-5 h-5 text-amber-500" /> Top Performers
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('leaderboard')}
                className="text-xs font-semibold text-sky-700 hover:underline underline-offset-4"
              >
                3D Podium
              </button>
            </div>
            <div className="space-y-2.5">
              {data?.topStudents.map((s, idx) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-3 py-2 border-b border-sky-100 last:border-0"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-xs font-bold text-sky-700 w-5">#{idx + 1}</span>
                    {s.avatar_url ? (
                      <img src={s.avatar_url} alt={s.name} referrerPolicy="no-referrer" className="w-8 h-8 rounded-lg object-cover border border-white" />
                    ) : (
                      <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-sky-100 to-cyan-100 border border-sky-200 flex items-center justify-center text-xs font-bold text-sky-800">
                        {getInitials(s.name)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0b2545] truncate">{s.name}</div>
                      <div className="text-xs text-[#486581] truncate">{s.branch}</div>
                    </div>
                  </div>
                  <div className="text-xs font-mono font-semibold text-sky-700 tabular-nums shrink-0">
                    {s.xp} XP
                  </div>
                </div>
              ))}
            </div>
          </div>

          {(user.role === 'admin' || user.role === 'faculty') && (
            <div className="campus-surface rounded-2xl p-6 space-y-2.5">
              <h2 className="font-display text-base font-bold text-[#0b2545]">Quick Governance Actions</h2>
              <button
                type="button"
                onClick={() => onNavigate('faculty-portal')}
                className="w-full text-left flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-white/75 hover:bg-sky-50 border border-sky-200/70 text-xs font-semibold text-[#0b2545]"
              >
                <span>Open Faculty Portal (QR, Marks &amp; Doubts)</span>
                <ArrowRight className="w-3.5 h-3.5 text-sky-600" />
              </button>
              {user.role === 'admin' && (
                <button
                  type="button"
                  onClick={() => onNavigate('admin-portal')}
                  className="w-full text-left flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-white/75 hover:bg-sky-50 border border-sky-200/70 text-xs font-semibold text-[#0b2545]"
                >
                  <span>Open Admin Portal (Users, Results &amp; Biometrics)</span>
                  <ArrowRight className="w-3.5 h-3.5 text-sky-600" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="w-full text-left flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-white/75 hover:bg-sky-50 border border-sky-200/70 text-xs font-semibold text-[#0b2545]"
              >
                <span>Export Daily / Weekly / Monthly Attendance</span>
                <ArrowRight className="w-3.5 h-3.5 text-sky-600" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
