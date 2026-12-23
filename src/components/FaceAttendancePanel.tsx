import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  ScanFace,
  ShieldCheck,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Lock,
  VideoOff,
  RefreshCw,
  Sun,
  FlipHorizontal,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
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

interface FaceAttendancePanelProps {
  user: UserProfile;
  liveSessions: Array<{ id: number; subject_code: string; topic: string; room: string }>;
  onAttendanceMarked: () => Promise<void> | void;
  signInVerified?: boolean;
  signInReceipt?: VerifiedAttendanceReceipt | null;
}

export function FaceAttendancePanel({
  user,
  liveSessions,
  onAttendanceMarked,
  signInVerified = false,
  signInReceipt = null,
}: FaceAttendancePanelProps) {
  const [enrolled, setEnrolled] = useState(false);
  const [enrolledAt, setEnrolledAt] = useState<string | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [consentChecked, setConsentChecked] = useState(false);
  const [guardianConsent, setGuardianConsent] = useState(false);
  const [selectedSessionId, setSelectedSessionId] = useState<number>(liveSessions[0]?.id || 0);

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
  const [message, setMessage] = useState('');
  const [receipt, setReceipt] = useState<VerifiedAttendanceReceipt | null>(signInReceipt);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sampleTimerRef = useRef<number | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const res = await apiFetch<{
        enrolled: boolean;
        enrollment: { enrolled_at?: string; updated_at?: string } | null;
      }>('/api/attendance/face-status');
      setEnrolled(res.enrolled);
      setEnrolledAt(res.enrollment?.updated_at || res.enrollment?.enrolled_at || null);
    } catch {
      // Leave default state
    } finally {
      setLoadingStatus(false);
    }
  }, []);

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
      // Ignore device enumeration issues
    }
  }, [selectedDeviceId]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (liveSessions[0] && !selectedSessionId) {
      setSelectedSessionId(liveSessions[0].id);
    }
  }, [liveSessions, selectedSessionId]);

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
    setMessage('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setPermissionState('unsupported');
      setError('Camera access is not available in this browser context. Please use a modern browser over HTTPS or use Rotating QR Check-In.');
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
          setError('Webcam stream ended unexpectedly. Check your camera connection and click Enable Camera.');
        };
      }
      streamRef.current = stream;

      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        video.muted = true;
        video.playsInline = true;
        await video.play().catch(() => {
          // Retry softly on next tick if autoplay blocked
        });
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

  async function runTwoFrameCapture() {
    const video = videoRef.current;
    if (!video || !cameraActive || !video.videoWidth) {
      setError('Please enable your webcam and wait for the live preview to appear first.');
      return null;
    }
    const scan = await performTwoFrameFaceScan(video, (hint, prog) => {
      setScanHint(hint);
      setScanProgress(prog);
    });
    window.setTimeout(() => setScanProgress(0), 350);
    return scan;
  }

  async function handleEnroll() {
    if (!consentChecked) {
      setError('Please read and confirm your informed consent before registering face verification.');
      return;
    }
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const scan = await runTwoFrameCapture();
      if (!scan) return;
      if (scan.livenessScore < 0.65) {
        setError('Liveness check needs a tiny bit of movement and clear lighting. Please try again and blink gently during the scan.');
        return;
      }
      const res = await apiFetch<{ message: string }>('/api/attendance/face-enroll', {
        method: 'POST',
        body: JSON.stringify({
          descriptor: scan.descriptor,
          consentGiven: true,
          guardianConsent,
          livenessScore: scan.livenessScore,
        }),
      });
      setMessage(res.message);
      await loadStatus();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleVerify() {
    if (!selectedSessionId) {
      setError('Please select an active class session.');
      return;
    }
    setError('');
    setMessage('');
    setReceipt(null);
    setBusy(true);
    try {
      const scan = await runTwoFrameCapture();
      if (!scan) return;
      const res = await apiFetch<VerifiedAttendanceReceipt & { message: string }>('/api/attendance/face-verify', {
        method: 'POST',
        body: JSON.stringify({
          sessionId: selectedSessionId,
          descriptor: scan.descriptor,
          livenessScore: scan.livenessScore,
          motionDelta: scan.motionDelta,
        }),
      });
      setReceipt(res);
      setMessage(res.message);
      await onAttendanceMarked();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteBiometric() {
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/attendance/face-enrollment', {
        method: 'DELETE',
      });
      setEnrolled(false);
      setEnrolledAt(null);
      setReceipt(null);
      setMessage(res.message);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const lightingBadge =
    lightingState === 'good'
      ? { text: 'Clear Lighting', cls: 'bg-emerald-500/85 text-white border-emerald-300/60' }
      : lightingState === 'dark'
        ? { text: 'Low Light · Brighten Face', cls: 'bg-amber-500/90 text-white border-amber-300/60' }
        : lightingState === 'bright'
          ? { text: 'Strong Glare · Dim Slightly', cls: 'bg-amber-500/90 text-white border-amber-300/60' }
          : null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Live Webcam & Scan Controls */}
      <div className="lg:col-span-7 campus-surface rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ScanFace className="w-5 h-5 text-sky-600" />
            <h2 className="font-display text-lg font-bold text-[#0b2545]">
              Encrypted Facial Recognition Attendance
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                permissionState === 'granted'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : permissionState === 'denied' || permissionState === 'unsupported'
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : 'bg-sky-50 text-sky-700 border-sky-200'
              }`}
            >
              {permissionState === 'granted'
                ? 'Webcam Ready'
                : permissionState === 'denied'
                  ? 'Permission Blocked'
                  : permissionState === 'unsupported'
                    ? 'Camera Unavailable'
                    : 'Awaiting Permission'}
            </span>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-200">
              AES-256-GCM
            </span>
          </div>
        </div>

        {signInVerified && (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50/90 px-4 py-3 text-xs text-emerald-900 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              <strong>Verified at Sign-In · Linked to Attendance:</strong> Your encrypted face authentication from sign-in is attached to this Attendance Face Recognition System.
              {signInReceipt
                ? signInReceipt.alreadyMarked
                  ? ` You were already marked ${signInReceipt.status.toUpperCase()} for "${signInReceipt.sessionTopic}".`
                  : ` Automatically marked PRESENT for "${signInReceipt.sessionTopic}".`
                : ''}
            </span>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-300 bg-rose-50/90 px-4 py-3 text-xs text-rose-800 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        {message && (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50/90 px-4 py-3 text-xs text-emerald-800 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{message}</span>
          </div>
        )}

        {/* Camera Stage */}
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
                <div className="w-44 h-56 sm:w-52 sm:h-64 rounded-[46%] border-2 border-cyan-300/90 shadow-[0_0_32px_rgba(34,211,238,0.45)]" />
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
                {startingCamera ? 'Opening Webcam...' : 'Webcam Preview Off'}
              </div>
              <p className="text-xs text-sky-100 max-w-sm mx-auto">
                Click Enable Webcam below to allow browser camera access locally for 2-frame liveness verification. Photos are never uploaded.
              </p>
              <button
                type="button"
                disabled={startingCamera}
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

        {/* Camera Controls & Device Picker */}
        <div className="flex flex-wrap items-center gap-2.5">
          {!cameraActive ? (
            <button
              type="button"
              disabled={startingCamera}
              onClick={() => void startCamera()}
              className="ice-btn-primary px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
            >
              {permissionState === 'denied' ? <RefreshCw className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
              {startingCamera ? 'Starting...' : permissionState === 'denied' ? 'Retry Camera' : 'Enable Webcam'}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={stopCamera}
                className="ice-btn-ghost px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
              >
                <VideoOff className="w-4 h-4" /> Turn Off
              </button>
              <button
                type="button"
                onClick={() => setMirrorPreview((v) => !v)}
                className="ice-btn-ghost px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                title="Toggle mirror preview"
              >
                <FlipHorizontal className="w-4 h-4" /> {mirrorPreview ? 'Mirrored' : 'Normal'}
              </button>
            </>
          )}

          <button
            type="button"
            disabled={busy || !cameraActive || !consentChecked}
            onClick={handleEnroll}
            className="ice-btn-ghost px-4 py-2 rounded-xl text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
          >
            {enrolled ? 'Update Face Enrollment' : 'Register Face (With Consent)'}
          </button>

          {user.role === 'student' && (
            <button
              type="button"
              disabled={busy || !cameraActive || !enrolled || !selectedSessionId}
              onClick={handleVerify}
              className="ice-btn-primary px-4 py-2 rounded-xl text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
            >
              Verify &amp; Mark Attendance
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

        {user.role === 'student' && (
          <div>
            <label className="block text-xs font-medium text-[#335474] mb-1">
              Target Active Class Session
            </label>
            <select
              value={selectedSessionId}
              onChange={(e) => setSelectedSessionId(Number(e.target.value))}
              className="ice-input w-full rounded-xl px-3 py-2 text-sm"
            >
              <option value={0}>Select an active session</option>
              {liveSessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.subject_code} · {s.topic} ({s.room})
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Verified Attendance Receipt */}
        {receipt && (
          <div className="rounded-2xl border border-emerald-300 bg-emerald-50/85 p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <div className="text-emerald-700 font-medium">Student Name</div>
              <div className="font-bold text-[#0b2545] mt-0.5">{receipt.studentName}</div>
            </div>
            <div>
              <div className="text-emerald-700 font-medium">Student ID</div>
              <div className="font-mono font-bold text-[#0b2545] mt-0.5">{receipt.studentId}</div>
            </div>
            <div>
              <div className="text-emerald-700 font-medium">Date</div>
              <div className="font-mono font-bold text-[#0b2545] mt-0.5">{receipt.date}</div>
            </div>
            <div>
              <div className="text-emerald-700 font-medium">Status ({receipt.confidencePct}% match)</div>
              <div className="font-bold text-emerald-700 uppercase mt-0.5">{receipt.status}</div>
            </div>
          </div>
        )}
      </div>

      {/* Right: Consent, Privacy Safeguards & Data Deletion */}
      <div className="lg:col-span-5 space-y-5">
        <div className="campus-surface rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-sky-600" />
            <h3 className="font-display text-base font-bold text-[#0b2545]">
              Consent &amp; Biometric Privacy
            </h3>
          </div>

          <div className="text-xs text-[#24476b] space-y-2 leading-relaxed">
            <p className="flex items-start gap-2">
              <Lock className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" />
              <span>
                Only a compact 64-number mathematical descriptor is sent to the server and encrypted with <strong>AES-256-GCM</strong>. Raw webcam frames are discarded immediately in your browser.
              </span>
            </p>
            <p>
              <strong>Anti-spoofing:</strong> Dual-frame liveness detection checks real micro-motion and lighting contrast to reject static photos.
            </p>
            <p>
              <strong>Non-biometric alternative:</strong> Rotating 30-second QR Check-In is always available without facial registration.
            </p>
          </div>

          <div className="border-t border-sky-200/70 pt-3 space-y-2.5">
            <label className="flex items-start gap-2 text-xs text-[#16324f] cursor-pointer">
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-0.5 accent-sky-600"
              />
              <span>
                I explicitly consent to local webcam processing and encrypted storage of my mathematical face verification descriptor for attendance marking.
              </span>
            </label>
            <label className="flex items-start gap-2 text-xs text-[#335474] cursor-pointer">
              <input
                type="checkbox"
                checked={guardianConsent}
                onChange={(e) => setGuardianConsent(e.target.checked)}
                className="mt-0.5 accent-sky-600"
              />
              <span>Parent/guardian consent confirmed (required if under 18).</span>
            </label>
          </div>
        </div>

        <div className="campus-surface rounded-2xl p-6 space-y-3">
          <h3 className="font-display text-sm font-bold text-[#0b2545]">My Enrollment Status</h3>
          {loadingStatus ? (
            <div className="text-xs text-[#486581]">Checking encryption status...</div>
          ) : enrolled ? (
            <div className="space-y-3">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-3 text-xs text-emerald-900">
                <div className="font-semibold">Encrypted Face Descriptor Active</div>
                <div className="text-emerald-700 mt-0.5">Last updated: {enrolledAt || 'Just now'}</div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleDeleteBiometric}
                className="w-full py-2 px-3 rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" /> Permanently Delete My Biometric Data
              </button>
            </div>
          ) : (
            <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3 text-xs text-[#335474]">
              No biometric data is currently stored for your account.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
