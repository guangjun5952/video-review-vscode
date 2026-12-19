import * as cp from 'child_process';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

export interface MediaProbeResult {
  hasAudio: boolean;
  audioCodec: string | null;
  duration: number;
  fps: number | null;
}

export interface AudioSidecarResult {
  status: 'ready' | 'native' | 'no-audio' | 'unavailable' | 'error';
  audioFilePath?: string;
  audioCodec?: string | null;
  detectedFps?: number | null;
  reason?: string;
}

const MAX_CACHE_FILES = 30;
const HIGH_RATE_DURATION_THRESHOLD_SEC = 720; // <= 12 min => 48kHz PCM WAV; > 12 min => 24kHz PCM WAV (universal audio/x-wav, zero WebM/Opus packet & MIME bugs)

// Codecs reliably decoded by open-source Chromium/Electron without proprietary codecs
const NATIVE_OPEN_AUDIO_CODECS = new Set([
  'opus',
  'vorbis',
  'pcm_s16le',
  'pcm_s24le',
  'pcm_f32le',
  'pcm_u8',
  'flac',
]);

export function findBinary(
  name: 'ffmpeg' | 'ffprobe',
  customFfmpegPath?: string
): string | null {
  const candidates: string[] = [];

  if (customFfmpegPath && customFfmpegPath.trim()) {
    const trimmed = customFfmpegPath.trim();
    if (name === 'ffmpeg') {
      candidates.push(trimmed);
    } else {
      // Derive ffprobe sibling from custom ffmpeg path
      candidates.push(path.join(path.dirname(trimmed), 'ffprobe'));
    }
  }

  if (process.platform === 'darwin') {
    candidates.push(`/opt/homebrew/bin/${name}`);
    candidates.push(`/usr/local/bin/${name}`);
    candidates.push(`/usr/bin/${name}`);
  } else if (process.platform === 'win32') {
    candidates.push(`${name}.exe`);
  } else {
    candidates.push(`/usr/bin/${name}`);
    candidates.push(`/usr/local/bin/${name}`);
  }

  for (const candidate of candidates) {
    if (path.isAbsolute(candidate)) {
      try {
        fs.accessSync(candidate, fs.constants.X_OK);
        return candidate;
      } catch {
        // continue
      }
    }
  }

  // Fallback to PATH lookup
  const probeCmd = process.platform === 'win32' ? 'where' : 'which';
  try {
    const out = cp.execFileSync(probeCmd, [name], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 2000,
    });
    const first = out.split(/\r?\n/).find((line) => line.trim().length > 0);
    if (first) {
      return first.trim();
    }
  } catch {
    // not found in PATH
  }

  return null;
}

function parseFrameRate(raw?: string): number | null {
  if (!raw || raw === '0/0') return null;
  const parts = raw.split('/');
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) {
      const val = num / den;
      if (val > 1 && val <= 240) {
        return Math.round(val * 100) / 100;
      }
    }
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 1 && parsed <= 240 ? parsed : null;
}

export function probeMedia(
  videoPath: string,
  ffprobeBin: string
): Promise<MediaProbeResult> {
  return new Promise((resolve, reject) => {
    const args = [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_type,codec_name,avg_frame_rate,r_frame_rate',
      '-show_entries',
      'format=duration',
      '-of',
      'json',
      videoPath,
    ];

    cp.execFile(
      ffprobeBin,
      args,
      { timeout: 10000, maxBuffer: 2 * 1024 * 1024 },
      (err, stdout) => {
        if (err) {
          reject(err);
          return;
        }
        try {
          const parsed = JSON.parse(stdout || '{}');
          const streams: Array<Record<string, string>> = Array.isArray(parsed.streams)
            ? parsed.streams
            : [];
          const audioStream = streams.find((s) => s.codec_type === 'audio');
          const videoStream = streams.find((s) => s.codec_type === 'video');
          const duration = Number(parsed.format?.duration) || 0;
          const fps =
            parseFrameRate(videoStream?.avg_frame_rate) ??
            parseFrameRate(videoStream?.r_frame_rate);

          resolve({
            hasAudio: Boolean(audioStream),
            audioCodec: audioStream?.codec_name ?? null,
            duration,
            fps,
          });
        } catch (parseErr) {
          reject(parseErr);
        }
      }
    );
  });
}

function pruneCacheDir(cacheDir: string): void {
  try {
    const entries = fs
      .readdirSync(cacheDir)
      .filter(
        (f) =>
          !f.startsWith('tmp-') &&
          (f.endsWith('.wav') || f.endsWith('.webm') || f.endsWith('.ogg'))
      )
      .map((f) => {
        const full = path.join(cacheDir, f);
        try {
          const st = fs.statSync(full);
          return { full, mtimeMs: st.mtimeMs };
        } catch {
          return null;
        }
      })
      .filter((x): x is { full: string; mtimeMs: number } => Boolean(x))
      .sort((a, b) => b.mtimeMs - a.mtimeMs);

    if (entries.length > MAX_CACHE_FILES) {
      for (const old of entries.slice(MAX_CACHE_FILES)) {
        try {
          fs.unlinkSync(old.full);
        } catch {
          // ignore
        }
      }
    }
  } catch {
    // ignore
  }
}

export async function prepareAudioSidecar(params: {
  videoPath: string;
  cacheDir: string;
  mtimeMs: number;
  fileSize: number;
  compatMode: 'auto' | 'always' | 'off';
  customFfmpegPath?: string;
  forceRebuild?: boolean;
}): Promise<AudioSidecarResult> {
  const {
    videoPath,
    cacheDir,
    mtimeMs,
    fileSize,
    compatMode,
    customFfmpegPath,
    forceRebuild = false,
  } = params;

  if (compatMode === 'off') {
    return { status: 'native' };
  }

  const ffmpegBin = findBinary('ffmpeg', customFfmpegPath);
  const ffprobeBin = findBinary('ffprobe', customFfmpegPath);

  if (!ffmpegBin) {
    return {
      status: 'unavailable',
      reason: '未检测到本机 ffmpeg，无法自动解码 AAC 伴随音轨（可执行 brew install ffmpeg 后刷新）。',
    };
  }

  let probe: MediaProbeResult = {
    hasAudio: true,
    audioCodec: null,
    duration: 0,
    fps: null,
  };

  if (ffprobeBin) {
    try {
      probe = await probeMedia(videoPath, ffprobeBin);
    } catch {
      // Proceed with extraction attempt even if ffprobe failed
    }
  }

  if (!probe.hasAudio) {
    return {
      status: 'no-audio',
      audioCodec: null,
      detectedFps: probe.fps,
    };
  }

  if (
    compatMode === 'auto' &&
    probe.audioCodec &&
    NATIVE_OPEN_AUDIO_CODECS.has(probe.audioCodec.toLowerCase())
  ) {
    return {
      status: 'native',
      audioCodec: probe.audioCodec,
      detectedFps: probe.fps,
    };
  }

  fs.mkdirSync(cacheDir, { recursive: true });

  const sampleRate =
    probe.duration > HIGH_RATE_DURATION_THRESHOLD_SEC ? '24000' : '48000';
  const ext = 'wav';
  const hash = crypto
    .createHash('sha1')
    .update(`${videoPath}|${mtimeMs}|${fileSize}|${ext}|${sampleRate}`)
    .digest('hex')
    .slice(0, 16);

  const outPath = path.join(cacheDir, `${hash}.${ext}`);
  if (forceRebuild && fs.existsSync(outPath)) {
    try {
      fs.unlinkSync(outPath);
    } catch {
      // ignore unlink error and overwrite via rename
    }
  }

  if (!forceRebuild && fs.existsSync(outPath)) {
    try {
      const st = fs.statSync(outPath);
      if (st.size > 44) {
        // Touch mtime for LRU
        const now = new Date();
        fs.utimesSync(outPath, now, now);
        return {
          status: 'ready',
          audioFilePath: outPath,
          audioCodec: probe.audioCodec,
          detectedFps: probe.fps,
        };
      }
    } catch {
      // rebuild cache
    }
  }

  const tmpPath = path.join(cacheDir, `tmp-${hash}-${Date.now()}.${ext}`);
  const ffmpegArgs = [
    '-y',
    '-i',
    videoPath,
    '-vn',
    '-c:a',
    'pcm_s16le',
    '-ar',
    sampleRate,
    '-ac',
    '2',
    tmpPath,
  ];

  try {
    await new Promise<void>((resolve, reject) => {
      cp.execFile(
        ffmpegBin,
        ffmpegArgs,
        { timeout: 120000, maxBuffer: 4 * 1024 * 1024 },
        (err, _stdout, stderr) => {
          if (err) {
            const detail = stderr ? stderr.trim().split(/\r?\n/).slice(-3).join(' | ') : '';
            reject(new Error(detail ? `${err.message}: ${detail}` : err.message));
          } else {
            resolve();
          }
        }
      );
    });

    if (fs.existsSync(tmpPath) && fs.statSync(tmpPath).size > 0) {
      fs.renameSync(tmpPath, outPath);
      pruneCacheDir(cacheDir);
      return {
        status: 'ready',
        audioFilePath: outPath,
        audioCodec: probe.audioCodec,
        detectedFps: probe.fps,
      };
    }

    return {
      status: 'no-audio',
      audioCodec: probe.audioCodec,
      detectedFps: probe.fps,
    };
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore
    }
    return {
      status: 'error',
      audioCodec: probe.audioCodec,
      detectedFps: probe.fps,
      reason: err instanceof Error ? err.message : String(err),
    };
  }
}
