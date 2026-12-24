import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ShieldCheck,
  Building2,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  RefreshCw,
  GraduationCap,
  Briefcase,
  Video,
  ScanFace,
  Sparkles,
} from 'lucide-react';
import { apiFetch, getInitials, setAuthToken } from '../lib/api';
import type { College, DemoAccount, UserProfile } from '../types';

interface AuthScreenProps {
  onAuthenticated: (user: UserProfile) => void;
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [portalRole, setPortalRole] = useState<'student' | 'faculty'>('student');
  const [mode, setMode] = useState<'signin' | 'register' | 'forgot'>('signin');
  const [regStep, setRegStep] = useState<1 | 2 | 3 | 4>(1);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([]);
  const [demoLoading, setDemoLoading] = useState(true);
  const [demoError, setDemoError] = useState('');
  const [showAllDemos, setShowAllDemos] = useState(false);
  const [colleges, setColleges] = useState<College[]>([]);
  const [collegeSearch, setCollegeSearch] = useState('');
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [activeDemoId, setActiveDemoId] = useState<number | null>(null);

  // Sign-in fields
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPw, setShowLoginPw] = useState(false);

  // Forgot / Reset Password fields
  const [fpEmail, setFpEmail] = useState('');
  const [fpIdentifier, setFpIdentifier] = useState('');
  const [fpResetCode, setFpResetCode] = useState('');
  const [fpNewPassword, setFpNewPassword] = useState('');
  const [fpStep, setFpStep] = useState<'request' | 'reset'>('request');

  // Shared registration fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showRegPw, setShowRegPw] = useState(false);
  const [collegeId, setCollegeId] = useState<number>(1);
  const [department, setDepartment] = useState('Computer Science & Engineering');
  const [branch, setBranch] = useState('CSE - AI & ML');
  const [course, setCourse] = useState('B.Tech');
  const [regulation, setRegulation] = useState('R22');
  const [academicYear, setAcademicYear] = useState('1st Year');
  const [semester, setSemester] = useState(1);
  const [rollNumber, setRollNumber] = useState('');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [admissionYear, setAdmissionYear] = useState(2026);
  const [officialEmail, setOfficialEmail] = useState('');
  const [guardianConsent, setGuardianConsent] = useState(false);
  const [digilockerChoice, setDigilockerChoice] = useState<'skip' | 'connect'>('skip');
  const [digilockerConsent, setDigilockerConsent] = useState(false);

  // Request new institution inline drawer
  const [showReqCollege, setShowReqCollege] = useState(false);
  const [reqCollegeName, setReqCollegeName] = useState('');
  const [reqUniversity, setReqUniversity] = useState('');
  const [reqState, setReqState] = useState('');
  const [reqCode, setReqCode] = useState('');
  const [reqSuccess, setReqSuccess] = useState('');

  const loadBootstrapData = useCallback(async () => {
    setDemoLoading(true);
    setDemoError('');
    try {
      const [demoRes, collegeRes] = await Promise.all([
        apiFetch<{ accounts: DemoAccount[] }>('/api/auth/demo-accounts'),
        apiFetch<{ colleges: College[] }>('/api/colleges'),
      ]);
      setDemoAccounts(demoRes.accounts || []);
      setColleges(collegeRes.colleges || []);
      if (collegeRes.colleges?.[0]) {
        setCollegeId((prev) =>
          collegeRes.colleges.some((c) => c.id === prev) ? prev : collegeRes.colleges[0].id
        );
      }
    } catch (err) {
      setDemoError((err as Error).message || 'Could not reach the StudyAI server. Please retry.');
    } finally {
      setDemoLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBootstrapData();
  }, [loadBootstrapData]);

  const filteredColleges = colleges.filter((c) => {
    const q = collegeSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.university.toLowerCase().includes(q) ||
      c.state.toLowerCase().includes(q) ||
      c.code.toLowerCase().includes(q)
    );
  });

  const matchedDemoByEmail = demoAccounts.find(
    (acc) => acc.email.toLowerCase() === loginEmail.trim().toLowerCase()
  );

  const displayedDemos = showAllDemos
    ? demoAccounts
    : portalRole === 'student'
      ? demoAccounts.filter((a) => a.role === 'student')
      : demoAccounts.filter((a) => a.role === 'faculty' || a.role === 'admin');

  async function handleDemoLogin(userId: number) {
    setError('');
    setSuccessMsg('');
    setLoading(true);
    setActiveDemoId(userId);
    try {
      const data = await apiFetch<{ token: string; user: UserProfile; message?: string }>('/api/auth/demo-login', {
        method: 'POST',
        body: JSON.stringify({ userId }),
      });
      setAuthToken(data.token);
      setSuccessMsg(data.message || 'Login successful. Redirecting to dashboard.');
      onAuthenticated(data.user);
    } catch (e) {
      setError((e as Error).message || 'Unable to open demo profile.');
    } finally {
      setLoading(false);
      setActiveDemoId(null);
    }
  }

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    const cleanEmail = loginEmail.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (matchedDemoByEmail) {
      await handleDemoLogin(matchedDemoByEmail.id);
      return;
    }
    if (!loginPassword) {
      setError('Please enter your password.');
      return;
    }
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: UserProfile; message?: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: cleanEmail,
          password: loginPassword,
          portalRole,
        }),
      });
      setAuthToken(data.token);
      setSuccessMsg(data.message || 'Login successful. Redirecting to dashboard.');
      onAuthenticated(data.user);
    } catch (err) {
      setError((err as Error).message || 'Invalid email or password.');
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotRequest(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (!fpEmail.trim().includes('@') || !fpIdentifier.trim()) {
      setError('Enter your registered email and Roll Number / Registration No. / Faculty ID.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ resetCode: string; message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({
          email: fpEmail.trim(),
          identifier: fpIdentifier.trim(),
        }),
      });
      setFpResetCode(res.resetCode);
      setFpStep('reset');
      setSuccessMsg(res.message);
    } catch (err) {
      setError((err as Error).message || 'Could not verify account.');
    } finally {
      setLoading(false);
    }
  }

  async function handleResetSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (!fpResetCode.trim() || fpNewPassword.length < 8) {
      setError('Enter the reset code and a new password of at least 8 characters.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          email: fpEmail.trim(),
          resetCode: fpResetCode.trim(),
          newPassword: fpNewPassword,
        }),
      });
      setSuccessMsg(res.message);
      setLoginEmail(fpEmail.trim());
      setLoginPassword('');
      setFpResetCode('');
      setFpNewPassword('');
      setFpStep('request');
      setMode('signin');
    } catch (err) {
      setError((err as Error).message || 'Password reset failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegisterComplete() {
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: UserProfile; message?: string }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          password,
          role: portalRole,
          collegeId,
          department: department.trim(),
          branch: portalRole === 'faculty' ? branch.trim() || 'Faculty' : branch.trim(),
          course: portalRole === 'faculty' ? 'Faculty' : course.trim(),
          regulation: regulation.trim(),
          academicYear: portalRole === 'faculty' ? 'Faculty' : academicYear,
          semester,
          rollNumber: rollNumber.trim(),
          registrationNumber: registrationNumber.trim(),
          admissionYear,
          officialEmail: officialEmail.trim(),
          digilockerChoice: portalRole === 'faculty' ? 'skip' : digilockerChoice,
          digilockerConsent: portalRole === 'faculty' ? false : digilockerConsent,
          guardianConsent: portalRole === 'faculty' ? false : guardianConsent,
        }),
      });
      setAuthToken(data.token);
      setSuccessMsg(data.message || 'Account created successfully.');
      onAuthenticated(data.user);
    } catch (err) {
      setError((err as Error).message || 'Unable to complete registration.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestCollege(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setReqSuccess('');
    try {
      await apiFetch('/api/colleges/request', {
        method: 'POST',
        body: JSON.stringify({
          name: reqCollegeName,
          university: reqUniversity,
          state: reqState,
          code: reqCode,
        }),
      });
      setReqSuccess('Institution registration request submitted for administrator review.');
      setReqCollegeName('');
      setReqUniversity('');
      setReqState('');
      setReqCode('');
      const refreshed = await apiFetch<{ colleges: College[] }>('/api/colleges');
      setColleges(refreshed.colleges);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="relative z-10 min-h-screen w-full grid grid-cols-1 lg:grid-cols-12">
      {/* Left Hero Column — Luminous Glass Showcase */}
      <div className="lg:col-span-6 flex flex-col justify-between p-8 sm:p-10 lg:p-14">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-500 to-cyan-400 flex items-center justify-center shadow-lg shadow-sky-400/30">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <span className="font-display text-2xl font-bold tracking-tight text-[#0b2545]">
              StudyAI
            </span>
          </div>
          <span className="text-xs font-medium text-sky-800 bg-white/75 border border-sky-200/80 px-3 py-1 rounded-full">
            Smart Campus Edition
          </span>
        </div>

        <div className="my-10 lg:my-0 max-w-xl space-y-6">
          <p className="text-sm font-semibold text-sky-700 tracking-wide uppercase">
            Unified Student &amp; Faculty Platform
          </p>
          <h1
            className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold leading-tight text-[#0b2545]"
            style={{ textWrap: 'balance' }}
          >
            Crystal-clear learning, live classes, and secure campus identity.
          </h1>
          <p className="text-[#24476b] text-base leading-relaxed">
            Attend interactive online video classes, verify attendance with encrypted facial liveness
            or rotating 30-second QR codes, explore 16 free programming paths, and collaborate
            seamlessly across Student, Faculty, and Admin portals.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-2">
            <div className="campus-surface ice-card-hover rounded-2xl p-4">
              <Video className="w-5 h-5 text-sky-600 mb-2" />
              <div className="font-display text-sm font-bold text-[#0b2545]">Live Classes</div>
              <div className="text-xs text-[#486581] mt-0.5">Video, screen share &amp; replays</div>
            </div>
            <div className="campus-surface ice-card-hover rounded-2xl p-4">
              <ScanFace className="w-5 h-5 text-cyan-600 mb-2" />
              <div className="font-display text-sm font-bold text-[#0b2545]">Smart Attendance</div>
              <div className="text-xs text-[#486581] mt-0.5">Encrypted face + QR fallback</div>
            </div>
            <div className="campus-surface ice-card-hover rounded-2xl p-4">
              <ShieldCheck className="w-5 h-5 text-sky-600 mb-2" />
              <div className="font-display text-sm font-bold text-[#0b2545]">Role Portals</div>
              <div className="text-xs text-[#486581] mt-0.5">Student, Faculty &amp; Admin</div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-6 border-t border-sky-200/70 pt-6 max-w-lg">
          <div>
            <div className="font-display text-2xl font-bold ice-gradient-text tabular-nums">16</div>
            <div className="text-xs text-[#486581] mt-1">Academy Paths</div>
          </div>
          <div>
            <div className="font-display text-2xl font-bold ice-gradient-text tabular-nums">AES-256</div>
            <div className="text-xs text-[#486581] mt-1">Biometric Privacy</div>
          </div>
          <div>
            <div className="font-display text-2xl font-bold ice-gradient-text tabular-nums">3</div>
            <div className="text-xs text-[#486581] mt-1">Dedicated Portals</div>
          </div>
        </div>
      </div>

      {/* Right Glass Sign-In & Registration Column */}
      <div className="lg:col-span-6 flex items-center justify-center p-5 sm:p-8 lg:p-12">
        <div className="w-full max-w-lg ice-page-enter space-y-5">
          {/* Student / Faculty Portal Selector */}
          <div className="campus-surface rounded-2xl p-1.5 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                setPortalRole('student');
                setRegStep(1);
                setError('');
              }}
              className={`py-2.5 px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-all whitespace-nowrap ${
                portalRole === 'student'
                  ? 'ice-btn-primary'
                  : 'text-[#335474] hover:bg-white/70'
              }`}
            >
              <GraduationCap className="w-4 h-4 shrink-0" />
              Student Login
            </button>
            <button
              type="button"
              onClick={() => {
                setPortalRole('faculty');
                setRegStep(1);
                setError('');
              }}
              className={`py-2.5 px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-all whitespace-nowrap ${
                portalRole === 'faculty'
                  ? 'ice-btn-primary'
                  : 'text-[#335474] hover:bg-white/70'
              }`}
            >
              <Briefcase className="w-4 h-4 shrink-0" />
              Faculty Login
            </button>
          </div>

          {/* Sign In / Register Switch */}
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setError('');
                }}
                className={`text-sm font-semibold pb-1 border-b-2 transition-colors whitespace-nowrap ${
                  mode === 'signin'
                    ? 'text-sky-700 border-sky-500'
                    : 'text-[#5c7a99] border-transparent hover:text-[#0b2545]'
                }`}
              >
                Sign In
              </button>
              <span className="text-sky-300">|</span>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setRegStep(1);
                  setError('');
                }}
                className={`text-sm font-semibold pb-1 border-b-2 transition-colors whitespace-nowrap ${
                  mode === 'register'
                    ? 'text-sky-700 border-sky-500'
                    : 'text-[#5c7a99] border-transparent hover:text-[#0b2545]'
                }`}
              >
                {portalRole === 'faculty' ? 'Create Faculty Account' : 'Student Onboarding'}
              </button>
            </div>
            <span className="text-xs text-sky-700 font-medium capitalize">
              {portalRole} portal
            </span>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-300 bg-rose-50/90 px-4 py-3 text-sm text-rose-800 flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="rounded-xl border border-emerald-300 bg-emerald-50/90 px-4 py-3 text-sm text-emerald-800 flex items-start gap-2.5"
            >
              <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {mode === 'forgot' ? (
            <div className="campus-surface rounded-2xl p-6 space-y-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[#0b2545]">
                  Recover Account Password
                </h2>
                <p className="text-sm text-[#486581] mt-1">
                  {fpStep === 'request'
                    ? 'Verify your registered email and Roll Number / Registration No. / Faculty ID to generate a one-time reset code.'
                    : 'Enter your one-time reset code (valid for 15 minutes) and choose a new password.'}
                </p>
              </div>

              {fpStep === 'request' ? (
                <form onSubmit={handleForgotRequest} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-medium text-[#335474] mb-1">Registered Email</label>
                    <input
                      type="email"
                      required
                      value={fpEmail}
                      onChange={(e) => setFpEmail(e.target.value)}
                      placeholder="your-email@college.edu"
                      className="ice-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#335474] mb-1">
                      Roll Number / Registration No. / Faculty ID
                    </label>
                    <input
                      type="text"
                      required
                      value={fpIdentifier}
                      onChange={(e) => setFpIdentifier(e.target.value)}
                      placeholder="e.g. 26CS108 or FAC-CSE-21"
                      className="ice-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="ice-btn-primary w-full py-2.5 px-4 rounded-xl text-sm font-semibold disabled:opacity-60"
                  >
                    {loading ? 'Verifying...' : 'Verify & Get Reset Code'}
                  </button>
                  <div className="text-center pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setFpStep('reset');
                        setError('');
                        setSuccessMsg('');
                      }}
                      className="text-xs font-medium text-sky-700 hover:text-sky-900 underline underline-offset-4"
                    >
                      Already have a reset code from an Admin? Enter it here
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleResetSubmit} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-medium text-[#335474] mb-1">Registered Email</label>
                    <input
                      type="email"
                      required
                      value={fpEmail}
                      onChange={(e) => setFpEmail(e.target.value)}
                      className="ice-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#335474] mb-1">One-Time Reset Code</label>
                    <input
                      type="text"
                      required
                      value={fpResetCode}
                      onChange={(e) => setFpResetCode(e.target.value.toUpperCase())}
                      placeholder="12-character code"
                      className="ice-input w-full rounded-xl px-3.5 py-2.5 text-sm font-mono tracking-wider"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#335474] mb-1">
                      New Password (min 8 characters)
                    </label>
                    <input
                      type="password"
                      autoComplete="new-password"
                      required
                      value={fpNewPassword}
                      onChange={(e) => setFpNewPassword(e.target.value)}
                      placeholder="Create a new strong password"
                      className="ice-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="ice-btn-primary w-full py-2.5 px-4 rounded-xl text-sm font-semibold disabled:opacity-60"
                  >
                    {loading ? 'Resetting...' : 'Set New Password'}
                  </button>
                </form>
              )}

              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setFpStep('request');
                  setError('');
                  setSuccessMsg('');
                }}
                className="ice-btn-ghost w-full py-2 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Back to Sign In
              </button>
            </div>
          ) : mode === 'signin' ? (
            <div className="space-y-5">
              <form onSubmit={handleSignIn} className="campus-surface rounded-2xl p-6 space-y-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-[#0b2545]">
                    {portalRole === 'faculty' ? 'Faculty & Staff Sign In' : 'Student Sign In'}
                  </h2>
                  <p className="text-sm text-[#486581] mt-1">
                    {portalRole === 'faculty'
                      ? 'Access your online classes, attendance management, marks, and live doubts.'
                      : 'Sign in with your StudyAI email, or select a sample profile below to enter instantly.'}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#335474] mb-1.5">
                    {portalRole === 'faculty' ? 'Faculty / Official Email' : 'Email Address'}
                  </label>
                  <input
                    type="email"
                    autoComplete="email"
                    required
                    value={loginEmail}
                    onChange={(e) => {
                      setLoginEmail(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder={portalRole === 'faculty' ? 'faculty@college.edu' : 'student@college.edu'}
                    className="ice-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                  />
                  {matchedDemoByEmail && (
                    <div className="mt-2 rounded-lg border border-sky-300 bg-sky-50/90 px-3 py-2 text-xs text-sky-900 flex items-center justify-between gap-2">
                      <span>Sample profile detected ({matchedDemoByEmail.name}). No password required.</span>
                      <button
                        type="button"
                        onClick={() => handleDemoLogin(matchedDemoByEmail.id)}
                        disabled={loading}
                        className="shrink-0 font-semibold text-sky-700 underline underline-offset-2 hover:text-sky-900 whitespace-nowrap"
                      >
                        Enter now
                      </button>
                    </div>
                  )}
                </div>

                {!matchedDemoByEmail && (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-medium text-[#335474]">Password</label>
                      <button
                        type="button"
                        onClick={() => {
                          setFpEmail(loginEmail.trim());
                          setFpStep('request');
                          setError('');
                          setSuccessMsg('');
                          setMode('forgot');
                        }}
                        className="text-xs font-medium text-sky-700 hover:text-sky-900 underline underline-offset-2"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        type={showLoginPw ? 'text' : 'password'}
                        autoComplete="current-password"
                        required={!matchedDemoByEmail}
                        value={loginPassword}
                        onChange={(e) => {
                          setLoginPassword(e.target.value);
                          if (error) setError('');
                        }}
                        placeholder="Enter your password"
                        className="ice-input w-full rounded-xl pl-3.5 pr-10 py-2.5 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPw((v) => !v)}
                        aria-label={showLoginPw ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#5c7a99] hover:text-sky-700"
                      >
                        {showLoginPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="ice-btn-primary w-full py-2.5 px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60 whitespace-nowrap"
                >
                  {loading
                    ? 'Signing in...'
                    : matchedDemoByEmail
                      ? `Continue as ${matchedDemoByEmail.name}`
                      : `Sign In as ${portalRole === 'faculty' ? 'Faculty' : 'Student'}`}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              {/* Quick Demo Profiles */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <span className="text-xs font-semibold text-[#16324f]">
                    {showAllDemos
                      ? 'All Sample Campus Profiles'
                      : portalRole === 'faculty'
                        ? 'Sample Faculty & Admin Profiles'
                        : 'Sample Student Profiles'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAllDemos((v) => !v)}
                    className="text-xs font-medium text-sky-700 hover:text-sky-900 underline underline-offset-4 whitespace-nowrap"
                  >
                    {showAllDemos ? 'Filter by role' : 'Show all roles'}
                  </button>
                </div>

                {demoLoading ? (
                  <div className="campus-surface rounded-xl px-4 py-6 text-center text-xs text-[#486581]">
                    Loading campus profiles...
                  </div>
                ) : demoError ? (
                  <div className="rounded-xl border border-amber-300 bg-amber-50/90 px-4 py-3.5 flex items-center justify-between gap-3">
                    <span className="text-xs text-amber-900">{demoError}</span>
                    <button
                      type="button"
                      onClick={loadBootstrapData}
                      className="ice-btn-ghost shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Retry
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {displayedDemos.map((acc) => (
                      <button
                        key={acc.id}
                        type="button"
                        disabled={loading}
                        onClick={() => handleDemoLogin(acc.id)}
                        className="campus-surface ice-card-hover text-left p-3 rounded-xl flex items-center gap-3 disabled:opacity-60"
                      >
                        {acc.avatar_url ? (
                          <img
                            src={acc.avatar_url}
                            alt={acc.name}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-xl object-cover shrink-0 border border-white shadow-sm"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-100 to-cyan-100 border border-sky-200 flex items-center justify-center text-xs font-bold text-sky-800 shrink-0">
                            {getInitials(acc.name)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#0b2545] truncate">
                            {activeDemoId === acc.id ? `Opening ${acc.name}...` : acc.name}
                          </div>
                          <div className="text-xs text-[#486581] truncate capitalize">
                            {acc.role} · {acc.roll_number || acc.department}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="campus-surface rounded-2xl p-6 space-y-5">
              {/* Step progress indicator */}
              <div className="flex items-center justify-between text-xs text-[#486581] border-b border-sky-200/70 pb-3">
                <span className="text-[#0b2545] font-semibold">
                  {portalRole === 'faculty'
                    ? `Step ${Math.min(regStep, 2)} of 2 · ${regStep === 1 ? 'Faculty Account' : 'Department & ID'}`
                    : `Step ${regStep} of 4 · ${
                        regStep === 1
                          ? 'Account Details'
                          : regStep === 2
                            ? 'College Selection'
                            : regStep === 3
                              ? 'Academic Verification'
                              : 'DigiLocker Consent'
                      }`}
                </span>
                <div className="flex items-center gap-1.5">
                  {(portalRole === 'faculty' ? [1, 2] : [1, 2, 3, 4]).map((s) => (
                    <span
                      key={s}
                      className={`h-1.5 w-6 rounded-full ${
                        s <= regStep ? 'bg-gradient-to-r from-sky-500 to-cyan-400' : 'bg-sky-200/80'
                      }`}
                    />
                  ))}
                </div>
              </div>

              {regStep === 1 && (
                <div className="space-y-4">
                  <div className="text-xs text-[#24476b] flex items-start gap-2 bg-sky-50/90 p-3 rounded-xl border border-sky-200">
                    <ShieldCheck className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                    <span>
                      Create a dedicated StudyAI password below. Your account credentials are hashed securely on the server.
                    </span>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#335474] mb-1.5">Full Name</label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder={portalRole === 'faculty' ? 'Dr. / Prof. Full Name' : 'Enter your full name'}
                      className="ice-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#335474] mb-1.5">
                      {portalRole === 'faculty' ? 'Faculty Email' : 'Email (Gmail or College Email)'}
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={portalRole === 'faculty' ? 'prof@college.edu' : 'you@gmail.com'}
                      className="ice-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#335474] mb-1.5">
                      Password (min 8 characters)
                    </label>
                    <div className="relative">
                      <input
                        type={showRegPw ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Create a strong password"
                        className="ice-input w-full rounded-xl pl-3.5 pr-10 py-2.5 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPw((v) => !v)}
                        aria-label={showRegPw ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#5c7a99] hover:text-sky-700"
                      >
                        {showRegPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!name.trim() || !email.includes('@') || password.length < 8) {
                        setError('Enter your name, a valid email, and a password of at least 8 characters.');
                        return;
                      }
                      setError('');
                      setRegStep(2);
                    }}
                    className="ice-btn-primary w-full py-2.5 px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2"
                  >
                    Continue
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              )}

              {regStep === 2 && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-[#335474] mb-1.5">
                      Select Registered College / University
                    </label>
                    <input
                      type="text"
                      value={collegeSearch}
                      onChange={(e) => setCollegeSearch(e.target.value)}
                      placeholder="Search by college, university, state, or code"
                      className="ice-input w-full rounded-xl px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div className="max-h-36 overflow-y-auto space-y-2 pr-1">
                    {filteredColleges.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setCollegeId(c.id)}
                        className={`w-full text-left p-3 rounded-xl border transition-colors ${
                          collegeId === c.id
                            ? 'bg-sky-50 border-sky-500 text-[#0b2545]'
                            : 'bg-white/75 border-sky-200/70 text-[#24476b] hover:border-sky-300'
                        }`}
                      >
                        <div className="text-sm font-semibold">{c.name}</div>
                        <div className="text-xs text-[#486581] mt-0.5">
                          {c.university} · {c.state} · {c.code}
                        </div>
                      </button>
                    ))}
                  </div>

                  {portalRole === 'faculty' ? (
                    <div className="space-y-3 pt-1">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-[#335474] mb-1">Department</label>
                          <input
                            value={department}
                            onChange={(e) => setDepartment(e.target.value)}
                            className="ice-input w-full rounded-xl px-3 py-2 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#335474] mb-1">Faculty / Employee ID</label>
                          <input
                            value={rollNumber}
                            onChange={(e) => setRollNumber(e.target.value)}
                            placeholder="e.g. FAC-CSE-21"
                            className="ice-input w-full rounded-xl px-3 py-2 text-sm"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#335474] mb-1">Specialization</label>
                        <input
                          value={branch}
                          onChange={(e) => setBranch(e.target.value)}
                          placeholder="e.g. Artificial Intelligence"
                          className="ice-input w-full rounded-xl px-3 py-2 text-sm"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-3 pt-2">
                        <button
                          type="button"
                          onClick={() => setRegStep(1)}
                          className="ice-btn-ghost py-2 px-4 rounded-xl text-sm font-medium flex items-center gap-1"
                        >
                          <ChevronLeft className="w-4 h-4" /> Back
                        </button>
                        <button
                          type="button"
                          disabled={loading}
                          onClick={handleRegisterComplete}
                          className="ice-btn-primary py-2.5 px-5 rounded-xl text-sm font-semibold flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <Check className="w-4 h-4" />
                          {loading ? 'Creating...' : 'Create Faculty Account'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setShowReqCollege((v) => !v)}
                        className="text-xs font-medium text-sky-700 hover:text-sky-900 underline underline-offset-4"
                      >
                        Institution not listed? Request registration
                      </button>

                      {showReqCollege && (
                        <form onSubmit={handleRequestCollege} className="space-y-2.5 pt-2 border-t border-sky-200/70">
                          {reqSuccess && <p className="text-xs text-emerald-700">{reqSuccess}</p>}
                          <input type="text" required placeholder="College name" value={reqCollegeName} onChange={(e) => setReqCollegeName(e.target.value)} className="ice-input w-full rounded-lg px-3 py-2 text-xs" />
                          <input type="text" required placeholder="Affiliated university" value={reqUniversity} onChange={(e) => setReqUniversity(e.target.value)} className="ice-input w-full rounded-lg px-3 py-2 text-xs" />
                          <div className="grid grid-cols-2 gap-2">
                            <input type="text" required placeholder="State" value={reqState} onChange={(e) => setReqState(e.target.value)} className="ice-input rounded-lg px-3 py-2 text-xs" />
                            <input type="text" required placeholder="Short code" value={reqCode} onChange={(e) => setReqCode(e.target.value)} className="ice-input rounded-lg px-3 py-2 text-xs" />
                          </div>
                          <button type="submit" className="ice-btn-ghost py-1.5 px-3 rounded-lg text-xs font-medium flex items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5" /> Submit Request
                          </button>
                        </form>
                      )}

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-[#335474] mb-1">Course</label>
                          <input value={course} onChange={(e) => setCourse(e.target.value)} className="ice-input w-full rounded-xl px-3 py-2 text-sm" />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#335474] mb-1">Regulation</label>
                          <input value={regulation} onChange={(e) => setRegulation(e.target.value)} className="ice-input w-full rounded-xl px-3 py-2 text-sm" />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#335474] mb-1">Department</label>
                          <input value={department} onChange={(e) => setDepartment(e.target.value)} className="ice-input w-full rounded-xl px-3 py-2 text-sm" />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#335474] mb-1">Branch</label>
                          <input value={branch} onChange={(e) => setBranch(e.target.value)} className="ice-input w-full rounded-xl px-3 py-2 text-sm" />
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-3 pt-1">
                        <button type="button" onClick={() => setRegStep(1)} className="ice-btn-ghost py-2 px-4 rounded-xl text-sm font-medium flex items-center gap-1">
                          <ChevronLeft className="w-4 h-4" /> Back
                        </button>
                        <button type="button" onClick={() => setRegStep(3)} className="ice-btn-primary py-2 px-5 rounded-xl text-sm font-semibold flex items-center gap-1.5">
                          Next <ArrowRight className="w-4 h-4" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

              {portalRole === 'student' && regStep === 3 && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#335474] mb-1">Roll Number</label>
                      <input value={rollNumber} onChange={(e) => setRollNumber(e.target.value)} placeholder="e.g. 26CS108" className="ice-input w-full rounded-xl px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#335474] mb-1">Registration No.</label>
                      <input value={registrationNumber} onChange={(e) => setRegistrationNumber(e.target.value)} placeholder="e.g. REG26-108" className="ice-input w-full rounded-xl px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#335474] mb-1">Academic Year</label>
                      <select value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} className="ice-input w-full rounded-xl px-3 py-2 text-sm">
                        <option>1st Year</option>
                        <option>2nd Year</option>
                        <option>3rd Year</option>
                        <option>4th Year</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#335474] mb-1">Semester</label>
                      <select value={semester} onChange={(e) => setSemester(Number(e.target.value))} className="ice-input w-full rounded-xl px-3 py-2 text-sm">
                        {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                          <option key={s} value={s}>Semester {s}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#335474] mb-1">Admission Year</label>
                      <input type="number" value={admissionYear} onChange={(e) => setAdmissionYear(Number(e.target.value))} className="ice-input w-full rounded-xl px-3 py-2 text-sm tabular-nums" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#335474] mb-1">College Email (Opt)</label>
                      <input type="email" value={officialEmail} onChange={(e) => setOfficialEmail(e.target.value)} placeholder="roll@college.edu" className="ice-input w-full rounded-xl px-3 py-2 text-sm" />
                    </div>
                  </div>
                  <label className="flex items-start gap-2.5 text-xs text-[#24476b] cursor-pointer">
                    <input type="checkbox" checked={guardianConsent} onChange={(e) => setGuardianConsent(e.target.checked)} className="mt-0.5 accent-sky-600" />
                    <span>
                      I acknowledge the StudyAI privacy notice. If under 18, parent/guardian consent has been obtained.
                    </span>
                  </label>
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <button type="button" onClick={() => setRegStep(2)} className="ice-btn-ghost py-2 px-4 rounded-xl text-sm font-medium flex items-center gap-1">
                      <ChevronLeft className="w-4 h-4" /> Back
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const cleanOfficial = officialEmail.trim();
                        if (cleanOfficial && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanOfficial)) {
                          setError('Please enter a valid official college email or leave it blank.');
                          return;
                        }
                        setError('');
                        setRegStep(4);
                      }}
                      className="ice-btn-primary py-2 px-5 rounded-xl text-sm font-semibold flex items-center gap-1.5"
                    >
                      Next <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {portalRole === 'student' && regStep === 4 && (
                <div className="space-y-4">
                  <div>
                    <h3 className="font-display text-base font-bold text-[#0b2545]">
                      Optional DigiLocker Consent
                    </h3>
                    <p className="text-xs text-[#486581] mt-1">
                      StudyAI never asks for your DigiLocker password or OTP. Official authorization is consent-based only.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setDigilockerChoice('connect')}
                      className={`text-left p-3.5 rounded-xl border transition-colors ${
                        digilockerChoice === 'connect' ? 'bg-sky-50 border-sky-500 text-[#0b2545]' : 'bg-white/75 border-sky-200 text-[#335474]'
                      }`}
                    >
                      <div className="text-sm font-semibold">Yes, connect DigiLocker (Consent Flow)</div>
                      <div className="text-xs text-[#486581] mt-0.5">Logs consent for future official API authorization.</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDigilockerChoice('skip');
                        setDigilockerConsent(false);
                      }}
                      className={`text-left p-3.5 rounded-xl border transition-colors ${
                        digilockerChoice === 'skip' ? 'bg-sky-50 border-sky-500 text-[#0b2545]' : 'bg-white/75 border-sky-200 text-[#335474]'
                      }`}
                    >
                      <div className="text-sm font-semibold">Skip for now</div>
                      <div className="text-xs text-[#486581] mt-0.5">Continue immediately to your dashboard.</div>
                    </button>
                  </div>

                  {digilockerChoice === 'connect' && (
                    <label className="flex items-start gap-2.5 text-xs text-[#24476b] cursor-pointer bg-sky-50/90 p-3 rounded-xl border border-sky-200">
                      <input type="checkbox" checked={digilockerConsent} onChange={(e) => setDigilockerConsent(e.target.checked)} className="mt-0.5 accent-sky-600" />
                      <span>I explicitly consent to link academic records via official DigiLocker APIs once active.</span>
                    </label>
                  )}

                  <div className="flex items-center gap-2 text-xs text-[#486581]">
                    <Lock className="w-3.5 h-3.5 text-sky-600" />
                    <span>New accounts start as Pending Verification until confirmed by administration.</span>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <button type="button" onClick={() => setRegStep(3)} className="ice-btn-ghost py-2 px-4 rounded-xl text-sm font-medium flex items-center gap-1">
                      <ChevronLeft className="w-4 h-4" /> Back
                    </button>
                    <button
                      type="button"
                      disabled={loading || (digilockerChoice === 'connect' && !digilockerConsent)}
                      onClick={handleRegisterComplete}
                      className="ice-btn-primary py-2.5 px-5 rounded-xl text-sm font-semibold flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Check className="w-4 h-4" />
                      {loading ? 'Creating Profile...' : 'Complete Registration'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
