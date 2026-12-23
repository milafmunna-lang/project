import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  MonitorUp,
  MonitorOff,
  Calendar,
  Clock,
  Users,
  Send,
  Play,
  BookOpen,
  Plus,
  CheckCircle2,
  X,
  PhoneOff,
  ExternalLink,
  HelpCircle,
} from 'lucide-react';
import { apiFetch, getInitials } from '../lib/api';
import type { UserProfile } from '../types';

interface VideoClassesModuleProps {
  user: UserProfile;
}

interface VideoClassRow {
  id: number;
  subject_id: number | null;
  subject_code: string;
  title: string;
  description: string;
  faculty_id: number;
  faculty_name: string;
  scheduled_date: string;
  start_time: string;
  duration_min: number;
  status: 'live' | 'scheduled' | 'completed';
  meeting_code: string;
  participant_count: number;
  message_count: number;
  has_joined: number | null;
  recording_available: number;
}

interface RecordingRow {
  id: number;
  subject_code: string;
  course_title: string;
  lecture_title: string;
  faculty_name: string;
  recorded_date: string;
  duration_min: number;
  video_url: string | null;
  summary_notes: string;
  chapters: Array<{ time: string; title: string }>;
  views_count: number;
}

interface ChatMessage {
  id: number;
  sender_name: string;
  sender_role: string;
  message: string;
  is_doubt: number;
  is_resolved: number;
  created_at: string;
}

interface Participant {
  id: number;
  name: string;
  role: string;
  joined_at: string;
}

export function VideoClassesModule({ user }: VideoClassesModuleProps) {
  const isHost = user.role === 'faculty' || user.role === 'admin';
  const [tab, setTab] = useState<'classes' | 'library' | 'manage'>('classes');
  const [classes, setClasses] = useState<VideoClassRow[]>([]);
  const [recordings, setRecordings] = useState<RecordingRow[]>([]);
  const [subjects, setSubjects] = useState<Array<{ id: number; code: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Library filter & modal
  const [courseFilter, setCourseFilter] = useState('All');
  const [activeRecording, setActiveRecording] = useState<RecordingRow | null>(null);
  const [activeChapterIdx, setActiveChapterIdx] = useState(0);

  // Active live classroom state
  const [activeClass, setActiveClass] = useState<VideoClassRow | null>(null);
  const [camOn, setCamOn] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [sharingScreen, setSharingScreen] = useState(false);
  const [mediaNotice, setMediaNotice] = useState('');
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);

  // Live chat state
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [markAsDoubt, setMarkAsDoubt] = useState(false);

  // Teacher schedule form
  const [subjId, setSubjId] = useState<number>(0);
  const [subjCode, setSubjCode] = useState('CS401');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [scheduledDate, setScheduledDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState('15:00');
  const [durationMin, setDurationMin] = useState(60);
  const [startLiveNow, setStartLiveNow] = useState(false);

  // Teacher publish recording form
  const [recCourseTitle, setRecCourseTitle] = useState('Artificial Intelligence');
  const [recSubjectCode, setRecSubjectCode] = useState('CS401');
  const [recTitle, setRecTitle] = useState('');
  const [recDuration, setRecDuration] = useState(45);
  const [recUrl, setRecUrl] = useState('');
  const [recNotes, setRecNotes] = useState('');

  const loadData = useCallback(async () => {
    try {
      const res = await apiFetch<{
        classes: VideoClassRow[];
        recordings: RecordingRow[];
        subjects: Array<{ id: number; code: string; name: string }>;
      }>('/api/video-classes');
      setClasses(res.classes || []);
      setRecordings(res.recordings || []);
      setSubjects(res.subjects || []);
      if (res.subjects?.[0] && !subjId) {
        setSubjId(res.subjects[0].id);
        setSubjCode(res.subjects[0].code);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [subjId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const stopAllMedia = useCallback(() => {
    camStreamRef.current?.getTracks().forEach((t) => t.stop());
    camStreamRef.current = null;
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    setCamOn(false);
    setMicOn(false);
    setSharingScreen(false);
  }, []);

  useEffect(() => {
    return () => {
      stopAllMedia();
    };
  }, [stopAllMedia]);

  const fetchChat = useCallback(async (classId: number) => {
    try {
      const res = await apiFetch<{ messages: ChatMessage[]; participants: Participant[] }>(
        `/api/video-classes/${classId}/chat`
      );
      setChatMessages(res.messages || []);
      setParticipants(res.participants || []);
    } catch {
      // Transient chat poll errors ignored smoothly
    }
  }, []);

  useEffect(() => {
    if (!activeClass) return;
    fetchChat(activeClass.id);
    const id = window.setInterval(() => fetchChat(activeClass.id), 3500);
    return () => clearInterval(id);
  }, [activeClass, fetchChat]);

  async function handleJoinClass(vc: VideoClassRow) {
    setError('');
    setMediaNotice('');
    try {
      await apiFetch(`/api/video-classes/${vc.id}/join`, { method: 'POST' });
      setActiveClass(vc);
      await fetchChat(vc.id);
      await loadData();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function handleLeaveClass() {
    stopAllMedia();
    setActiveClass(null);
    setChatMessages([]);
    setParticipants([]);
  }

  async function toggleCameraAndAudio(mode: 'cam' | 'mic') {
    setMediaNotice('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaNotice('Camera/microphone API is unavailable in this browser environment.');
      return;
    }
    try {
      if (!camStreamRef.current) {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        camStreamRef.current = stream;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }
        setCamOn(mode === 'cam');
        setMicOn(mode === 'mic');
        stream.getVideoTracks().forEach((t) => {
          t.enabled = mode === 'cam';
        });
        stream.getAudioTracks().forEach((t) => {
          t.enabled = mode === 'mic';
        });
      } else {
        const stream = camStreamRef.current;
        if (mode === 'cam') {
          const next = !camOn;
          stream.getVideoTracks().forEach((t) => (t.enabled = next));
          setCamOn(next);
          if (next && localVideoRef.current) localVideoRef.current.srcObject = stream;
        } else {
          const next = !micOn;
          stream.getAudioTracks().forEach((t) => (t.enabled = next));
          setMicOn(next);
        }
      }
    } catch {
      setMediaNotice('Permission was declined or no camera/mic was detected. You can still participate via live chat.');
    }
  }

  async function toggleScreenShare() {
    setMediaNotice('');
    if (sharingScreen) {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      setSharingScreen(false);
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setMediaNotice('Screen sharing is not supported in this browser context.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      screenStreamRef.current = stream;
      if (screenVideoRef.current) {
        screenVideoRef.current.srcObject = stream;
      }
      setSharingScreen(true);
      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        setSharingScreen(false);
        screenStreamRef.current = null;
      });
    } catch {
      setMediaNotice('Screen share canceled or permission denied.');
    }
  }

  async function handleSendChat(e: React.FormEvent) {
    e.preventDefault();
    if (!activeClass || !chatInput.trim()) return;
    try {
      await apiFetch(`/api/video-classes/${activeClass.id}/chat`, {
        method: 'POST',
        body: JSON.stringify({ message: chatInput.trim(), isDoubt: markAsDoubt }),
      });
      setChatInput('');
      setMarkAsDoubt(false);
      await fetchChat(activeClass.id);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleResolveDoubt(msgId: number) {
    if (!activeClass) return;
    await apiFetch(`/api/video-classes/${activeClass.id}/chat/${msgId}/resolve`, { method: 'PATCH' });
    await fetchChat(activeClass.id);
  }

  async function handleUpdateClassStatus(classId: number, status: 'live' | 'scheduled' | 'completed', publishRecording = false) {
    try {
      await apiFetch(`/api/video-classes/${classId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, publishRecording }),
      });
      setNotice(
        status === 'completed' && publishRecording
          ? 'Class completed and added to the Recorded Lecture Library.'
          : `Class status updated to ${status.toUpperCase()}.`
      );
      if (activeClass?.id === classId && status === 'completed') {
        handleLeaveClass();
      }
      await loadData();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function handleScheduleClass(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiFetch('/api/video-classes', {
        method: 'POST',
        body: JSON.stringify({
          subjectId: subjId || undefined,
          subjectCode: subjCode,
          title,
          description,
          scheduledDate,
          startTime,
          durationMin,
          status: startLiveNow ? 'live' : 'scheduled',
        }),
      });
      setTitle('');
      setDescription('');
      setNotice(startLiveNow ? 'Live class created and students notified!' : 'Online class scheduled and students notified!');
      setTab('classes');
      await loadData();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handlePublishRecording(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiFetch('/api/video-recordings', {
        method: 'POST',
        body: JSON.stringify({
          subjectCode: recSubjectCode,
          courseTitle: recCourseTitle,
          lectureTitle: recTitle,
          durationMin: recDuration,
          videoUrl: recUrl,
          summaryNotes: recNotes,
        }),
      });
      setRecTitle('');
      setRecUrl('');
      setRecNotes('');
      setNotice('Recorded lecture added to the course library.');
      setTab('library');
      await loadData();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function openRecording(rec: RecordingRow) {
    setActiveRecording(rec);
    setActiveChapterIdx(0);
    try {
      await apiFetch(`/api/video-recordings/${rec.id}/view`, { method: 'POST' });
    } catch {
      // Non-blocking metric update
    }
  }

  const courseOptions = useMemo(
    () => ['All', ...Array.from(new Set(recordings.map((r) => r.course_title)))],
    [recordings]
  );
  const filteredRecordings =
    courseFilter === 'All'
      ? recordings
      : recordings.filter((r) => r.course_title === courseFilter);

  if (loading) {
    return <div className="text-sm text-[#486581] py-12">Loading virtual classrooms...</div>;
  }

  // Active Live Virtual Classroom Stage
  if (activeClass) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold text-sky-700 uppercase tracking-wide">
              {activeClass.subject_code} · Room {activeClass.meeting_code} · {activeClass.status === 'live' ? 'Live Now' : 'Session Room'}
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#0b2545] mt-0.5">
              {activeClass.title}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            {isHost && activeClass.status !== 'completed' && (
              <button
                type="button"
                onClick={() => handleUpdateClassStatus(activeClass.id, 'completed', true)}
                className="ice-btn-ghost px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap"
              >
                End &amp; Publish Recording
              </button>
            )}
            <button
              type="button"
              onClick={handleLeaveClass}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap preserve-white"
            >
              <PhoneOff className="w-3.5 h-3.5" /> Leave Class
            </button>
          </div>
        </div>

        {mediaNotice && (
          <div className="rounded-xl border border-amber-300 bg-amber-50/90 px-4 py-2.5 text-xs text-amber-900">
            {mediaNotice}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Video Stage & Controls */}
          <div className="lg:col-span-8 flex flex-col gap-4">
            <div className="relative rounded-2xl overflow-hidden border border-sky-200 bg-gradient-to-br from-[#0b2545] via-[#0d3b66] to-[#0891b2] aspect-video shadow-xl flex items-center justify-center">
              {/* Screen Share Layer */}
              <video
                ref={screenVideoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-contain ${sharingScreen ? 'block' : 'hidden'}`}
              />

              {/* Local Camera Preview */}
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className={`object-cover ${
                  sharingScreen
                    ? 'absolute bottom-4 right-4 w-40 aspect-video rounded-xl border-2 border-cyan-300 shadow-lg z-20'
                    : 'w-full h-full'
                } ${camOn ? 'block' : 'hidden'}`}
              />

              {/* Clean Studio Stage when camera/screen share is off */}
              {!sharingScreen && !camOn && (
                <div className="text-center px-6 space-y-3 preserve-white">
                  <div className="w-20 h-20 mx-auto rounded-2xl bg-white/15 border border-cyan-200/40 flex items-center justify-center text-2xl font-bold text-white shadow-lg">
                    {getInitials(activeClass.faculty_name)}
                  </div>
                  <div className="font-display text-lg font-bold text-white">
                    {activeClass.faculty_name}
                  </div>
                  <p className="text-xs text-cyan-100 max-w-md mx-auto leading-relaxed">
                    {activeClass.description}
                  </p>
                  <p className="text-xs text-sky-200/90">
                    Use the controls below to enable your camera, microphone, or teacher screen share.
                  </p>
                </div>
              )}

              {/* Bottom corner room tag */}
              <div className="absolute top-3 left-3 z-20 rounded-lg bg-[#0b2545]/75 px-3 py-1 text-xs font-medium text-white preserve-white">
                {activeClass.subject_code} · {participants.length || 1} joined
              </div>
              {sharingScreen && (
                <div className="absolute top-3 right-3 z-20 rounded-lg bg-cyan-600/90 px-3 py-1 text-xs font-medium text-white preserve-white">
                  Screen Sharing Active
                </div>
              )}
            </div>

            {/* Control Dock */}
            <div className="campus-surface rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleCameraAndAudio('cam')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap ${
                    camOn ? 'ice-btn-primary' : 'ice-btn-ghost'
                  }`}
                >
                  {camOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
                  {camOn ? 'Camera On' : 'Start Camera'}
                </button>
                <button
                  type="button"
                  onClick={() => toggleCameraAndAudio('mic')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap ${
                    micOn ? 'ice-btn-primary' : 'ice-btn-ghost'
                  }`}
                >
                  {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                  {micOn ? 'Mic Live' : 'Unmute Mic'}
                </button>
                {isHost && (
                  <button
                    type="button"
                    onClick={toggleScreenShare}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap ${
                      sharingScreen ? 'ice-btn-primary' : 'ice-btn-ghost'
                    }`}
                  >
                    {sharingScreen ? <MonitorOff className="w-4 h-4" /> : <MonitorUp className="w-4 h-4" />}
                    {sharingScreen ? 'Stop Share' : 'Share Screen'}
                  </button>
                )}
              </div>

              <div className="text-xs text-[#486581] flex items-center gap-1.5">
                <Users className="w-4 h-4 text-sky-600" />
                <span className="tabular-nums">{participants.length || 1} in classroom</span>
              </div>
            </div>
          </div>

          {/* Live Chat & Doubt Clearing Panel */}
          <div className="lg:col-span-4 campus-surface rounded-2xl flex flex-col max-h-[540px] lg:max-h-none overflow-hidden">
            <div className="px-4 py-3 border-b border-sky-200/70 flex items-center justify-between">
              <span className="font-display text-sm font-bold text-[#0b2545]">
                Live Chat &amp; Doubts
              </span>
              <span className="text-xs text-[#486581] tabular-nums">{chatMessages.length} msgs</span>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-[260px]">
              {chatMessages.length === 0 ? (
                <p className="text-xs text-[#5c7a99] text-center py-8">
                  No messages yet. Ask a question or say hello!
                </p>
              ) : (
                chatMessages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-xl p-3 border text-xs space-y-1 ${
                      m.is_doubt
                        ? m.is_resolved
                          ? 'bg-emerald-50/80 border-emerald-200'
                          : 'bg-sky-50/90 border-sky-300'
                        : 'bg-white/75 border-sky-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#0b2545]">
                        {m.sender_name}{' '}
                        <span className="font-normal text-[#5c7a99] capitalize">({m.sender_role})</span>
                      </span>
                      {m.is_doubt ? (
                        <span className={m.is_resolved ? 'text-emerald-700 font-semibold' : 'text-sky-700 font-semibold'}>
                          {m.is_resolved ? 'Resolved' : 'Doubt'}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-[#1e3a5f] leading-relaxed">{m.message}</p>
                    {isHost && m.is_doubt === 1 && m.is_resolved === 0 && (
                      <button
                        type="button"
                        onClick={() => handleResolveDoubt(m.id)}
                        className="text-[11px] font-semibold text-emerald-700 hover:underline underline-offset-2 pt-0.5"
                      >
                        Mark doubt resolved
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleSendChat} className="p-3 border-t border-sky-200/70 space-y-2 bg-white/60">
              <label className="flex items-center gap-1.5 text-xs text-[#335474] cursor-pointer">
                <input
                  type="checkbox"
                  checked={markAsDoubt}
                  onChange={(e) => setMarkAsDoubt(e.target.checked)}
                  className="accent-sky-600"
                />
                <HelpCircle className="w-3.5 h-3.5 text-sky-600" /> Tag message as a class doubt
              </label>
              <div className="flex gap-2">
                <input
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Type a message or doubt..."
                  className="ice-input flex-1 rounded-xl px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="ice-btn-primary px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1 shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-7">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0b2545]">
            Online Video Classes
          </h1>
          <p className="text-sm text-[#486581] mt-1">
            Live virtual classrooms with audio/video, teacher screen sharing, doubt chat, and recorded course lectures.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 campus-surface rounded-xl p-1 w-fit">
          <button
            type="button"
            onClick={() => setTab('classes')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
              tab === 'classes' ? 'ice-btn-primary' : 'text-[#335474] hover:bg-white/70'
            }`}
          >
            Live &amp; Scheduled
          </button>
          <button
            type="button"
            onClick={() => setTab('library')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
              tab === 'library' ? 'ice-btn-primary' : 'text-[#335474] hover:bg-white/70'
            }`}
          >
            Recorded Library ({recordings.length})
          </button>
          {isHost && (
            <button
              type="button"
              onClick={() => setTab('manage')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                tab === 'manage' ? 'ice-btn-primary' : 'text-[#335474] hover:bg-white/70'
              }`}
            >
              Schedule &amp; Manage
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-300 bg-rose-50/90 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50/90 px-4 py-3 text-sm text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {notice}
        </div>
      )}

      {tab === 'classes' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {classes.map((vc) => (
            <div key={vc.id} className="campus-surface ice-card-hover rounded-2xl p-6 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-sky-700 font-mono">{vc.subject_code}</span>
                  <span
                    className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                      vc.status === 'live'
                        ? 'bg-cyan-100 text-cyan-900 border border-cyan-300'
                        : vc.status === 'scheduled'
                          ? 'bg-sky-50 text-sky-800 border border-sky-200'
                          : 'bg-slate-100 text-slate-700 border border-slate-200'
                    }`}
                  >
                    {vc.status === 'live' ? 'Live Now' : vc.status === 'scheduled' ? 'Scheduled' : 'Completed'}
                  </span>
                </div>

                <h2 className="font-display text-lg font-bold text-[#0b2545] leading-snug">
                  {vc.title}
                </h2>
                <p className="text-xs text-[#486581] leading-relaxed">{vc.description}</p>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#335474] pt-1">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-sky-600" /> {vc.scheduled_date}
                  </span>
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <Clock className="w-3.5 h-3.5 text-sky-600" /> {vc.start_time} · {vc.duration_min}m
                  </span>
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <Users className="w-3.5 h-3.5 text-sky-600" /> {vc.participant_count} joined
                  </span>
                </div>
                <div className="text-xs text-[#5c7a99]">Instructor: {vc.faculty_name}</div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-sky-200/70">
                {vc.status !== 'completed' ? (
                  <button
                    type="button"
                    onClick={() => handleJoinClass(vc)}
                    className="ice-btn-primary px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Video className="w-3.5 h-3.5" />
                    {vc.status === 'live' ? 'Join Live Class' : 'Enter Classroom'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setTab('library')}
                    className="ice-btn-ghost px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5 text-sky-600" /> Watch Recording
                  </button>
                )}

                {isHost && vc.status === 'scheduled' && (
                  <button
                    type="button"
                    onClick={() => handleUpdateClassStatus(vc.id, 'live')}
                    className="ice-btn-ghost px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap"
                  >
                    Go Live
                  </button>
                )}
                {isHost && vc.status === 'live' && (
                  <button
                    type="button"
                    onClick={() => handleUpdateClassStatus(vc.id, 'completed', true)}
                    className="ice-btn-ghost px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap"
                  >
                    End &amp; Record
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'library' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            {courseOptions.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCourseFilter(c)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
                  courseFilter === c ? 'ice-btn-primary' : 'ice-btn-ghost'
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {filteredRecordings.map((rec) => (
              <div key={rec.id} className="campus-surface ice-card-hover rounded-2xl overflow-hidden flex flex-col">
                <div className="relative h-40 bg-gradient-to-br from-[#0c4a6e] via-[#0284c7] to-[#22d3ee] flex items-center justify-center p-5">
                  <div className="text-center space-y-2 preserve-white">
                    <button
                      type="button"
                      onClick={() => openRecording(rec)}
                      className="w-12 h-12 rounded-full bg-white/90 text-sky-700 hover:scale-105 transition-transform flex items-center justify-center mx-auto shadow-lg"
                      aria-label={`Play ${rec.lecture_title}`}
                    >
                      <Play className="w-5 h-5 fill-current ml-0.5" />
                    </button>
                    <div className="text-xs font-mono text-cyan-50">{rec.subject_code} · {rec.duration_min} min</div>
                  </div>
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-sky-700">{rec.course_title}</div>
                    <h3 className="font-display text-base font-bold text-[#0b2545] mt-1">
                      {rec.lecture_title}
                    </h3>
                    <p className="text-xs text-[#486581] mt-1.5 leading-relaxed line-clamp-2">
                      {rec.summary_notes}
                    </p>
                  </div>
                  <div className="flex items-center justify-between text-xs text-[#5c7a99] pt-2 border-t border-sky-200/70">
                    <span>{rec.faculty_name} · {rec.recorded_date}</span>
                    <button
                      type="button"
                      onClick={() => openRecording(rec)}
                      className="font-semibold text-sky-700 hover:underline underline-offset-4 whitespace-nowrap"
                    >
                      Open Lecture
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'manage' && isHost && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handleScheduleClass} className="campus-surface rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-[#0b2545] flex items-center gap-2">
              <Plus className="w-5 h-5 text-sky-600" /> Schedule Online Class
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#335474] mb-1">Subject</label>
                <select
                  value={subjId}
                  onChange={(e) => {
                    const id = Number(e.target.value);
                    setSubjId(id);
                    const found = subjects.find((s) => s.id === id);
                    if (found) setSubjCode(found.code);
                  }}
                  className="ice-input w-full rounded-xl px-3 py-2 text-sm"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>{s.code} · {s.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#335474] mb-1">Code</label>
                <input required value={subjCode} onChange={(e) => setSubjCode(e.target.value)} className="ice-input w-full rounded-xl px-3 py-2 text-sm font-mono" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#335474] mb-1">Class Title</label>
              <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Transformer Attention Deep Dive" className="ice-input w-full rounded-xl px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#335474] mb-1">Agenda / Description</label>
              <textarea required rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Topics covered, lab links, prerequisites..." className="ice-input w-full rounded-xl px-3 py-2 text-sm" />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#335474] mb-1">Date</label>
                <input type="date" required value={scheduledDate} onChange={(e) => setScheduledDate(e.target.value)} className="ice-input w-full rounded-xl px-2.5 py-2 text-xs" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#335474] mb-1">Start Time</label>
                <input type="time" required value={startTime} onChange={(e) => setStartTime(e.target.value)} className="ice-input w-full rounded-xl px-2.5 py-2 text-xs" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#335474] mb-1">Duration (m)</label>
                <input type="number" min={15} max={240} value={durationMin} onChange={(e) => setDurationMin(Number(e.target.value))} className="ice-input w-full rounded-xl px-2.5 py-2 text-xs tabular-nums" />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-[#24476b] cursor-pointer">
              <input type="checkbox" checked={startLiveNow} onChange={(e) => setStartLiveNow(e.target.checked)} className="accent-sky-600" />
              Launch immediately as Live Now
            </label>
            <button type="submit" className="ice-btn-primary w-full py-2.5 rounded-xl text-sm font-semibold">
              {startLiveNow ? 'Start Live Class Now' : 'Schedule Class & Notify Students'}
            </button>
          </form>

          <form onSubmit={handlePublishRecording} className="campus-surface rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-[#0b2545] flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-cyan-600" /> Publish Recorded Lecture
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#335474] mb-1">Subject Code</label>
                <input required value={recSubjectCode} onChange={(e) => setRecSubjectCode(e.target.value)} className="ice-input w-full rounded-xl px-3 py-2 text-sm font-mono" />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#335474] mb-1">Duration (min)</label>
                <input type="number" min={5} max={300} value={recDuration} onChange={(e) => setRecDuration(Number(e.target.value))} className="ice-input w-full rounded-xl px-3 py-2 text-sm tabular-nums" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#335474] mb-1">Course Name</label>
              <input required value={recCourseTitle} onChange={(e) => setRecCourseTitle(e.target.value)} className="ice-input w-full rounded-xl px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#335474] mb-1">Lecture Title</label>
              <input required value={recTitle} onChange={(e) => setRecTitle(e.target.value)} placeholder="e.g. Convolutional Neural Networks Walkthrough" className="ice-input w-full rounded-xl px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#335474] mb-1">External Video Link (Optional https:// URL)</label>
              <input type="url" value={recUrl} onChange={(e) => setRecUrl(e.target.value)} placeholder="https://..." className="ice-input w-full rounded-xl px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#335474] mb-1">Summary Notes</label>
              <textarea required rows={3} value={recNotes} onChange={(e) => setRecNotes(e.target.value)} placeholder="Key takeaways and study checkpoints..." className="ice-input w-full rounded-xl px-3 py-2 text-sm" />
            </div>
            <button type="submit" className="ice-btn-primary w-full py-2.5 rounded-xl text-sm font-semibold">
              Add to Recorded Library
            </button>
          </form>
        </div>
      )}

      {/* Recorded Lecture Player Modal */}
      {activeRecording && (
        <div className="fixed inset-0 z-50 bg-[#0b2545]/50 flex items-center justify-center p-4">
          <div className="campus-surface-solid rounded-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="px-6 py-4 border-b border-sky-200 flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-semibold text-sky-700">
                  {activeRecording.subject_code} · {activeRecording.course_title}
                </div>
                <h2 className="font-display text-lg font-bold text-[#0b2545]">
                  {activeRecording.lecture_title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveRecording(null)}
                className="p-1.5 rounded-lg hover:bg-sky-50 text-[#486581]"
                aria-label="Close lecture viewer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="rounded-2xl bg-gradient-to-br from-[#0b2545] via-[#0369a1] to-[#06b6d4] p-8 text-center space-y-3 preserve-white">
                <div className="text-xs uppercase tracking-widest text-cyan-200">
                  Lecture Chapter Playback
                </div>
                <div className="font-display text-xl font-bold text-white">
                  {activeRecording.chapters[activeChapterIdx]?.time || '00:00'} —{' '}
                  {activeRecording.chapters[activeChapterIdx]?.title || activeRecording.lecture_title}
                </div>
                <p className="text-xs text-sky-100 max-w-lg mx-auto">
                  {activeRecording.video_url
                    ? 'External lecture stream linked below.'
                    : 'Interactive chapter replay and summary notes are ready for offline revision.'}
                </p>
                {activeRecording.video_url && (
                  <a
                    href={activeRecording.video_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white text-sky-800 text-xs font-semibold hover:bg-sky-50"
                  >
                    Open Video Stream <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>

              <div>
                <h3 className="font-display text-sm font-bold text-[#0b2545] mb-2">Lecture Chapters</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {activeRecording.chapters.map((ch, idx) => (
                    <button
                      key={`${ch.time}-${ch.title}`}
                      type="button"
                      onClick={() => setActiveChapterIdx(idx)}
                      className={`text-left px-3.5 py-2.5 rounded-xl border text-xs flex items-center gap-3 transition-colors ${
                        activeChapterIdx === idx
                          ? 'bg-sky-50 border-sky-500 text-[#0b2545] font-semibold'
                          : 'bg-white border-sky-200/70 text-[#335474] hover:border-sky-300'
                      }`}
                    >
                      <span className="font-mono text-sky-700">{ch.time}</span>
                      <span className="truncate">{ch.title}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="font-display text-sm font-bold text-[#0b2545] mb-1.5">Summary Notes</h3>
                <p className="text-sm text-[#24476b] leading-relaxed">{activeRecording.summary_notes}</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
