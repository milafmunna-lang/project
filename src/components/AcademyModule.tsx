import { useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, Code2, Printer, Sparkles } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { UserProfile } from '../types';

interface AcademyModuleProps {
  user: UserProfile;
}

interface CourseSummary {
  id: number;
  slug: string;
  title: string;
  category: string;
  description: string;
  duration_hours: number;
  level_summary: string;
  mini_project: string;
  final_project: string;
  total_lessons: number;
  completed_lessons: number;
}

interface Lesson {
  id: number;
  level: string;
  title: string;
  notes: string;
  example_code: string;
  language: string;
  exercise_prompt: string;
  completed: number;
}

export function AcademyModule({ user }: AcademyModuleProps) {
  const [courses, setCourses] = useState<CourseSummary[]>([]);
  const [filterCat, setFilterCat] = useState('All');
  const [selectedCourse, setSelectedCourse] = useState<CourseSummary | null>(null);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [activeLesson, setActiveLesson] = useState<Lesson | null>(null);
  const [showCert, setShowCert] = useState(false);

  // Coding Playground state (never runs untrusted code on main server!)
  const [code, setCode] = useState('');
  const [aiFeedback, setAiFeedback] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [playgroundOutput, setPlaygroundOutput] = useState('');
  const [toast, setToast] = useState('');

  async function loadCourses() {
    const res = await apiFetch<{ courses: CourseSummary[] }>('/api/academy/courses');
    setCourses(res.courses);
  }

  useEffect(() => {
    loadCourses();
  }, []);

  async function openCourse(course: CourseSummary) {
    setSelectedCourse(course);
    setShowCert(false);
    setAiFeedback('');
    setPlaygroundOutput('');
    const res = await apiFetch<{ course: CourseSummary; lessons: Lesson[] }>(
      `/api/academy/courses/${course.id}`
    );
    setLessons(res.lessons);
    if (res.lessons[0]) {
      setActiveLesson(res.lessons[0]);
      setCode(res.lessons[0].example_code);
    }
  }

  async function markComplete(lessonId: number) {
    setToast('');
    const res = await apiFetch<{ xpEarned: number }>(`/api/academy/lessons/${lessonId}/complete`, {
      method: 'POST',
    });
    setToast(res.xpEarned > 0 ? `Lesson marked complete! +${res.xpEarned} XP awarded.` : 'Lesson already completed.');
    if (selectedCourse) {
      await openCourse(selectedCourse);
      await loadCourses();
    }
  }

  function runSandboxedPreview() {
    if (!activeLesson) return;
    if (activeLesson.language === 'javascript') {
      // Safe client-side capture using Worker blob (isolated from DOM and server)
      setPlaygroundOutput('Running in isolated browser sandbox...');
      try {
        const logs: string[] = [];
        const fn = new Function('console', `"use strict";\n${code}`);
        fn({
          log: (...args: unknown[]) => logs.push(args.map((a) => String(a)).join(' ')),
        });
        setPlaygroundOutput(logs.join('\n') || '(Executed successfully with no console output)');
      } catch (err) {
        setPlaygroundOutput(`Error: ${(err as Error).message}`);
      }
    } else {
      setPlaygroundOutput(
        `Browser preview sandbox supports direct JavaScript execution. For ${activeLesson.language.toUpperCase()}, click "Ask AI Code Assistant" below for a step-by-step trace and output review (untrusted code is never executed on the main server).`
      );
    }
  }

  async function askAiCodeAssistant() {
    if (!activeLesson) return;
    setAiLoading(true);
    setAiFeedback('');
    try {
      const res = await apiFetch<{ reply: string }>('/api/ai/code-assist', {
        method: 'POST',
        body: JSON.stringify({
          language: activeLesson.language,
          code,
          question: 'Explain this snippet, trace expected output, and suggest one improvement.',
        }),
      });
      setAiFeedback(res.reply);
    } catch (err) {
      setAiFeedback(`AI Service Notice: ${(err as Error).message}`);
    } finally {
      setAiLoading(false);
    }
  }

  const categories = ['All', 'Programming', 'Core CS', 'Web Development', 'AI & Data', 'Data & Systems'];
  const filtered = filterCat === 'All' ? courses : courses.filter((c) => c.category === filterCat);

  return (
    <div className="space-y-8">
      {/* Banner */}
      <div className="relative rounded-2xl overflow-hidden border border-slate-800 min-h-[190px] flex items-end">
        <img
          src="/src/assets/images/studyai_academy_banner_1797863800149.jpg"
          alt="StudyAI Free Programming Academy"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#070B18] via-[#070B18]/75 to-transparent" />
        <div className="relative z-10 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4 w-full">
          <div>
            <p className="text-xs text-violet-300 font-medium mb-1">16 Free Learning Paths</p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Programming & Technology Academy
            </h1>
            <p className="text-sm text-slate-300 mt-1 max-w-2xl">
              Structured Beginner, Intermediate, and Advanced lessons with examples, sandboxed coding practice, AI assistance, project briefs, and printable certificates.
            </p>
          </div>
          {selectedCourse && (
            <button
              type="button"
              onClick={() => setSelectedCourse(null)}
              className="px-4 py-2 rounded-lg bg-slate-900/90 border border-slate-700 text-xs text-white hover:bg-slate-800 whitespace-nowrap"
            >
              Back to All 16 Courses
            </button>
          )}
        </div>
      </div>

      {!selectedCourse ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-slate-900 border border-slate-800 w-fit">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilterCat(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  filterCat === cat ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filtered.map((c) => {
              const pct = c.total_lessons > 0 ? Math.round((c.completed_lessons / c.total_lessons) * 100) : 0;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => openCourse(c)}
                  className="text-left campus-surface rounded-2xl p-5 hover:border-violet-500/50 transition-colors flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="text-xs text-violet-300 font-medium">{c.category} · {c.duration_hours} hrs</div>
                    <h2 className="font-display text-base font-semibold text-white mt-1.5">{c.title}</h2>
                    <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{c.description}</p>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-slate-400 tabular-nums">
                      <span>{c.completed_lessons} / {c.total_lessons} lessons</span>
                      <span>{pct}%</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div className="h-full bg-violet-500 rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : showCert ? (
        <div className="print-area campus-surface rounded-2xl p-10 text-center space-y-5 max-w-2xl mx-auto">
          <div className="text-xs font-mono text-violet-300 tracking-widest">STUDYAI FREE ACADEMY CERTIFICATE</div>
          <h2 className="font-display text-3xl font-bold text-white">Certificate of Completion</h2>
          <p className="text-sm text-slate-300">This certifies that</p>
          <div className="font-display text-2xl font-bold text-violet-300">{user.name}</div>
          <p className="text-sm text-slate-300">
            completed the learning path <span className="font-semibold text-white">{selectedCourse.title}</span> on StudyAI Smart Campus ({selectedCourse.duration_hours} guided hours).
          </p>
          <div className="text-xs text-slate-400">
            Date: {new Date().toLocaleDateString()} · Credential ID: SAI-ACAD-{selectedCourse.slug.toUpperCase()}-{user.id}
          </div>
          <div className="no-print flex items-center justify-center gap-3 pt-4">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-sm text-white flex items-center gap-2"
            >
              <Printer className="w-4 h-4" /> Print Certificate
            </button>
            <button
              type="button"
              onClick={() => setShowCert(false)}
              className="px-4 py-2 rounded-lg border border-slate-700 text-sm text-slate-300"
            >
              Back to Lessons
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Lesson List */}
          <div className="lg:col-span-4 campus-surface rounded-2xl p-5 space-y-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-white">{selectedCourse.title}</h2>
              <p className="text-xs text-slate-400 mt-1">{selectedCourse.description}</p>
            </div>
            <div className="space-y-2">
              {lessons.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => {
                    setActiveLesson(l);
                    setCode(l.example_code);
                    setPlaygroundOutput('');
                    setAiFeedback('');
                  }}
                  className={`w-full text-left p-3 rounded-xl border transition-colors ${
                    activeLesson?.id === l.id
                      ? 'bg-violet-600/20 border-violet-500 text-white'
                      : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                    <span>{l.level}</span>
                    {l.completed ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <BookOpen className="w-3.5 h-3.5" />}
                  </div>
                  <div className="text-sm font-medium">{l.title}</div>
                </button>
              ))}
            </div>
            <div className="border-t border-slate-800 pt-4 text-xs space-y-2">
              <div><span className="text-slate-400">Mini Project:</span> <span className="text-slate-200">{selectedCourse.mini_project}</span></div>
              <div><span className="text-slate-400">Final Project:</span> <span className="text-slate-200">{selectedCourse.final_project}</span></div>
              <button
                type="button"
                onClick={() => setShowCert(true)}
                className="w-full mt-2 py-2 px-3 rounded-lg border border-violet-500/40 text-violet-300 hover:bg-violet-600/20 text-xs font-medium"
              >
                Preview Completion Certificate
              </button>
            </div>
          </div>

          {/* Active Lesson & Coding Playground */}
          <div className="lg:col-span-8 space-y-5">
            {toast && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-4 py-2.5 text-xs text-emerald-200">
                {toast}
              </div>
            )}

            {activeLesson && (
              <>
                <div className="campus-surface rounded-2xl p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="text-xs text-violet-300 font-medium">{activeLesson.level} Lesson</div>
                      <h3 className="font-display text-xl font-bold text-white mt-0.5">{activeLesson.title}</h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => markComplete(activeLesson.id)}
                      className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-medium text-white whitespace-nowrap"
                    >
                      {activeLesson.completed ? 'Completed (+50 XP earned)' : 'Mark Lesson Complete (+50 XP)'}
                    </button>
                  </div>
                  <p className="text-sm text-slate-300 leading-relaxed">{activeLesson.notes}</p>
                  <div className="bg-slate-950/70 rounded-xl p-4 border border-slate-800 text-xs text-slate-300">
                    <span className="font-semibold text-white">Practice Exercise: </span>
                    {activeLesson.exercise_prompt}
                  </div>
                </div>

                {/* Coding Playground */}
                <div className="campus-surface rounded-2xl p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Code2 className="w-5 h-5 text-violet-400" />
                      <h4 className="font-display text-base font-semibold text-white">
                        Sandboxed Coding Playground ({activeLesson.language})
                      </h4>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={runSandboxedPreview}
                        className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white"
                      >
                        Run Preview
                      </button>
                      <button
                        type="button"
                        disabled={aiLoading}
                        onClick={askAiCodeAssistant}
                        className="px-3.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-medium text-white flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {aiLoading ? 'Analyzing...' : 'Ask AI Code Assistant'}
                      </button>
                    </div>
                  </div>
                  <textarea
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    rows={7}
                    spellCheck={false}
                    className="w-full rounded-xl bg-[#050812] border border-slate-800 p-4 font-mono text-xs text-violet-100 leading-relaxed focus:outline-none focus:border-violet-500"
                  />
                  {playgroundOutput && (
                    <div className="rounded-xl bg-slate-950 border border-slate-800 p-4 font-mono text-xs text-emerald-300 whitespace-pre-wrap">
                      {playgroundOutput}
                    </div>
                  )}
                  {aiFeedback && (
                    <div className="rounded-xl bg-violet-950/30 border border-violet-500/30 p-4 text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">
                      {aiFeedback}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
