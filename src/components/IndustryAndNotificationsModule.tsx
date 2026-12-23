import { useEffect, useState } from 'react';
import { Building2, Briefcase, Bell, Check, Shield } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { UserProfile } from '../types';

export function IndustryModule({
  user,
  onUserUpdated,
}: {
  user: UserProfile;
  onUserUpdated: (user: UserProfile) => void;
}) {
  const [orgs, setOrgs] = useState<Array<{ id: number; name: string; type: string; sector: string; location: string; description: string; verification_status: string }>>([]);
  const [events, setEvents] = useState<Array<{ id: number; title: string; event_type: string; date_label: string; location: string; summary: string; eligibility: string; organization_name: string; verification_status: string }>>([]);
  const [orgName, setOrgName] = useState('');
  const [orgType, setOrgType] = useState<'company' | 'university' | 'institution'>('company');
  const [sector, setSector] = useState('');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [msg, setMsg] = useState('');

  async function load() {
    const res = await apiFetch<{ organizations: typeof orgs; events: typeof events }>('/api/industry/overview');
    setOrgs(res.organizations);
    setEvents(res.events);
  }

  useEffect(() => {
    load();
  }, []);

  async function toggleConsent() {
    const next = !user.company_share_consent;
    const res = await apiFetch<{ user: UserProfile }>('/api/profile/settings', {
      method: 'PATCH',
      body: JSON.stringify({ company_share_consent: next }),
    });
    onUserUpdated(res.user);
    setMsg(next ? 'Consent saved: you may opt in per opportunity.' : 'Sharing disabled: academic records remain strictly private.');
  }

  async function requestOrg(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/api/industry/organizations', {
      method: 'POST',
      body: JSON.stringify({ name: orgName, type: orgType, sector, location, description }),
    });
    setOrgName('');
    setSector('');
    setLocation('');
    setDescription('');
    setMsg('Organization registration request submitted for admin verification.');
    await load();
  }

  return (
    <div className="space-y-8">
      <div className="relative rounded-2xl overflow-hidden border border-slate-800 min-h-[190px] flex items-end">
        <img
          src="/src/assets/images/studyai_industry_banner_1797863799461.jpg"
          alt="StudyAI Inter-College and Industry Collaboration Hub"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#070B18] via-[#070B18]/75 to-transparent" />
        <div className="relative z-10 p-6 sm:p-8">
          <p className="text-xs text-violet-300 font-medium mb-1">Inter-College & Industry Network</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Institutional & Company Collaboration
          </h1>
          <p className="text-sm text-slate-300 mt-1 max-w-2xl">
            Joint hackathons, technical workshops, and mentorship opportunities. Sample listings are clearly tagged DEMO SAMPLE and never imply unverified official partnerships.
          </p>
        </div>
      </div>

      {/* Consent Banner */}
      <div className="campus-surface rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Shield className="w-5 h-5 text-violet-400 shrink-0 mt-0.5" />
          <div>
            <div className="text-sm font-medium text-white">Student Academic Record Privacy</div>
            <p className="text-xs text-slate-400 mt-0.5">
              Companies never receive automatic access to marks, attendance, or resumes without your explicit consent.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={toggleConsent}
          className={`px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap ${
            user.company_share_consent
              ? 'bg-emerald-600/30 border border-emerald-500/40 text-emerald-200'
              : 'bg-slate-800 border border-slate-700 text-slate-200'
          }`}
        >
          {user.company_share_consent ? 'Opt-In Sharing Enabled' : 'Sharing Disabled (Default)'}
        </button>
      </div>

      {msg && <div className="rounded-xl border border-violet-500/40 bg-violet-950/30 px-4 py-2.5 text-xs text-violet-200">{msg}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-4">
          <h2 className="font-display text-lg font-semibold text-white">Events, Hackathons & Workshops</h2>
          {events.map((ev) => (
            <div key={ev.id} className="campus-surface rounded-2xl p-6 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-violet-300 font-medium capitalize">{ev.event_type} · {ev.date_label}</span>
                <span className="text-amber-300">{ev.verification_status.replace(/_/g, ' ').toUpperCase()}</span>
              </div>
              <h3 className="font-display text-lg font-semibold text-white">{ev.title}</h3>
              <p className="text-sm text-slate-300">{ev.summary}</p>
              <div className="text-xs text-slate-400">
                Hosted by {ev.organization_name} · {ev.location} · Eligibility: {ev.eligibility}
              </div>
            </div>
          ))}

          <h2 className="font-display text-lg font-semibold text-white pt-4">Organizations Directory</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {orgs.map((o) => (
              <div key={o.id} className="campus-surface rounded-xl p-5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-violet-300 capitalize flex items-center gap-1">
                    {o.type === 'company' ? <Briefcase className="w-3.5 h-3.5" /> : <Building2 className="w-3.5 h-3.5" />}
                    {o.type}
                  </span>
                  <span className="text-amber-300">{o.verification_status.replace(/_/g, ' ')}</span>
                </div>
                <div className="text-sm font-semibold text-white">{o.name}</div>
                <div className="text-xs text-slate-400">{o.sector} · {o.location}</div>
                <p className="text-xs text-slate-300 leading-relaxed">{o.description}</p>
              </div>
            ))}
          </div>
        </div>

        <form onSubmit={requestOrg} className="lg:col-span-5 campus-surface rounded-2xl p-6 space-y-3.5">
          <h2 className="font-display text-lg font-semibold text-white">Register Organization Account</h2>
          <p className="text-xs text-slate-400">
            Universities, colleges, and companies may request official verification. Listings stay pending until reviewed by administrators.
          </p>
          <input required value={orgName} onChange={(e) => setOrgName(e.target.value)} placeholder="Organization name" className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white" />
          <select value={orgType} onChange={(e) => setOrgType(e.target.value as 'company' | 'university' | 'institution')} className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white">
            <option value="company">Company / Industry Partner</option>
            <option value="university">University</option>
            <option value="institution">Partner College / Institution</option>
          </select>
          <input required value={sector} onChange={(e) => setSector(e.target.value)} placeholder="Sector (e.g. AI, Cloud, Education)" className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white" />
          <input required value={location} onChange={(e) => setLocation(e.target.value)} placeholder="City, Country" className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white" />
          <textarea required rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Collaboration goals and student programs" className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white" />
          <button type="submit" className="w-full py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-sm font-medium text-white">
            Submit Verification Request
          </button>
        </form>
      </div>
    </div>
  );
}

export function NotificationsModule() {
  const [items, setItems] = useState<Array<{ id: number; type: string; title: string; message: string; priority: string; is_read: number; created_at: string }>>([]);
  const [prefs, setPrefs] = useState<Record<string, boolean>>({
    attendance: true,
    academics: true,
    discussions: true,
    community: true,
    achievements: true,
    industry: true,
  });

  async function load() {
    const res = await apiFetch<{ notifications: typeof items; preferences: Record<string, number> | null }>('/api/notifications');
    setItems(res.notifications);
    if (res.preferences) {
      setPrefs({
        attendance: Boolean(res.preferences.attendance),
        academics: Boolean(res.preferences.academics),
        discussions: Boolean(res.preferences.discussions),
        community: Boolean(res.preferences.community),
        achievements: Boolean(res.preferences.achievements),
        industry: Boolean(res.preferences.industry),
      });
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function markAll() {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    await load();
  }

  async function togglePref(key: string) {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    await apiFetch('/api/notifications/preferences', {
      method: 'PUT',
      body: JSON.stringify(next),
    });
  }

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Smart Notifications</h1>
          <p className="text-sm text-slate-400 mt-1">Manage attendance alerts, results updates, discussions, and achievements.</p>
        </div>
        <button type="button" onClick={markAll} className="px-4 py-2 rounded-lg border border-slate-700 text-xs text-slate-200 hover:bg-slate-800 flex items-center gap-1.5">
          <Check className="w-3.5 h-3.5" /> Mark All Read
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-3">
          {items.map((n) => (
            <div key={n.id} className={`campus-surface rounded-xl p-4 flex items-start gap-3 ${n.is_read ? 'opacity-70' : ''}`}>
              <Bell className="w-4 h-4 text-violet-400 shrink-0 mt-1" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-white">{n.title}</span>
                  <span className="text-xs font-mono text-slate-500 shrink-0">{n.priority}</span>
                </div>
                <p className="text-xs text-slate-300 mt-1">{n.message}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="lg:col-span-4 campus-surface rounded-2xl p-6 space-y-3">
          <h2 className="font-display text-base font-semibold text-white">Notification Preferences</h2>
          {Object.keys(prefs).map((k) => (
            <label key={k} className="flex items-center justify-between py-2 border-b border-slate-800/70 text-xs cursor-pointer">
              <span className="text-slate-300 capitalize">{k} Alerts</span>
              <input type="checkbox" checked={prefs[k]} onChange={() => togglePref(k)} className="accent-violet-500 w-4 h-4" />
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}
