import { Clip, SilentRange } from './model';

export async function probeVideoFile(file: File): Promise<Clip | null> {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.preload = 'metadata';
  video.muted = true;
  video.playsInline = true;
  video.src = url;

  try {
    await new Promise<void>((resolve, reject) => {
      const onLoaded = () => {
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error('Could not load video metadata'));
      };
      const cleanup = () => {
        video.removeEventListener('loadeddata', onLoaded);
        video.removeEventListener('error', onError);
      };
      video.addEventListener('loadeddata', onLoaded);
      video.addEventListener('error', onError);
    });

    const durationMs = Math.round((video.duration || 0) * 1000);
    if (!Number.isFinite(durationMs) || durationMs <= 500) {
      URL.revokeObjectURL(url);
      return null;
    }

    const videoWidth = video.videoWidth || 1280;
    const videoHeight = video.videoHeight || 720;

    // Seek slightly past 0 to avoid black initial frames where possible
    const thumbTime = Math.min(0.15, Math.max(0, video.duration * 0.05));
    await new Promise<void>((resolve) => {
      const done = () => {
        video.removeEventListener('seeked', done);
        resolve();
      };
      video.addEventListener('seeked', done);
      video.currentTime = thumbTime;
      setTimeout(done, 400);
    });

    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    let thumbnailUrl: string | undefined;
    if (ctx && videoWidth > 0 && videoHeight > 0) {
      const scale = Math.max(128 / videoWidth, 128 / videoHeight);
      const dw = videoWidth * scale;
      const dh = videoHeight * scale;
      ctx.drawImage(video, (128 - dw) / 2, (128 - dh) / 2, dw, dh);
      thumbnailUrl = canvas.toDataURL('image/jpeg', 0.75);
    }

    return {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      name: file.name,
      url,
      file,
      durationMs,
      startMs: 0,
      endMs: durationMs,
      speed: 1,
      thumbnailUrl,
      videoWidth,
      videoHeight,
    };
  } catch {
    URL.revokeObjectURL(url);
    return null;
  } finally {
    video.src = '';
    video.load();
  }
}

export async function detectSilentRanges(file: File): Promise<SilentRange[]> {
  try {
    const buffer = await file.arrayBuffer();
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return [];
    const ctx = new AudioCtx();
    try {
      const decoded = await ctx.decodeAudioData(buffer);
      const channel = decoded.getChannelData(0);
      const sampleRate = decoded.sampleRate;
      const windowSamples = Math.max(1, Math.floor(sampleRate * 0.05)); // 50ms windows
      const threshold = 0.015;
      const minSilenceMs = 350;
      const padMs = 80;

      const ranges: SilentRange[] = [];
      let silentStartSample: number | null = null;

      for (let i = 0; i < channel.length; i += windowSamples) {
        const end = Math.min(channel.length, i + windowSamples);
        let sumSq = 0;
        for (let j = i; j < end; j++) {
          const v = channel[j];
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / (end - i));
        if (rms < threshold) {
          if (silentStartSample === null) silentStartSample = i;
        } else if (silentStartSample !== null) {
          const sMs = (silentStartSample / sampleRate) * 1000 + padMs;
          const eMs = (i / sampleRate) * 1000 - padMs;
          if (eMs - sMs >= minSilenceMs) {
            ranges.push({ startMs: Math.round(sMs), endMs: Math.round(eMs) });
          }
          silentStartSample = null;
        }
      }

      if (silentStartSample !== null) {
        const sMs = (silentStartSample / sampleRate) * 1000 + padMs;
        const eMs = (channel.length / sampleRate) * 1000;
        if (eMs - sMs >= minSilenceMs) {
          ranges.push({ startMs: Math.round(sMs), endMs: Math.round(eMs) });
        }
      }
      return ranges;
    } finally {
      await ctx.close().catch(() => {});
    }
  } catch {
    return [];
  }
}

export function nextNonSilentMs(
  posMs: number,
  endMs: number,
  silentRanges?: SilentRange[]
): number | null {
  if (!silentRanges || silentRanges.length === 0) return null;
  for (const r of silentRanges) {
    if (posMs >= r.startMs && posMs < r.endMs - 40) {
      return Math.min(endMs, r.endMs);
    }
  }
  return null;
}
