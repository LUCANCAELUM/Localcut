import React, { useEffect, useRef, useState } from 'react';
import { computeOutputSize, FxRenderer } from '../fx';
import { nextNonSilentMs } from '../media';
import { Clip, clipOutMs, fmt, Project } from '../model';

interface VideoPreviewProps {
  project: Project;
  selectedClip: Clip | null;
  playheadRef: React.MutableRefObject<number>;
}

export const VideoPreview: React.FC<VideoPreviewProps> = ({
  project,
  selectedClip,
  playheadRef,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const musicRef = useRef<HTMLAudioElement | null>(null);
  const fxRef = useRef<FxRenderer | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const videoGainRef = useRef<GainNode | null>(null);
  const musicGainRef = useRef<GainNode | null>(null);
  const videoConnectedRef = useRef(false);
  const musicConnectedRef = useRef(false);

  const projectRef = useRef(project);
  projectRef.current = project;
  const clipRef = useRef(selectedClip);
  clipRef.current = selectedClip;

  const [playing, setPlaying] = useState(true);
  const [posMs, setPosMs] = useState(0);
  const playingRef = useRef(playing);
  playingRef.current = playing;

  const ensureAudioGraph = () => {
    if (!audioCtxRef.current) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      audioCtxRef.current = new AudioCtx();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    if (videoRef.current && !videoConnectedRef.current) {
      try {
        const src = ctx.createMediaElementSource(videoRef.current);
        const gain = ctx.createGain();
        gain.gain.value = projectRef.current.volume;
        src.connect(gain);
        gain.connect(ctx.destination);
        videoGainRef.current = gain;
        videoConnectedRef.current = true;
      } catch {
        // fallback if already connected
      }
    }

    if (musicRef.current && !musicConnectedRef.current) {
      try {
        const src = ctx.createMediaElementSource(musicRef.current);
        const gain = ctx.createGain();
        gain.gain.value = projectRef.current.musicVolume;
        src.connect(gain);
        gain.connect(ctx.destination);
        musicGainRef.current = gain;
        musicConnectedRef.current = true;
      } catch {
        // fallback
      }
    }
  };

  // Load selected clip into hidden video element
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (!selectedClip) {
      video.pause();
      video.removeAttribute('src');
      video.load();
      setPosMs(0);
      playheadRef.current = 0;
      return;
    }

    const startSec = selectedClip.startMs / 1000;
    const needsLoad = video.dataset.clipId !== selectedClip.id;

    if (needsLoad) {
      video.dataset.clipId = selectedClip.id;
      video.src = selectedClip.url;
    }

    const applyStartAndPlay = () => {
      video.playbackRate = selectedClip.speed;
      video.preservesPitch = true;
      if (video.currentTime < startSec || video.currentTime * 1000 >= selectedClip.endMs) {
        video.currentTime = startSec;
      }
      if (playingRef.current) {
        void video.play().catch(() => {
          // Autoplay might require user gesture when unmuted
          setPlaying(false);
        });
      }
    };

    if (needsLoad) {
      const onLoaded = () => {
        applyStartAndPlay();
      };
      video.addEventListener('loadeddata', onLoaded, { once: true });
      return () => video.removeEventListener('loadeddata', onLoaded);
    } else {
      applyStartAndPlay();
    }
  }, [selectedClip?.id, selectedClip?.startMs, selectedClip?.endMs, playheadRef]);

  // Speed updates
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !selectedClip) return;
    video.playbackRate = selectedClip.speed;
    video.preservesPitch = true;
  }, [selectedClip?.speed]);

  // Volume updates (supports 0..200% via Web Audio GainNode)
  useEffect(() => {
    if (videoGainRef.current) {
      videoGainRef.current.gain.value = project.volume;
    } else if (videoRef.current) {
      videoRef.current.volume = Math.min(1, Math.max(0, project.volume));
    }
  }, [project.volume]);

  // Music volume & source updates
  useEffect(() => {
    if (musicGainRef.current) {
      musicGainRef.current.gain.value = project.musicVolume;
    } else if (musicRef.current) {
      musicRef.current.volume = Math.min(1, Math.max(0, project.musicVolume));
    }
  }, [project.musicVolume]);

  useEffect(() => {
    const music = musicRef.current;
    if (!music) return;
    if (!project.musicUrl) {
      music.pause();
      music.removeAttribute('src');
      music.load();
      return;
    }
    music.src = project.musicUrl;
    music.loop = true;
    if (playingRef.current && clipRef.current) {
      void music.play().catch(() => {});
    }
  }, [project.musicUrl]);

  // Render loop syncing canvas to hidden video + live FxRenderer
  useEffect(() => {
    if (!fxRef.current) {
      fxRef.current = new FxRenderer();
    }
    let rafId = 0;
    let lastUiUpdate = 0;

    const renderLoop = (now: number) => {
      const canvas = canvasRef.current;
      const video = videoRef.current;
      const clip = clipRef.current;
      const proj = projectRef.current;

      if (canvas && video && clip) {
        const curMs = video.currentTime * 1000;
        if (playingRef.current && curMs >= clip.endMs - 20) {
          video.currentTime = clip.startMs / 1000;
        } else if (playingRef.current && curMs < clip.startMs - 50) {
          video.currentTime = clip.startMs / 1000;
        }

        if (playingRef.current && proj.silenceCut) {
          const skipTo = nextNonSilentMs(curMs, clip.endMs, clip.silentRanges);
          if (skipTo !== null && skipTo > curMs + 40) {
            video.currentTime = skipTo / 1000;
          }
        }

        const relOutMs = Math.max(0, (video.currentTime * 1000 - clip.startMs) / clip.speed);
        const totalOutMs = Math.max(1, clipOutMs(clip));
        playheadRef.current = Math.max(0, video.currentTime * 1000 - clip.startMs);

        if (now - lastUiUpdate > 80) {
          setPosMs(relOutMs);
          lastUiUpdate = now;
        }

        const { width, height } = computeOutputSize(
          clip.videoWidth,
          clip.videoHeight,
          proj,
          480
        );
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        const ctx = canvas.getContext('2d');
        if (ctx && video.readyState >= 2) {
          fxRef.current!.renderFrame(
            ctx,
            video,
            proj,
            relOutMs / 1000,
            totalOutMs / 1000
          );
        }
      }
      rafId = requestAnimationFrame(renderLoop);
    };

    rafId = requestAnimationFrame(renderLoop);
    return () => cancelAnimationFrame(rafId);
  }, [playheadRef]);

  useEffect(() => {
    return () => {
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const togglePlay = () => {
    const video = videoRef.current;
    const music = musicRef.current;
    if (!video || !selectedClip) return;
    ensureAudioGraph();
    if (video.paused) {
      void video.play().catch(() => {});
      if (music && project.musicUrl) {
        void music.play().catch(() => {});
      }
      setPlaying(true);
    } else {
      video.pause();
      if (music) music.pause();
      setPlaying(false);
    }
  };

  const handleScrub = (e: React.ChangeEvent<HTMLInputElement>) => {
    const video = videoRef.current;
    if (!video || !selectedClip) return;
    const targetOutMs = Number(e.target.value);
    const sourceMs = selectedClip.startMs + targetOutMs * selectedClip.speed;
    video.currentTime = Math.min(selectedClip.endMs, Math.max(selectedClip.startMs, sourceMs)) / 1000;
    playheadRef.current = Math.max(0, sourceMs - selectedClip.startMs);
    setPosMs(targetOutMs);
  };

  const clipOutTotal = selectedClip ? clipOutMs(selectedClip) : 0;

  return (
    <div className="w-full bg-black flex flex-col">
      <div className="relative w-full h-[250px] sm:h-[310px] flex items-center justify-center overflow-hidden bg-black">
        {!selectedClip ? (
          <p className="text-sm text-zinc-400">Add videos to start editing</p>
        ) : (
          <canvas
            ref={canvasRef}
            onClick={togglePlay}
            className="max-h-full max-w-full object-contain cursor-pointer"
          />
        )}

        <video ref={videoRef} playsInline className="hidden" />
        <audio ref={musicRef} className="hidden" />
      </div>

      {selectedClip && (
        <div className="flex items-center gap-3 px-3 py-1.5 bg-[#12121A] border-t border-white/10">
          <button
            type="button"
            onClick={togglePlay}
            className="px-2.5 py-1 rounded-md text-xs font-medium bg-[#8B7CFF]/20 text-[#8B7CFF] hover:bg-[#8B7CFF]/30 transition-colors cursor-pointer"
          >
            {playing ? 'Pause' : 'Play'}
          </button>
          <input
            type="range"
            min={0}
            max={Math.max(1, clipOutTotal)}
            step={20}
            value={Math.min(posMs, clipOutTotal)}
            onChange={handleScrub}
            className="flex-1 h-1.5 cursor-pointer"
          />
          <span className="text-[11px] tabular-nums text-zinc-400 shrink-0">
            {fmt(posMs)} / {fmt(clipOutTotal)}
          </span>
        </div>
      )}
    </div>
  );
};
