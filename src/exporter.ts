import { computeOutputSize, FxRenderer } from './fx';
import { nextNonSilentMs } from './media';
import { clipOutMs, Project } from './model';

export interface ExportResult {
  blob: Blob;
  url: string;
  filename: string;
  mimeType: string;
}

function pickRecorderMimeType(): { mimeType: string; ext: string } {
  const candidates = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
  ];
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: '', ext: 'webm' };
}

export async function exportProject(
  project: Project,
  onProgress: (progress: number) => void,
  signal?: AbortSignal
): Promise<ExportResult> {
  if (project.clips.length === 0) {
    throw new Error('No clips to export');
  }

  const totalMs = Math.max(1, project.clips.reduce((acc, c) => acc + clipOutMs(c), 0));
  const totalSec = totalMs / 1000;
  const first = project.clips[0];
  const { width, height } = computeOutputSize(first.videoWidth, first.videoHeight, project);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize 2D export canvas');

  const fx = new FxRenderer();

  const video = document.createElement('video');
  video.playsInline = true;
  video.preload = 'auto';
  video.crossOrigin = 'anonymous';

  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume();
  }
  const audioDest = audioCtx.createMediaStreamDestination();

  const videoSource = audioCtx.createMediaElementSource(video);
  const videoGain = audioCtx.createGain();
  videoGain.gain.value = project.volume;
  videoSource.connect(videoGain);
  videoGain.connect(audioDest);

  let musicEl: HTMLAudioElement | null = null;
  if (project.musicUrl) {
    musicEl = document.createElement('audio');
    musicEl.src = project.musicUrl;
    musicEl.preload = 'auto';
    musicEl.loop = false;
    const musicSource = audioCtx.createMediaElementSource(musicEl);
    const musicGain = audioCtx.createGain();
    musicGain.gain.value = project.musicVolume;
    musicSource.connect(musicGain);
    musicGain.connect(audioDest);
  }

  const canvasStream = canvas.captureStream(30);
  const combinedTracks = [
    ...canvasStream.getVideoTracks(),
    ...audioDest.stream.getAudioTracks(),
  ];
  const combinedStream = new MediaStream(combinedTracks);

  const { mimeType, ext } = pickRecorderMimeType();
  const recorder = new MediaRecorder(
    combinedStream,
    mimeType ? { mimeType, videoBitsPerSecond: 6_000_000 } : { videoBitsPerSecond: 6_000_000 }
  );

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const stopPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mimeType || 'video/webm' }));
    };
    recorder.onerror = () => {
      reject(new Error('MediaRecorder encoding failed'));
    };
  });

  const cleanup = async () => {
    try {
      video.pause();
      video.src = '';
      if (musicEl) {
        musicEl.pause();
        musicEl.src = '';
      }
      combinedTracks.forEach((t) => t.stop());
      await audioCtx.close().catch(() => {});
    } catch {
      // ignore cleanup errors
    }
  };

  try {
    recorder.start(250);
    if (musicEl) {
      musicEl.currentTime = 0;
      await musicEl.play().catch(() => {});
    }

    let accumulatedOutMs = 0;

    for (const clip of project.clips) {
      if (signal?.aborted) throw new Error('Export cancelled');

      video.src = clip.url;
      await new Promise<void>((resolve, reject) => {
        const onReady = () => {
          video.removeEventListener('canplay', onReady);
          video.removeEventListener('error', onErr);
          resolve();
        };
        const onErr = () => {
          video.removeEventListener('canplay', onReady);
          video.removeEventListener('error', onErr);
          reject(new Error(`Failed to decode clip ${clip.name}`));
        };
        video.addEventListener('canplay', onReady);
        video.addEventListener('error', onErr);
      });

      video.playbackRate = clip.speed;
      video.preservesPitch = true;

      await new Promise<void>((resolve) => {
        const onSeeked = () => {
          video.removeEventListener('seeked', onSeeked);
          resolve();
        };
        video.addEventListener('seeked', onSeeked);
        video.currentTime = clip.startMs / 1000;
        setTimeout(onSeeked, 400);
      });

      await video.play();

      await new Promise<void>((resolve, reject) => {
        let rafId = 0;
        const step = () => {
          if (signal?.aborted) {
            cancelAnimationFrame(rafId);
            video.pause();
            reject(new Error('Export cancelled'));
            return;
          }

          const curMs = video.currentTime * 1000;
          if (project.silenceCut) {
            const skipTo = nextNonSilentMs(curMs, clip.endMs, clip.silentRanges);
            if (skipTo !== null && skipTo > curMs + 40) {
              video.currentTime = skipTo / 1000;
            }
          }

          const clipElapsedOutMs = Math.max(0, (video.currentTime * 1000 - clip.startMs) / clip.speed);
          const globalElapsedMs = Math.min(totalMs, accumulatedOutMs + clipElapsedOutMs);
          fx.renderFrame(ctx, video, project, globalElapsedMs / 1000, totalSec);
          onProgress(Math.min(0.99, globalElapsedMs / totalMs));

          if (video.currentTime * 1000 >= clip.endMs - 25 || video.ended) {
            cancelAnimationFrame(rafId);
            video.pause();
            resolve();
            return;
          }

          rafId = requestAnimationFrame(step);
        };
        rafId = requestAnimationFrame(step);
      });

      accumulatedOutMs += clipOutMs(clip);
    }

    onProgress(1);
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    const blob = await stopPromise;
    const filename = `LocalCut_${Date.now()}.${ext}`;
    const url = URL.createObjectURL(blob);
    return { blob, url, filename, mimeType: mimeType || 'video/webm' };
  } finally {
    if (recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    await cleanup();
  }
}
