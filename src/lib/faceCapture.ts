/**
 * Shared browser-only webcam capture and anti-spoofing liveness helpers.
 * Used identically by Sign-In Face Verification and Attendance Face Recognition
 * so encrypted descriptors remain 1:1 compatible across both stages.
 * Raw camera frames are never uploaded or saved anywhere.
 */

export type CameraPermissionState = 'checking' | 'granted' | 'prompt' | 'denied' | 'unsupported';
export type LightingState = 'idle' | 'dark' | 'bright' | 'good';

export interface FaceScanPayload {
  descriptor: number[];
  livenessScore: number;
  motionDelta: number;
}

export interface VerifiedAttendanceReceipt {
  studentName: string;
  studentId: string;
  date: string;
  status: string;
  confidencePct: number;
  livenessPct: number;
  sessionTopic: string;
  alreadyMarked?: boolean;
}

export function captureFrameGrid(video: HTMLVideoElement): Float32Array {
  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 8;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new Float32Array(64);
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return new Float32Array(64);
  const size = Math.min(vw, vh) * 0.62;
  const sx = (vw - size) / 2;
  const sy = (vh - size) / 2;
  ctx.drawImage(video, sx, sy, size, size, 0, 0, 8, 8);
  const data = ctx.getImageData(0, 0, 8, 8).data;
  const grid = new Float32Array(64);
  for (let i = 0; i < 64; i++) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    grid[i] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }
  return grid;
}

export function normalizeDescriptor(grid: Float32Array): number[] {
  let mean = 0;
  for (let i = 0; i < grid.length; i++) mean += grid[i];
  mean /= grid.length;
  let norm = 0;
  const centered = new Array<number>(64);
  for (let i = 0; i < 64; i++) {
    centered[i] = grid[i] - mean;
    norm += centered[i] * centered[i];
  }
  norm = Math.sqrt(norm) || 1;
  return centered.map((v) => Number((v / norm).toFixed(5)));
}

export function computeLiveness(
  frameA: Float32Array,
  frameB: Float32Array
): { livenessScore: number; motionDelta: number } {
  let diffSum = 0;
  let varianceSum = 0;
  let mean = 0;
  for (let i = 0; i < 64; i++) {
    diffSum += Math.abs(frameA[i] - frameB[i]);
    mean += frameB[i];
  }
  mean /= 64;
  for (let i = 0; i < 64; i++) {
    const d = frameB[i] - mean;
    varianceSum += d * d;
  }
  const motionDelta = Number((diffSum / 64).toFixed(4));
  const stdDev = Math.sqrt(varianceSum / 64);

  // Reject completely flat/black/blank frames or zero-motion static captures
  const motionScore = Math.min(1, motionDelta / 0.03);
  const contrastScore = Math.min(1, stdDev / 0.14);
  const livenessScore = Number(Math.min(0.99, motionScore * 0.55 + contrastScore * 0.45).toFixed(3));
  return { livenessScore, motionDelta };
}

export function describeCameraError(err: unknown): string {
  const name = err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Webcam access was blocked. Click the camera/lock icon in your browser address bar, allow Camera permission for this site, and click Retry Camera. You can also skip and use Rotating QR Check-In.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No webcam was detected on this device. Connect a camera and click Retry Camera, or skip and use Rotating QR Check-In.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Your webcam appears to be in use by another app or tab (like Zoom, Meet, or Camera). Close the other app and click Retry Camera.';
  }
  if (name === 'SecurityError') {
    return 'Camera access requires a secure HTTPS connection and iframe camera permission. Refresh the page and try again, or skip and use Rotating QR Check-In.';
  }
  if (name === 'OverconstrainedError') {
    return 'The selected webcam does not support the requested resolution. Try choosing another camera or click Retry Camera.';
  }
  return 'Unable to start webcam. Please check browser camera permissions and try again, or skip and use Rotating QR Check-In.';
}

export async function waitForVideoReady(video: HTMLVideoElement, timeoutMs = 4000): Promise<void> {
  if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) return;
  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error('Camera stream started but video frames did not arrive in time.'));
    }, timeoutMs);
    const onReady = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        cleanup();
        resolve();
      }
    };
    const cleanup = () => {
      window.clearTimeout(timer);
      video.removeEventListener('loadedmetadata', onReady);
      video.removeEventListener('loadeddata', onReady);
      video.removeEventListener('playing', onReady);
    };
    video.addEventListener('loadedmetadata', onReady);
    video.addEventListener('loadeddata', onReady);
    video.addEventListener('playing', onReady);
  });
}

export async function requestCameraStream(preferredDeviceId?: string): Promise<MediaStream> {
  if (preferredDeviceId) {
    try {
      return await navigator.mediaDevices.getUserMedia({
        video: {
          deviceId: { exact: preferredDeviceId },
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });
    } catch (err) {
      const name = err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : '';
      if (name !== 'OverconstrainedError' && name !== 'NotFoundError') throw err;
    }
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
  } catch (err) {
    const name = err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : '';
    if (name === 'OverconstrainedError' || name === 'NotFoundError') {
      return await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    }
    throw err;
  }
}

export async function performTwoFrameFaceScan(
  video: HTMLVideoElement,
  onProgress: (hint: string, progress: number) => void
): Promise<FaceScanPayload> {
  onProgress('Step 1 of 2 · Center your face inside the oval', 25);
  const f1 = captureFrameGrid(video);
  await new Promise((r) => setTimeout(r, 750));
  onProgress('Step 2 of 2 · Gently blink or nod slightly', 75);
  const f2 = captureFrameGrid(video);
  onProgress('', 100);

  const { livenessScore, motionDelta } = computeLiveness(f1, f2);
  const blended = new Float32Array(64);
  for (let i = 0; i < 64; i++) blended[i] = (f1[i] + f2[i]) * 0.5;
  const descriptor = normalizeDescriptor(blended);
  return { descriptor, livenessScore, motionDelta };
}
