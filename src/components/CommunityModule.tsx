import { useEffect, useState } from 'react';
import { Send, UserPlus, Users, Shield, Flag } from 'lucide-react';
import { apiFetch, getInitials } from '../lib/api';
import type { UserProfile } from '../types';

interface CommunityModuleProps {
  user: UserProfile;
  onUserUpdated: (user: UserProfile) => void;
}

interface Classmate {
  id: number;
  name: string;
  branch?: string;
  college_name?: string;
  semester?: number;
  avatar_url?: string | null;
  xp: number;
  level: number;
  is_demo: number;
}

interface Friendship {
  id: number;
  requester_id: number;
  recipient_id: number;
  requester_name: string;
  recipient_name: string;
  status: string;
}

export function CommunityModule({ user, onUserUpdated }: CommunityModuleProps) {
  const [search, setSearch] = useState('');
  const [classmates, setClassmates] = useState<Classmate[]>([]);
  const [friendships, setFriendships] = useState<Friendship[]>([]);
  const [groups, setGroups] = useState<Array<{ id: number; name: string; subject: string; description: string; creator_name: string; member_count: number }>>([]);
  const [messages, setMessages] = useState<Array<{ id: number; sender_name: string; recipient_name?: string; group_name?: string; body: string; created_at: string }>>([]);

  // Forms
  const [msgTargetGroup, setMsgTargetGroup] = useState('ML & Neural Nets Guild');
  const [msgBody, setMsgBody] = useState('');
  const [gName, setGName] = useState('');
  const [gSubject, setGSubject] = useState('');
  const [gDesc, setGDesc] = useState('');
  const [feedback, setFeedback] = useState('');

  async function load(q = '') {
    const res = await apiFetch<{
      classmates: Classmate[];
      friendships: Friendship[];
      groups: typeof groups;
      messages: typeof messages;
    }>(`/api/community/overview?q=${encodeURIComponent(q)}`);
    setClassmates(res.classmates);
    setFriendships(res.friendships);
    setGroups(res.groups);
    setMessages(res.messages);
  }

  useEffect(() => {
    load(search);
  }, [search]);

  async function sendRequest(id: number) {
    setFeedback('');
    try {
      await apiFetch('/api/community/friends/request', {
        method: 'POST',
        body: JSON.stringify({ recipientId: id }),
      });
      setFeedback('Connection request sent.');
      await load(search);
    } catch (e) {
      setFeedback((e as Error).message);
    }
  }

  async function updateFriend(id: number, status: 'accepted' | 'rejected' | 'blocked') {
    await apiFetch(`/api/community/friends/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    setFeedback(`Connection updated (${status}).`);
    await load(search);
  }

  async function createGroup(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/api/community/groups', {
      method: 'POST',
      body: JSON.stringify({ name: gName, subject: gSubject, description: gDesc }),
    });
    setGName('');
    setGSubject('');
    setGDesc('');
    setFeedback('Study group created.');
    await load(search);
  }

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!msgBody.trim()) return;
    await apiFetch('/api/community/messages', {
      method: 'POST',
      body: JSON.stringify({ groupName: msgTargetGroup, body: msgBody }),
    });
    setMsgBody('');
    await load(search);
  }

  async function reportUser(reportedUserId: number, name: string) {
    await apiFetch('/api/community/report', {
      method: 'POST',
      body: JSON.stringify({
        reportedUserId,
        context: 'Student Community Directory',
        reason: `Flagged profile review requested for ${name}.`,
      }),
    });
    setFeedback('Moderation report submitted confidentially to campus administrators.');
  }

  async function updatePrivacy(field: 'privacy_contact_visibility' | 'privacy_allow_messages', val: string) {
    const res = await apiFetch<{ user: UserProfile }>('/api/profile/settings', {
      method: 'PATCH',
      body: JSON.stringify({ [field]: val }),
    });
    onUserUpdated(res.user);
    setFeedback('Privacy preference updated.');
  }

  const incoming = friendships.filter((f) => f.recipient_id === user.id && f.status === 'pending');

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Student Community & Study Groups
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Safe educational networking. Personal email and contact details are never exposed publicly.
          </p>
        </div>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search classmates by name, college, or branch"
          className="w-full sm:w-80 rounded-lg bg-slate-900 border border-slate-700 px-3.5 py-2 text-sm text-white focus:outline-none focus:border-violet-500"
        />
      </div>

      {feedback && (
        <div className="rounded-xl border border-violet-500/40 bg-violet-950/30 px-4 py-2.5 text-xs text-violet-200">
          {feedback}
        </div>
      )}

      {/* Pending Requests */}
      {incoming.length > 0 && (
        <div className="campus-surface rounded-2xl p-5 space-y-3">
          <h2 className="font-display text-base font-semibold text-white">Incoming Friend Requests</h2>
          {incoming.map((f) => (
            <div key={f.id} className="flex items-center justify-between gap-3 py-2 border-t border-slate-800">
              <span className="text-sm text-slate-200">{f.requester_name}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => updateFriend(f.id, 'accepted')}
                  className="px-3 py-1 rounded-lg bg-violet-600 text-xs text-white"
                >
                  Accept
                </button>
                <button
                  type="button"
                  onClick={() => updateFriend(f.id, 'rejected')}
                  className="px-3 py-1 rounded-lg border border-slate-700 text-xs text-slate-300"
                >
                  Decline
                </button>
                <button
                  type="button"
                  onClick={() => updateFriend(f.id, 'blocked')}
                  className="px-3 py-1 rounded-lg border border-red-500/40 text-xs text-red-300"
                >
                  Block
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Directory */}
        <div className="lg:col-span-7 space-y-6">
          <div className="campus-surface rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-violet-400" /> Classmate Directory
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {classmates.map((c) => {
                const rel = friendships.find(
                  (f) => f.requester_id === c.id || f.recipient_id === c.id
                );
                return (
                  <div key={c.id} className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 flex flex-col justify-between gap-3">
                    <div className="flex items-center gap-3">
                      {c.avatar_url ? (
                        <img src={c.avatar_url} alt={c.name} referrerPolicy="no-referrer" className="w-10 h-10 rounded-lg object-cover bg-slate-800" />
                      ) : (
                        <div className="w-10 h-10 rounded-lg bg-violet-950 border border-violet-500/30 flex items-center justify-center text-xs font-semibold text-violet-200">
                          {getInitials(c.name)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-white truncate">{c.name}</div>
                        <div className="text-xs text-slate-400 truncate">
                          {c.branch} · Lv {c.level} {c.is_demo ? '· DEMO' : ''}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                      {rel ? (
                        <span className="text-xs text-violet-300 capitalize">{rel.status}</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => sendRequest(c.id)}
                          className="text-xs text-violet-300 hover:text-white flex items-center gap-1"
                        >
                          <UserPlus className="w-3.5 h-3.5" /> Connect
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => reportUser(c.id, c.name)}
                        title="Report to moderators"
                        className="text-xs text-slate-500 hover:text-red-300 flex items-center gap-1"
                      >
                        <Flag className="w-3 h-3" /> Report
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Privacy Settings */}
          <div className="campus-surface rounded-2xl p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-white flex items-center gap-2">
              <Shield className="w-4 h-4 text-violet-400" /> Community Privacy Controls
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block text-slate-400 mb-1.5">Who can view academic info</label>
                <select
                  value={user.privacy_contact_visibility || 'friends'}
                  onChange={(e) => updatePrivacy('privacy_contact_visibility', e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-white"
                >
                  <option value="nobody">Only me</option>
                  <option value="friends">Accepted friends only</option>
                  <option value="college">Same college classmates</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1.5">Who can send messages</label>
                <select
                  value={user.privacy_allow_messages || 'everyone'}
                  onChange={(e) => updatePrivacy('privacy_allow_messages', e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-white"
                >
                  <option value="nobody">Disabled</option>
                  <option value="friends">Accepted friends only</option>
                  <option value="everyone">Verified campus peers</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Study Groups & Educational Messaging */}
        <div className="lg:col-span-5 space-y-6">
          <div className="campus-surface rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-white">Study Group Chat</h2>
            <select
              value={msgTargetGroup}
              onChange={(e) => setMsgTargetGroup(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
            >
              {groups.map((g) => (
                <option key={g.id} value={g.name}>{g.name} ({g.subject})</option>
              ))}
            </select>
            <div className="max-h-60 overflow-y-auto space-y-2.5 pr-1">
              {messages.map((m) => (
                <div key={m.id} className="rounded-lg bg-slate-950/70 border border-slate-800/80 p-3 text-xs">
                  <div className="flex items-center justify-between text-slate-400 mb-1">
                    <span className="font-medium text-violet-300">{m.sender_name}</span>
                    <span>{m.group_name || `To ${m.recipient_name}`}</span>
                  </div>
                  <p className="text-slate-200">{m.body}</p>
                </div>
              ))}
            </div>
            <form onSubmit={sendMessage} className="flex gap-2">
              <input
                value={msgBody}
                onChange={(e) => setMsgBody(e.target.value)}
                placeholder="Share a study note or question..."
                className="flex-1 rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
              />
              <button type="submit" className="px-3 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white">
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>

          <form onSubmit={createGroup} className="campus-surface rounded-2xl p-6 space-y-3">
            <h3 className="font-display text-base font-semibold text-white">Create Study Group</h3>
            <input required value={gName} onChange={(e) => setGName(e.target.value)} placeholder="Group name" className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white" />
            <input required value={gSubject} onChange={(e) => setGSubject(e.target.value)} placeholder="Subject focus" className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white" />
            <input required value={gDesc} onChange={(e) => setGDesc(e.target.value)} placeholder="Short group goal" className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white" />
            <button type="submit" className="w-full py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white">
              Create Group
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
