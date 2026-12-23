import { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../lib/api';
import { ChartCanvas } from './ChartCanvas';
import type { ChartConfiguration } from 'chart.js';

interface SubjectResult {
  id: number;
  subject_code: string;
  subject_name: string;
  internal_marks: number;
  external_marks: number;
  max_marks: number;
  grade: string;
  grade_points: number;
  credits: number;
  pass_status: string;
  source_type: string;
  is_demo: number;
}

interface SemesterBlock {
  semester: number;
  credits: number;
  sgpa: number;
  subjects: SubjectResult[];
}

interface AssignmentMark {
  id: number;
  subject_code: string;
  subject_name: string;
  title: string;
  category: string;
  marks_obtained: number;
  max_marks: number;
  source_type: string;
}

export function ResultsModule() {
  const [data, setData] = useState<{
    cgpa: number;
    totalCredits: number;
    backlogs: number;
    semesters: SemesterBlock[];
    assignments: AssignmentMark[];
  } | null>(null);
  const [activeSem, setActiveSem] = useState<number>(1);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<NonNullable<typeof data>>('/api/academics/results')
      .then((res) => {
        setData(res);
        if (res.semesters.length > 0) {
          setActiveSem(res.semesters[res.semesters.length - 1].semester);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const currentSem = data?.semesters.find((s) => s.semester === activeSem);

  const sgpaChartConfig = useMemo<ChartConfiguration>(() => {
    const sems = data?.semesters || [];
    return {
      type: 'line',
      data: {
        labels: sems.map((s) => `Sem ${s.semester}`),
        datasets: [
          {
            label: 'SGPA',
            data: sems.map((s) => s.sgpa),
            borderColor: '#8B5CF6',
            backgroundColor: 'rgba(139,92,246,0.18)',
            fill: true,
            tension: 0.35,
            pointRadius: 5,
            pointBackgroundColor: '#C4B5FD',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: {
            min: 5,
            max: 10,
            grid: { color: 'rgba(148,163,184,0.12)' },
            ticks: { color: '#94A3B8' },
          },
          x: {
            grid: { display: false },
            ticks: { color: '#CBD5E1' },
          },
        },
        plugins: { legend: { display: false } },
      },
    };
  }, [data]);

  if (loading) {
    return <div className="text-sm text-slate-400 py-12">Loading semester academic records...</div>;
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Semester Results & Academic Performance
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Clear distinction between official university results, faculty-entered internal marks, and pending assessments.
          </p>
        </div>
        <span className="text-xs text-amber-300">
          Provenance Verified · Sample records labeled DEMO DATA
        </span>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="campus-surface rounded-xl p-5">
          <div className="text-xs text-slate-400">Cumulative GPA (CGPA)</div>
          <div className="font-display text-2xl font-bold text-white mt-1 tabular-nums">
            {data?.cgpa ? data.cgpa.toFixed(2) : '—'}
          </div>
          <div className="text-xs text-slate-400 mt-1">Published semesters</div>
        </div>
        <div className="campus-surface rounded-xl p-5">
          <div className="text-xs text-slate-400">Total Credits Earned</div>
          <div className="font-display text-2xl font-bold text-white mt-1 tabular-nums">
            {data?.totalCredits ?? 0}
          </div>
          <div className="text-xs text-slate-400 mt-1">Official credits</div>
        </div>
        <div className="campus-surface rounded-xl p-5">
          <div className="text-xs text-slate-400">Active Backlogs</div>
          <div className="font-display text-2xl font-bold text-emerald-300 mt-1 tabular-nums">
            {data?.backlogs ?? 0}
          </div>
          <div className="text-xs text-slate-400 mt-1">All completed passed</div>
        </div>
        <div className="campus-surface rounded-xl p-5">
          <div className="text-xs text-slate-400">Current View SGPA</div>
          <div className="font-display text-2xl font-bold text-violet-300 mt-1 tabular-nums">
            {currentSem ? currentSem.sgpa.toFixed(2) : '—'}
          </div>
          <div className="text-xs text-slate-400 mt-1">Semester {activeSem}</div>
        </div>
      </div>

      {/* Semester Tabs (1–8) */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-slate-900/90 border border-slate-800 w-fit">
        {[1, 2, 3, 4, 5, 6, 7, 8].map((sem) => {
          const exists = data?.semesters.some((s) => s.semester === sem);
          return (
            <button
              key={sem}
              type="button"
              onClick={() => setActiveSem(sem)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                activeSem === sem
                  ? 'bg-violet-600 text-white'
                  : exists
                    ? 'text-slate-300 hover:text-white'
                    : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              Sem {sem}
            </button>
          );
        })}
      </div>

      {/* Subject Results Table */}
      <div className="campus-surface rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold text-white">
            Semester {activeSem} Subject Breakdown
          </h2>
          {currentSem && (
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {currentSem.credits} Credits · SGPA {currentSem.sgpa.toFixed(2)}
            </span>
          )}
        </div>
        {currentSem ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-slate-400 border-b border-slate-800 bg-slate-950/50">
                <tr>
                  <th className="py-3 px-6 font-medium">Code</th>
                  <th className="py-3 px-4 font-medium">Subject</th>
                  <th className="py-3 px-4 font-medium text-right">Internal</th>
                  <th className="py-3 px-4 font-medium text-right">External</th>
                  <th className="py-3 px-4 font-medium text-right">Total</th>
                  <th className="py-3 px-4 font-medium text-center">Grade</th>
                  <th className="py-3 px-4 font-medium text-center">Credits</th>
                  <th className="py-3 px-6 font-medium">Result Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {currentSem.subjects.map((r) => {
                  const total = r.internal_marks + r.external_marks;
                  return (
                    <tr key={r.id} className="hover:bg-slate-800/30">
                      <td className="py-3 px-6 font-mono text-white text-xs">{r.subject_code}</td>
                      <td className="py-3 px-4 text-slate-200">{r.subject_name}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300">{r.internal_marks}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300">
                        {r.source_type === 'official_university' ? r.external_marks : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-white font-medium">
                        {r.source_type === 'official_university' ? `${total} / ${r.max_marks}` : `${r.internal_marks} (Int.)`}
                      </td>
                      <td className="py-3 px-4 text-center font-mono text-violet-300 font-semibold">{r.grade}</td>
                      <td className="py-3 px-4 text-center font-mono tabular-nums text-slate-300">{r.credits}</td>
                      <td className="py-3 px-6 text-xs text-slate-400">
                        {r.source_type === 'official_university'
                          ? 'Official University'
                          : r.source_type === 'faculty_internal'
                            ? 'Faculty Internal'
                            : 'Pending'}
                        {r.is_demo ? ' · DEMO' : ''}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-10 text-center text-sm text-slate-400">
            No results published for Semester {activeSem} yet. Official records will appear automatically once released by your university or uploaded by an administrator.
          </div>
        )}
      </div>

      {/* SGPA Chart & Assignment Marks */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-6 campus-surface rounded-2xl p-6">
          <h2 className="font-display text-lg font-semibold text-white mb-1">
            SGPA Progression
          </h2>
          <p className="text-xs text-slate-400 mb-4">Academic performance trajectory across semesters.</p>
          <ChartCanvas config={sgpaChartConfig} heightClass="h-60" ariaLabel="SGPA progression line chart" />
        </div>

        <div className="lg:col-span-6 campus-surface rounded-2xl p-6">
          <h2 className="font-display text-lg font-semibold text-white mb-1">
            Assignments & Internal Marks
          </h2>
          <p className="text-xs text-slate-400 mb-4">Faculty-recorded quizzes, labs, and mid-semester evaluations.</p>
          <div className="divide-y divide-slate-800/80">
            {data?.assignments.map((a) => (
              <div key={a.id} className="py-3 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-white truncate">{a.title}</div>
                  <div className="text-xs text-slate-400 mt-0.5 capitalize">
                    {a.subject_code} · {a.category.replace('_', ' ')}
                  </div>
                </div>
                <div className="text-sm font-mono text-violet-300 font-semibold tabular-nums shrink-0">
                  {a.marks_obtained} / {a.max_marks}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
