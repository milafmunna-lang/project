import { lazy, Suspense, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Video,
  IdCard,
  QrCode,
  GraduationCap,
  Trophy,
  Code2,
  Users,
  MessagesSquare,
  FolderKanban,
  Sparkles,
  MessageSquareHeart,
  Building2,
  Bell,
  Briefcase,
  ShieldCheck,
  LogOut,
  Menu,
  X,
  KeyRound,
} from 'lucide-react';
import { apiFetch, apiLogout, setAuthToken, getInitials } from './lib/api';
import type { NavSection, UserProfile } from './types';
const IceBlueBackground3D = lazy(() => import('./components/IceBlueBackground3D'));
import { AuthScreen } from './components/AuthScreen';
import { SignInFaceGate } from './components/SignInFaceGate';
import { ChangePasswordModal } from './components/ChangePasswordModal';
import { DashboardHome } from './components/DashboardHome';
import type { VerifiedAttendanceReceipt } from './lib/faceCapture';
import { VideoClassesModule } from './components/VideoClassesModule';
import { DigitalStudentId3D } from './components/DigitalStudentId3D';
import { AttendanceModule } from './components/AttendanceModule';
import { ResultsModule } from './components/ResultsModule';
import { LeaderboardModule } from './components/LeaderboardModule';
import { AcademyModule } from './components/AcademyModule';
import { CommunityModule } from './components/CommunityModule';
import { DiscussionsModule } from './components/DiscussionsModule';
import { ProjectsModule } from './components/ProjectsModule';
import { DoubtsModule, FeedbackModule } from './components/DoubtsAndFeedbackModule';
import { IndustryModule, NotificationsModule } from './components/IndustryAndNotificationsModule';
import { FacultyPortal, AdminPortal } from './components/PortalsModule';

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [pendingUser, setPendingUser] = useState<UserProfile | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [showChangePw, setShowChangePw] = useState(false);
  const [faceVerifiedAtSignIn, setFaceVerifiedAtSignIn] = useState(false);
  const [signInFaceReceipt, setSignInFaceReceipt] = useState<VerifiedAttendanceReceipt | null>(null);
  const [attendanceInitialTab, setAttendanceInitialTab] = useState<'qr' | 'face' | 'reports'>('qr');
  const [section, setSection] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Restore session across page refreshes via HttpOnly session cookie
  useEffect(() => {
    let active = true;
    apiFetch<{ user: UserProfile }>('/api/auth/me')
      .then((res) => {
        if (active && res.user) {
          setUser(res.user);
        }
      })
      .catch(() => {
        // No active session — stay on Sign In screen
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const backgroundLayer = (
    <Suspense
      fallback={
        <div
          aria-hidden="true"
          className="no-print cyber-grid-overlay pointer-events-none fixed inset-0 z-0 opacity-60"
        />
      }
    >
      <IceBlueBackground3D />
    </Suspense>
  );

  if (checkingSession) {
    return (
      <div className="relative min-h-screen flex items-center justify-center">
        {backgroundLayer}
        <div className="relative z-10 campus-surface rounded-2xl px-6 py-4 text-sm text-sky-100">
          Checking session...
        </div>
      </div>
    );
  }

  if (!user && pendingUser) {
    return (
      <div className="relative min-h-screen overflow-x-hidden">
        {backgroundLayer}
        <SignInFaceGate
          user={pendingUser}
          onComplete={({ verified, openFaceAttendance, receipt }) => {
            setFaceVerifiedAtSignIn(verified);
            setSignInFaceReceipt(receipt);
            setUser(pendingUser);
            setPendingUser(null);
            if (openFaceAttendance) {
              setAttendanceInitialTab('face');
              setSection('attendance');
            } else {
              setAttendanceInitialTab('qr');
              setSection('dashboard');
            }
          }}
          onCancel={() => {
            setAuthToken(null);
            setPendingUser(null);
            setFaceVerifiedAtSignIn(false);
            setSignInFaceReceipt(null);
          }}
        />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="relative min-h-screen overflow-x-hidden">
        {backgroundLayer}
        <AuthScreen
          onAuthenticated={(u) => {
            setPendingUser(u);
          }}
        />
      </div>
    );
  }

  const navItems: Array<{ id: NavSection; label: string; icon: typeof LayoutDashboard; roles?: string[] }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'video-classes', label: 'Online Classes', icon: Video },
    { id: 'attendance', label: 'Smart Attendance', icon: QrCode },
    { id: 'digital-id', label: '3D Student ID', icon: IdCard },
    { id: 'results', label: 'Semester Results', icon: GraduationCap },
    { id: 'leaderboard', label: '3D Leaderboard', icon: Trophy },
    { id: 'academy', label: 'Free Academy', icon: Code2 },
    { id: 'community', label: 'Community', icon: Users },
    { id: 'discussions', label: '3-Day Discussions', icon: MessagesSquare },
    { id: 'projects', label: 'AI Projects', icon: FolderKanban },
    { id: 'doubts', label: 'AI Doubts', icon: Sparkles },
    { id: 'feedback', label: 'Teacher Feedback', icon: MessageSquareHeart },
    { id: 'industry', label: 'Industry Hub', icon: Building2 },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'faculty-portal', label: 'Faculty Portal', icon: Briefcase, roles: ['faculty', 'admin'] },
    { id: 'admin-portal', label: 'Admin Portal', icon: ShieldCheck, roles: ['admin'] },
  ];

  const visibleNav = navItems.filter((item) => !item.roles || item.roles.includes(user.role));

  function handleLogout() {
    void apiLogout();
    setUser(null);
    setPendingUser(null);
    setShowChangePw(false);
    setFaceVerifiedAtSignIn(false);
    setSignInFaceReceipt(null);
    setAttendanceInitialTab('qr');
    setSection('dashboard');
  }

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="px-5 py-5 border-b border-cyan-400/20 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-400 to-cyan-300 flex items-center justify-center shadow-[0_0_20px_-4px_rgba(34,211,238,0.75)]">
            <Sparkles className="w-4 h-4 text-[#041126]" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight ice-gradient-text">
            StudyAI
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden text-sky-200 hover:text-cyan-300"
          aria-label="Close navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSection(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all whitespace-nowrap ${
                active
                  ? 'bg-gradient-to-r from-sky-500/90 to-cyan-400/90 text-white border border-cyan-200/40 shadow-[0_6px_20px_-8px_rgba(34,211,238,0.7)]'
                  : 'text-sky-100/80 hover:text-white hover:bg-sky-500/15 border border-transparent hover:border-cyan-400/20'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-cyan-300/80'}`} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-cyan-400/20 space-y-3">
        <div className="flex items-center gap-3 px-1">
          {user.avatar_url ? (
            <img
              src={user.avatar_url}
              alt={user.name}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-xl object-cover shrink-0 border border-cyan-300/40 shadow-[0_0_12px_-4px_rgba(34,211,238,0.5)]"
            />
          ) : (
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-500/30 to-cyan-400/25 border border-cyan-300/35 flex items-center justify-center text-xs font-bold text-cyan-100 shrink-0">
              {getInitials(user.name)}
            </div>
          )}
          <div className="min-w-0">
            <div className="text-xs font-semibold text-white truncate">{user.name}</div>
            <div className="text-xs text-sky-200/75 capitalize truncate">
              {user.role} {user.is_demo ? '· Demo' : ''}
            </div>
          </div>
        </div>
        {!user.is_demo && (
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setShowChangePw(true);
            }}
            className="ice-btn-ghost w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-semibold"
          >
            <KeyRound className="w-3.5 h-3.5" /> Change Password
          </button>
        )}
        <button
          type="button"
          onClick={handleLogout}
          className="ice-btn-ghost w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-semibold"
        >
          <LogOut className="w-3.5 h-3.5" /> Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="relative min-h-screen flex overflow-x-hidden text-sky-50">
      {backgroundLayer}

      {/* Desktop Deep Navy Glass Sidebar */}
      <aside className="no-print relative z-20 hidden lg:block w-64 shrink-0 border-r border-cyan-400/20 bg-[#041024]/78 sticky top-0 h-screen shadow-[4px_0_32px_-16px_rgba(34,211,238,0.28)]">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-[#020814]/65" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative z-10 w-64 max-w-[82vw] bg-[#05142d]/96 border-r border-cyan-400/25 h-full shadow-2xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col">
        {/* Clean Mobile Top Header */}
        <header className="no-print lg:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 border-b border-cyan-400/20 bg-[#041024]/86 shadow-lg">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="text-sky-100 hover:text-cyan-300 p-1"
            aria-label="Open navigation menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-display text-base font-bold ice-gradient-text">StudyAI</span>
          <button
            type="button"
            onClick={() => setSection('notifications')}
            className="text-sky-100 hover:text-cyan-300 p-1"
            aria-label="Open notifications"
          >
            <Bell className="w-5 h-5" />
          </button>
        </header>

        <main key={section} className="ice-page-enter ice-theme-content flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {section === 'dashboard' && <DashboardHome user={user} onNavigate={setSection} />}
          {section === 'video-classes' && <VideoClassesModule user={user} />}
          {section === 'digital-id' && <DigitalStudentId3D user={user} />}
          {section === 'attendance' && (
            <AttendanceModule
              user={user}
              initialTab={attendanceInitialTab}
              signInVerified={faceVerifiedAtSignIn}
              signInReceipt={signInFaceReceipt}
            />
          )}
          {section === 'results' && <ResultsModule />}
          {section === 'leaderboard' && <LeaderboardModule />}
          {section === 'academy' && <AcademyModule user={user} />}
          {section === 'community' && <CommunityModule user={user} onUserUpdated={setUser} />}
          {section === 'discussions' && <DiscussionsModule />}
          {section === 'projects' && <ProjectsModule />}
          {section === 'doubts' && <DoubtsModule user={user} />}
          {section === 'feedback' && <FeedbackModule user={user} />}
          {section === 'industry' && <IndustryModule user={user} onUserUpdated={setUser} />}
          {section === 'notifications' && <NotificationsModule />}
          {section === 'faculty-portal' && (user.role === 'faculty' || user.role === 'admin') && <FacultyPortal />}
          {section === 'admin-portal' && user.role === 'admin' && <AdminPortal />}
        </main>
      </div>
      {showChangePw && <ChangePasswordModal onClose={() => setShowChangePw(false)} />}
    </div>
  );
}
