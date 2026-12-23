import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  ScanFace,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Lock,
  VideoOff,
  RefreshCw,
  Sun,
  FlipHorizontal,
  ArrowRight,
  LogOut,
  Link2,
} from 'lucide-react';
import { apiFetch, getInitials } from '../lib/api';
import {
  captureFrameGrid,
  describeCameraError,
  performTwoFrameFaceScan,
  requestCameraStream,
  waitForVideoReady,
  type CameraPermissionState,
  type LightingState,
  type VerifiedAttendanceReceipt,
} from '../lib/faceCapture';
import type { UserProfile } from '../types';

export interface SignInFaceResult {
  verified: boolean;
  openFaceAttendance: boolean;
  receipt: VerifiedAttendanceReceipt | null;
}

interface SignInFaceGateProps {
  user: UserProfile;
  onComplete: (result: SignInFaceResult) => void;
  onCancel: () => void;
}

interface ActiveSessionOption {
  id: number;
  subject_code: string;
  topic: string;
  room: string;
  is_active: number;
}

export function SignInFaceGate({ user, onComplete, onCancel }: SignInFaceGateProps) {
  const [loadingInit, setLoadingInit] = useState(true);
  const [enrolled, setEnrolled] = useState(false);
  const [needsReenroll, setNeedsReenroll] = useState(false);
  const [liveSessions, setLiveSessions] = useState<ActiveSessionOption[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<number>(0);
  const [autoMarkAttendance, setAutoMarkAttendance] = useState(user.role === 'student');

  const [consentChecked, setConsentChecked] = useState(false);
  const [guardianConsent, setGuardianConsent] = useState(false);

  const [permissionState, setPermissionState] = useState<CameraPermissionState>('checking');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [mirrorPreview, setMirrorPreview] = useState(true);
  const [startingCamera, setStartingCamera] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [resolutionLabel, setResolutionLabel] = useState('');
  const [lightingState, setLightingState] = useState<LightingState>('idle');

  const [busy, setBusy] = useState(false);
  const [scanHint, setScanHint] = useState('');
  const [scanProgress, setScanProgress] = useState(0);
  const [error, setError] = useState('');
  const [verifiedMessage, setVerifiedMessage] = useState('');
  const [verifiedReceipt, setVerifiedReceipt] = useState<VerifiedAttendanceReceipt | null>(null);
  const [isVerified, setIsVerified] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sampleTimerRef = useRef<number | null>(null);

  const stopLightingMonitor = useCallback(() => {
    if (sampleTimerRef.current !== null) {
      window.clearInterval(sampleTimerRef.current);
      sampleTimerRef.current = null;
    }
    setLightingState('idle');
  }, []);

  const stopCamera = useCallback(() => {
    stopLightingMonitor();
    streamRef.current?.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setResolutionLabel('');
  }, [stopLightingMonitor]);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const refreshVideoDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const cams = list.filter((d) => d.kind === 'videoinput');
      setDevices(cams);
      if (cams.length > 0 && !selectedDeviceId) {
        setSelectedDeviceId(cams[0].deviceId);
      }
    } catch {
      // Ignore enumeration errors
    }
  }, [selectedDeviceId]);

  useEffect(() => {
    let active = true;
    async function loadGateState() {
      try {
        const statusRes = await apiFetch<{ enrolled: boolean }>('/api/attendance/face-status');
        if (!active) return;
        setEnrolled(statusRes.enrolled);

        if (user.role === 'student') {
          try {
            const attRes = await apiFetch<{ sessions: ActiveSessionOption[] }>('/api/attendance/summary');
            if (!active) return;
            const live = (attRes.sessions || []).filter((s) => s.is_active === 1);
            setLiveSessions(live);
            if (live[0]) setSelectedSessionId(live[0].id);
          } catch {
            // Attendance summary optional during sign-in
          }
        }
      } catch {
        // Proceed with enrollment fallback
      } finally {
        if (active) setLoadingInit(false);
      }
    }
    void loadGateState();
    return () => {
      active = false;
    };
  }, [user.role]);

  useEffect(() => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setPermissionState('unsupported');
      return;
    }
    let mounted = true;
    let permStatus: PermissionStatus | null = null;
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'camera' as PermissionName })
        .then((status) => {
          if (!mounted) return;
          permStatus = status;
          setPermissionState(status.state as CameraPermissionState);
          status.onchange = () => {
            if (mounted) setPermissionState(status.state as CameraPermissionState);
          };
        })
        .catch(() => {
          if (mounted) setPermissionState('prompt');
        });
    } else {
      setPermissionState('prompt');
    }
    void refreshVideoDevices();
    return () => {
      mounted = false;
      if (permStatus) permStatus.onchange = null;
    };
  }, [refreshVideoDevices]);

  const startLightingMonitor = useCallback(() => {
    stopLightingMonitor();
    sampleTimerRef.current = window.setInterval(() => {
      const video = videoRef.current;
      if (!video || video.readyState < 2 || !video.videoWidth) return;
      const grid = captureFrameGrid(video);
      let mean = 0;
      for (let i = 0; i < 64; i++) mean += grid[i];
      mean /= 64;
      if (mean < 0.16) setLightingState('dark');
      else if (mean > 0.88) setLightingState('bright');
      else setLightingState('good');
    }, 500);
  }, [stopLightingMonitor]);

  async function startCamera(deviceIdOverride?: string) {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setPermissionState('unsupported');
      setError('Camera access is not available in this browser context. You can skip and use Rotating QR Check-In instead.');
      return;
    }
    setStartingCamera(true);
    try {
      stopCamera();
      const targetId = deviceIdOverride ?? (selectedDeviceId || undefined);
      const stream = await requestCameraStream(targetId);
      const track = stream.getVideoTracks()[0];
      if (track) {
        track.onended = () => {
          stopCamera();
          setError('Webcam stream ended unexpectedly. Check your camera connection and retry.');
        };
      }
      streamRef.current = stream;

      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        video.muted = true;
        video.playsInline = true;
        await video.play().catch(() => {});
        await waitForVideoReady(video);
        setResolutionLabel(`${video.videoWidth}×${video.videoHeight}`);
      }

      setPermissionState('granted');
      setCameraActive(true);
      await refreshVideoDevices();
      const settings = track?.getSettings?.();
      if (settings?.deviceId) {
        setSelectedDeviceId(settings.deviceId);
      }
      startLightingMonitor();
    } catch (err) {
      stopCamera();
      const name = err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setPermissionState('denied');
      }
      setError(describeCameraError(err));
    } finally {
      setStartingCamera(false);
    }
  }

  async function handleDeviceChange(newDeviceId: string) {
    setSelectedDeviceId(newDeviceId);
    if (cameraActive) {
      await startCamera(newDeviceId);
    }
  }

  async function handleVerifySignIn() {
    const video = videoRef.current;
    if (!video || !cameraActive || !video.videoWidth) {
      setError('Please enable your webcam and wait for the live preview to appear first.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const scan = await performTwoFrameFaceScan(video, (hint, prog) => {
        setScanHint(hint);
        setScanProgress(prog);
      });
      const res = await apiFetch<{
        verified: boolean;
        attendanceReceipt: VerifiedAttendanceReceipt | null;
        message: string;
      }>('/api/attendance/face-verify-signin', {
        method: 'POST',
        body: JSON.stringify({
          descriptor: scan.descriptor,
          livenessScore: scan.livenessScore,
          motionDelta: scan.motionDelta,
          autoMarkAttendance: user.role === 'student' && autoMarkAttendance,
          sessionId: selectedSessionId > 0 ? selectedSessionId : undefined,
        }),
      });
      setVerifiedReceipt(res.attendanceReceipt);
      setVerifiedMessage(res.message);
      setIsVerified(true);
      stopCamera();
    } catch (err) {
      const msg = (err as Error).message || 'Face verification failed.';
      setError(msg);
      if (msg.toLowerCase().includes('re-register')) {
        setNeedsReenroll(true);
      }
    } finally {
      setBusy(false);
      window.setTimeout(() => setScanProgress(0), 350);
    }
  }

  async function handleEnrollAndLink() {
    if (!consentChecked) {
      setError('Please confirm your informed consent before registering face verification.');
      return;
    }
    const video = videoRef.current;
    if (!video || !cameraActive || !video.videoWidth) {
      setError('Please enable your webcam and wait for the live preview to appear first.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const scan = await performTwoFrameFaceScan(video, (hint, prog) => {
        setScanHint(hint);
        setScanProgress(prog);
      });
      if (scan.livenessScore < 0.65) {
        setError('Liveness check needs clear lighting and a gentle blink or nod. Please try again.');
        return;
      }
      const res = await apiFetch<{
        enrolled: boolean;
        attendanceReceipt: VerifiedAttendanceReceipt | null;
        message: string;
      }>('/api/attendance/face-enroll', {
        method: 'POST',
        body: JSON.stringify({
          descriptor: scan.descriptor,
          consentGiven: true,
          guardianConsent,
          livenessScore: scan.livenessScore,
          autoMarkAttendance: user.role === 'student' && autoMarkAttendance,
          sessionId: selectedSessionId > 0 ? selectedSessionId : undefined,
        }),
      });
      setEnrolled(true);
      setNeedsReenroll(false);
      setVerifiedReceipt(res.attendanceReceipt);
      setVerifiedMessage(res.message);
      setIsVerified(true);
      stopCamera();
    } catch (err) {
      setError((err as Error).message || 'Face enrollment failed.');
    } finally {
      setBusy(false);
      window.setTimeout(() => setScanProgress(0), 350);
    }
  }

  const lightingBadge =
    lightingState === 'good'
      ? { text: 'Clear Lighting', cls: 'bg-emerald-500/85 text-white border-emerald-300/60' }
      : lightingState === 'dark'
        ? { text: 'Low Light', cls: 'bg-amber-500/90 text-white border-amber-300/60' }
        : lightingState === 'bright'
          ? { text: 'High Glare', cls: 'bg-amber-500/90 text-white border-amber-300/60' }
          : null;

  const showEnrollMode = !enrolled || needsReenroll;

  return (
    <div className="relative z-10 min-h-screen w-full flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-4xl ice-page-enter space-y-5">
        {/* Top identity bar */}
        <div className="campus-surface rounded-2xl px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {user.avatar_url ? (
              <img
                src={user.avatar_url}
                alt={user.name}
                referrerPolicy="no-referrer"
                className="w-11 h-11 rounded-xl object-cover border border-white shadow-sm shrink-0"
              />
            ) : (
              <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-sky-100 to-cyan-100 border border-sky-200 flex items-center justify-center text-sm font-bold text-sky-800 shrink-0">
                {getInitials(user.name)}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-base sm:text-lg font-bold text-[#0b2545] truncate">
                  {user.name}
                </h1>
                <span className="text-[11px] font-semibold uppercase px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-200">
                  {user.role}
                </span>
              </div>
              <p className="text-xs text-[#486581] truncate">
                Step 2 of 2 · Face Authentication linked to Smart Attendance
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              stopCamera();
              onCancel();
            }}
            className="ice-btn-ghost px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" /> Switch Account
          </button>
        </div>

        {/* Main verification card */}
        {isVerified ? (
          <div className="campus-surface rounded-2xl p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-500 flex items-center justify-center shadow-lg shadow-emerald-400/25 shrink-0">
                <CheckCircle2 className="w-8 h-8 text-white" />
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-xl sm:text-2xl font-bold text-[#0b2545]">
                  Face Verified &amp; Attached to Attendance
                </h2>
                <p className="text-sm text-[#24476b]">{verifiedMessage}</p>
              </div>
            </div>

            {verifiedReceipt && (
              <div className="rounded-2xl border border-emerald-300 bg-emerald-50/85 p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <div className="text-emerald-700 font-medium">Student Name</div>
                  <div className="font-bold text-[#0b2545] mt-0.5">{verifiedReceipt.studentName}</div>
                </div>
                <div>
                  <div className="text-emerald-700 font-medium">Student ID</div>
                  <div className="font-mono font-bold text-[#0b2545] mt-0.5">{verifiedReceipt.studentId}</div>
                </div>
                <div>
                  <div className="text-emerald-700 font-medium">Date</div>
                  <div className="font-mono font-bold text-[#0b2545] mt-0.5">{verifiedReceipt.date}</div>
                </div>
                <div>
                  <div className="text-emerald-700 font-medium">
                    Status ({verifiedReceipt.confidencePct}% match)
                  </div>
                  <div className="font-bold text-emerald-700 uppercase mt-0.5">
                    {verifiedReceipt.status}
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() =>
                  onComplete({
                    verified: true,
                    openFaceAttendance: true,
                    receipt: verifiedReceipt,
                  })
                }
                className="ice-btn-primary px-5 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2 whitespace-nowrap"
              >
                <ScanFace className="w-4 h-4" /> Open Attendance Face System
              </button>
              <button
                type="button"
                onClick={() =>
                  onComplete({
                    verified: true,
                    openFaceAttendance: false,
                    receipt: verifiedReceipt,
                  })
                }
                className="ice-btn-ghost px-5 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2 whitespace-nowrap"
              >
                Continue to Dashboard <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Webcam Stage */}
            <div className="lg:col-span-7 campus-surface rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ScanFace className="w-5 h-5 text-sky-600" />
                  <h2 className="font-display text-lg font-bold text-[#0b2545]">
                    {showEnrollMode ? 'Register Face for Sign-In & Attendance' : 'Verify Your Face to Sign In'}
                  </h2>
                </div>
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-200 flex items-center gap-1">
                  <Link2 className="w-3 h-3" /> Attendance Linked
                </span>
              </div>

              {error && (
                <div className="rounded-xl border border-rose-300 bg-rose-50/90 px-4 py-3 text-xs text-rose-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="relative rounded-2xl overflow-hidden border border-sky-200 bg-gradient-to-br from-[#0b2545] to-[#0369a1] aspect-video flex items-center justify-center">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
                    mirrorPreview ? 'scale-x-[-1]' : ''
                  } ${cameraActive ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
                />

                {cameraActive && (
                  <>
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <div className="w-40 h-52 sm:w-48 sm:h-60 rounded-[46%] border-2 border-cyan-300/90 shadow-[0_0_32px_rgba(34,211,238,0.45)]" />
                    </div>
                    <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
                      <div className="rounded-lg bg-[#0b2545]/75 px-2.5 py-1 text-[11px] font-mono text-cyan-100 preserve-white">
                        LIVE · {resolutionLabel || 'Webcam'}
                      </div>
                      {lightingBadge && (
                        <div
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold flex items-center gap-1 preserve-white ${lightingBadge.cls}`}
                        >
                          <Sun className="w-3 h-3" /> {lightingBadge.text}
                        </div>
                      )}
                    </div>
                  </>
                )}

                {!cameraActive && (
                  <div className="relative z-10 text-center px-6 space-y-3 preserve-white">
                    <div className="w-14 h-14 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center mx-auto">
                      <Camera className="w-7 h-7 text-cyan-200" />
                    </div>
                    <div className="font-display text-sm font-semibold text-white">
                      {startingCamera ? 'Opening Webcam...' : 'Webcam Required for Face Check'}
                    </div>
                    <p className="text-xs text-sky-100 max-w-sm mx-auto">
                      Start your webcam to complete sign-in face authentication. Your verified descriptor connects directly to the Attendance Face Recognition System.
                    </p>
                    <button
                      type="button"
                      disabled={startingCamera || loadingInit}
                      onClick={() => void startCamera()}
                      className="ice-btn-primary px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
                    >
                      <Camera className="w-4 h-4" />
                      {startingCamera ? 'Requesting Access...' : 'Allow & Start Webcam'}
                    </button>
                  </div>
                )}

                {scanHint && (
                  <div className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-xl bg-[#0b2545]/88 border border-cyan-300/40 px-4 py-2 text-xs font-medium text-cyan-100 whitespace-nowrap preserve-white space-y-1.5 min-w-[240px]">
                    <div className="text-center">{scanHint}</div>
                    <div className="h-1 rounded-full bg-white/20 overflow-hidden">
                      <div
                        className="h-full bg-cyan-300 transition-all duration-300"
                        style={{ width: `${scanProgress}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {!cameraActive ? (
                  <button
                    type="button"
                    disabled={startingCamera || loadingInit}
                    onClick={() => void startCamera()}
                    className="ice-btn-ghost px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
                  >
                    {permissionState === 'denied' ? <RefreshCw className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
                    {startingCamera ? 'Starting...' : permissionState === 'denied' ? 'Retry Camera' : 'Enable Webcam'}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="ice-btn-ghost px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <VideoOff className="w-4 h-4" /> Turn Off
                    </button>
                    <button
                      type="button"
                      onClick={() => setMirrorPreview((v) => !v)}
                      className="ice-btn-ghost px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <FlipHorizontal className="w-4 h-4" /> {mirrorPreview ? 'Mirrored' : 'Normal'}
                    </button>
                  </>
                )}

                {showEnrollMode ? (
                  <button
                    type="button"
                    disabled={busy || !cameraActive || !consentChecked}
                    onClick={handleEnrollAndLink}
                    className="ice-btn-primary px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                  >
                    <ScanFace className="w-4 h-4" />
                    {busy ? 'Scanning...' : 'Register Face & Enter'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy || !cameraActive}
                    onClick={handleVerifySignIn}
                    className="ice-btn-primary px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                  >
                    <ScanFace className="w-4 h-4" />
                    {busy ? 'Verifying...' : 'Verify Face & Enter'}
                  </button>
                )}
              </div>

              {devices.length > 1 && (
                <div>
                  <label className="block text-xs font-medium text-[#335474] mb-1">
                    Select Webcam Device
                  </label>
                  <select
                    value={selectedDeviceId}
                    onChange={(e) => void handleDeviceChange(e.target.value)}
                    className="ice-input w-full rounded-xl px-3 py-2 text-xs"
                  >
                    {devices.map((d, idx) => (
                      <option key={d.deviceId || idx} value={d.deviceId}>
                        {d.label || `Webcam ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Right: Attendance Link, Consent & Skip */}
            <div className="lg:col-span-5 space-y-4">
              <div className="campus-surface rounded-2xl p-5 space-y-3.5">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-sky-600" />
                  <h3 className="font-display text-base font-bold text-[#0b2545]">
                    Linked Attendance Check-In
                  </h3>
                </div>
                <p className="text-xs text-[#24476b] leading-relaxed flex items-start gap-2">
                  <Lock className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" />
                  <span>
                    Once verified, your encrypted <strong>AES-256-GCM</strong> face descriptor is automatically shared with the <strong>Smart Attendance → Face Verification</strong> system. Raw webcam photos are never uploaded or saved.
                  </span>
                </p>

                {user.role === 'student' && liveSessions.length > 0 && (
                  <div className="rounded-xl border border-sky-200 bg-sky-50/80 p-3 space-y-2.5">
                    <label className="flex items-start gap-2 text-xs text-[#0b2545] font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoMarkAttendance}
                        onChange={(e) => setAutoMarkAttendance(e.target.checked)}
                        className="mt-0.5 accent-sky-600"
                      />
                      <span>Automatically mark me Present in my active class after verification</span>
                    </label>
                    {autoMarkAttendance && (
                      <select
                        value={selectedSessionId}
                        onChange={(e) => setSelectedSessionId(Number(e.target.value))}
                        className="ice-input w-full rounded-lg px-2.5 py-1.5 text-xs"
                      >
                        {liveSessions.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.subject_code} · {s.topic} ({s.room})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}

                {showEnrollMode && (
                  <div className="border-t border-sky-200/70 pt-3 space-y-2.5">
                    <div className="text-xs font-semibold text-[#0b2545]">
                      {needsReenroll
                        ? 'Re-register your encrypted face descriptor'
                        : 'First-time biometric consent'}
                    </div>
                    <label className="flex items-start gap-2 text-xs text-[#16324f] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={consentChecked}
                        onChange={(e) => setConsentChecked(e.target.checked)}
                        className="mt-0.5 accent-sky-600"
                      />
                      <span>
                        I explicitly consent to local webcam processing and encrypted storage of my mathematical face descriptor for sign-in and attendance verification.
                      </span>
                    </label>
                    <label className="flex items-start gap-2 text-xs text-[#335474] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={guardianConsent}
                        onChange={(e) => setGuardianConsent(e.target.checked)}
                        className="mt-0.5 accent-sky-600"
                      />
                      <span>Parent/guardian consent confirmed (if under 18).</span>
                    </label>
                  </div>
                )}
              </div>

              <div className="campus-surface rounded-2xl p-5 space-y-3">
                <div className="text-xs text-[#486581] leading-relaxed">
                  Don&apos;t have a webcam right now or prefer not to use facial verification? You can skip this optional step and use the rotating 30-second QR code inside Smart Attendance.
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    stopCamera();
                    onComplete({ verified: false, openFaceAttendance: false, receipt: null });
                  }}
                  className="ice-btn-ghost w-full py-2.5 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  Skip for now &amp; Enter Dashboard <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
