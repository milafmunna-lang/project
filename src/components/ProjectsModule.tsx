import { useEffect, useState } from 'react';
import { FolderKanban, Sparkles, Plus } from 'lucide-react';
import { apiFetch } from '../lib/api';

const PROJECT_CATEGORIES = [
  'Artificial Intelligence',
  'Machine Learning',
  'Web Development',
  'IoT',
  'Data Science',
  'Deep Learning',
  'Cybersecurity',
  'Mobile Applications',
];

interface Project {
  id: number;
  title: string;
  category: string;
  description: string;
  tech_stack: string;
  leader_name: string;
  progress: number;
  deadline?: string;
  members: Array<{ id: number; name: string; role_label: string }>;
  tasks: Array<{ id: number; title: string; assignee_name?: string; deadline?: string; status: 'pending' | 'in_progress' | 'done' }>;
}

export function ProjectsModule() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(PROJECT_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [techStack, setTechStack] = useState('');
  const [deadline, setDeadline] = useState('');
  const [taskDrafts, setTaskDrafts] = useState<Record<number, string>>({});

  // AI idea assistant
  const [ideas, setIdeas] = useState<Array<{ title: string; summary: string; techStack: string }>>([]);
  const [ideaLoading, setIdeaLoading] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    const res = await apiFetch<{ projects: Project[] }>('/api/projects');
    setProjects(res.projects);
  }

  useEffect(() => {
    load();
  }, []);

  async function createProject(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/api/projects', {
      method: 'POST',
      body: JSON.stringify({ title, category, description, techStack, deadline }),
    });
    setTitle('');
    setDescription('');
    setTechStack('');
    setDeadline('');
    await load();
  }

  async function addTask(pid: number) {
    const text = (taskDrafts[pid] || '').trim();
    if (!text) return;
    await apiFetch(`/api/projects/${pid}/tasks`, {
      method: 'POST',
      body: JSON.stringify({ title: text }),
    });
    setTaskDrafts((p) => ({ ...p, [pid]: '' }));
    await load();
  }

  async function cycleTask(taskId: number, status: 'pending' | 'in_progress' | 'done') {
    const next = status === 'pending' ? 'in_progress' : status === 'in_progress' ? 'done' : 'pending';
    await apiFetch(`/api/projects/tasks/${taskId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: next }),
    });
    await load();
  }

  async function fetchAiIdeas() {
    setIdeaLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ ideas: typeof ideas }>('/api/ai/project-ideas', {
        method: 'POST',
        body: JSON.stringify({ category, skillLevel: 'Intermediate' }),
      });
      setIdeas(res.ideas);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setIdeaLoading(false);
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
          AI Group Project Collaboration Hub
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Build team projects across 8 technical tracks, manage tasks and deadlines, and generate AI stack suggestions.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-950/40 px-4 py-3 text-xs text-red-200">{error}</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Create + AI Ideas */}
        <div className="lg:col-span-4 space-y-5">
          <form onSubmit={createProject} className="campus-surface rounded-2xl p-6 space-y-3.5">
            <h2 className="font-display text-lg font-semibold text-white">Create Team Project</h2>
            <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Project title" className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white" />
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white">
              {PROJECT_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
            <textarea required rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Goals and scope" className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white" />
            <input required value={techStack} onChange={(e) => setTechStack(e.target.value)} placeholder="Tech stack (e.g. Python, SQL, React)" className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white" />
            <input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white" />
            <button type="submit" className="w-full py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-sm font-medium text-white">
              Create Project
            </button>
          </form>

          <div className="campus-surface rounded-2xl p-6 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-semibold text-white">AI Project Assistant</h3>
              <button
                type="button"
                disabled={ideaLoading}
                onClick={fetchAiIdeas}
                className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs text-white flex items-center gap-1 disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {ideaLoading ? 'Thinking...' : 'Suggest Ideas'}
              </button>
            </div>
            <p className="text-xs text-slate-400">Generates 3 project ideas and free tech stacks for {category}.</p>
            {ideas.map((idea, i) => (
              <div key={i} className="rounded-xl bg-slate-950/60 border border-slate-800 p-3 space-y-1">
                <div className="text-xs font-semibold text-white">{idea.title}</div>
                <p className="text-xs text-slate-400">{idea.summary}</p>
                <div className="text-xs text-violet-300 font-mono">{idea.techStack}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Project Cards */}
        <div className="lg:col-span-8 space-y-5">
          {projects.map((p) => (
            <div key={p.id} className="campus-surface rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-xs text-violet-300 font-medium">{p.category} · Lead: {p.leader_name}</div>
                  <h3 className="font-display text-xl font-bold text-white mt-0.5 flex items-center gap-2">
                    <FolderKanban className="w-5 h-5 text-violet-400" /> {p.title}
                  </h3>
                </div>
                <div className="text-right">
                  <div className="font-mono text-sm font-bold text-white tabular-nums">{p.progress}%</div>
                  <div className="text-xs text-slate-400">{p.deadline ? `Due ${p.deadline}` : 'No deadline'}</div>
                </div>
              </div>
              <p className="text-sm text-slate-300">{p.description}</p>
              <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div className="h-full bg-violet-500 rounded-full transition-all" style={{ width: `${p.progress}%` }} />
              </div>
              <div className="text-xs text-slate-400">
                Stack: <span className="text-slate-200 font-mono">{p.tech_stack}</span> · Team: {p.members.map((m) => `${m.name} (${m.role_label})`).join(', ')}
              </div>

              <div className="border-t border-slate-800 pt-4 space-y-2">
                {p.tasks.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => cycleTask(t.id, t.status)}
                    className="w-full text-left flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-slate-950/60 border border-slate-800 hover:border-violet-500/40 text-xs"
                  >
                    <span className={t.status === 'done' ? 'line-through text-slate-500' : 'text-slate-200'}>{t.title}</span>
                    <span className={`font-mono uppercase shrink-0 ${t.status === 'done' ? 'text-emerald-300' : t.status === 'in_progress' ? 'text-violet-300' : 'text-slate-400'}`}>
                      {t.status.replace('_', ' ')}
                    </span>
                  </button>
                ))}
                <div className="flex gap-2 pt-1">
                  <input
                    value={taskDrafts[p.id] || ''}
                    onChange={(e) => setTaskDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))}
                    placeholder="Add team task..."
                    className="flex-1 rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => addTask(p.id)}
                    className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Task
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
