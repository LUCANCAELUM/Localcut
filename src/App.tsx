import React, { useMemo, useRef, useState } from 'react';
import { VideoPreview } from './components/VideoPreview';
import { exportProject, ExportResult } from './exporter';
import { detectSilentRanges, probeVideoFile } from './media';
import {
  ASPECT_OPTIONS,
  Clip,
  clipOutMs,
  createInitialProject,
  EMOJI_OPTIONS,
  fmt,
  Look,
  LOOK_OPTIONS,
  MOTION_OPTIONS,
  Project,
  RESOLUTION_OPTIONS,
  SPEED_OPTIONS,
  TEXT_COLORS,
} from './model';

const TABS = ['Clips', 'Look', 'Motion', 'Text', 'Audio', 'Frame', 'Export'] as const;

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  label,
  value,
  min,
  max,
  step = 0.01,
  onChange,
}) => (
  <div className="flex flex-col gap-1">
    <div className="flex items-center justify-between text-xs text-zinc-300">
      <span>{label}</span>
      <span className="tabular-nums text-zinc-400">{value.toFixed(2)}</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="w-full h-1.5 cursor-pointer"
    />
  </div>
);

interface ChipsProps<T> {
  options: T[];
  selected: T;
  getLabel: (item: T) => string;
  getKey?: (item: T) => string;
  onSelect: (item: T) => void;
}

function Chips<T>({ options, selected, getLabel, getKey, onSelect }: ChipsProps<T>) {
  return (
    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
      {options.map((opt, idx) => {
        const isSelected = opt === selected;
        return (
          <button
            key={getKey ? getKey(opt) : `${idx}-${getLabel(opt)}`}
            type="button"
            onClick={() => onSelect(opt)}
            className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
              isSelected
                ? 'bg-[#8B7CFF]/25 border-[#8B7CFF] text-white'
                : 'bg-[#181822] border-white/10 text-zinc-300 hover:bg-white/10'
            }`}
          >
            {getLabel(opt)}
          </button>
        );
      })}
    </div>
  );
}

interface SwitchRowProps {
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}

const SwitchRow: React.FC<SwitchRowProps> = ({ checked, label, onChange }) => (
  <label className="flex items-center gap-3 cursor-pointer select-none py-0.5">
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
        checked ? 'bg-[#8B7CFF]' : 'bg-zinc-700'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
    <span className="text-sm text-zinc-200">{label}</span>
  </label>
);

interface TrimRangeProps {
  durationMs: number;
  startMs: number;
  endMs: number;
  onChange: (startMs: number, endMs: number) => void;
}

const TrimRange: React.FC<TrimRangeProps> = ({ durationMs, startMs, endMs, onChange }) => {
  const safeDur = Math.max(durationMs, 1);
  const leftPct = (startMs / safeDur) * 100;
  const widthPct = Math.max(0, ((endMs - startMs) / safeDur) * 100);

  return (
    <div className="relative h-8 flex items-center">
      <div className="w-full h-1.5 bg-zinc-700 rounded-full relative">
        <div
          className="absolute top-0 bottom-0 bg-[#8B7CFF] rounded-full"
          style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
        />
      </div>
      <input
        type="range"
        min={0}
        max={safeDur}
        step={50}
        value={startMs}
        onChange={(e) => {
          const nextStart = Math.min(Number(e.target.value), endMs - 300);
          onChange(Math.max(0, nextStart), endMs);
        }}
        aria-label="Trim start"
        className="absolute inset-0 w-full appearance-none bg-transparent pointer-events-none [&::-webkit-slider-thumb]:pointer-events-auto [&::-moz-range-thumb]:pointer-events-auto"
      />
      <input
        type="range"
        min={0}
        max={safeDur}
        step={50}
        value={endMs}
        onChange={(e) => {
          const nextEnd = Math.max(Number(e.target.value), startMs + 300);
          onChange(startMs, Math.min(safeDur, nextEnd));
        }}
        aria-label="Trim end"
        className="absolute inset-0 w-full appearance-none bg-transparent pointer-events-none [&::-webkit-slider-thumb]:pointer-events-auto [&::-moz-range-thumb]:pointer-events-auto"
      />
    </div>
  );
};

export function App() {
  const [project, setProject] = useState<Project>(createInitialProject);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<number>(0);
  const [status, setStatus] = useState<string>('');
  const [progress, setProgress] = useState<number>(-1);
  const [exportResult, setExportResult] = useState<ExportResult | null>(null);
  const [loadingVideos, setLoadingVideos] = useState(false);

  const playheadRef = useRef<number>(0);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const musicInputRef = useRef<HTMLInputElement | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);

  const selectedClip = useMemo(
    () => project.clips.find((c) => c.id === selectedId) ?? project.clips[0] ?? null,
    [project.clips, selectedId]
  );

  const updateClip = (id: string, updater: (clip: Clip) => Clip) => {
    setProject((prev) => ({
      ...prev,
      clips: prev.clips.map((c) => (c.id === id ? updater(c) : c)),
    }));
  };

  const handleAddVideos = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setLoadingVideos(true);
    try {
      const selected = Array.from(files).slice(0, 10);
      const probed = await Promise.all(selected.map((f) => probeVideoFile(f)));
      const valid = probed.filter((c): c is Clip => c !== null);
      if (valid.length > 0) {
        if (project.silenceCut) {
          await Promise.all(
            valid.map(async (c) => {
              c.silentRanges = await detectSilentRanges(c.file);
            })
          );
        }
        setProject((prev) => ({ ...prev, clips: [...prev.clips, ...valid] }));
        setSelectedId((prevId) => prevId ?? valid[0].id);
      }
    } finally {
      setLoadingVideos(false);
      if (videoInputRef.current) videoInputRef.current.value = '';
    }
  };

  const handleToggleSilenceCut = async (enabled: boolean) => {
    setProject((prev) => ({ ...prev, silenceCut: enabled }));
    if (enabled) {
      const clipsToScan = project.clips.filter((c) => !c.silentRanges);
      if (clipsToScan.length > 0) {
        const scanned = await Promise.all(
          clipsToScan.map(async (c) => ({
            id: c.id,
            ranges: await detectSilentRanges(c.file),
          }))
        );
        setProject((prev) => ({
          ...prev,
          clips: prev.clips.map((c) => {
            const match = scanned.find((s) => s.id === c.id);
            return match ? { ...c, silentRanges: match.ranges } : c;
          }),
        }));
      }
    }
  };

  const handleAddMusic = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    if (project.musicUrl) {
      URL.revokeObjectURL(project.musicUrl);
    }
    const url = URL.createObjectURL(file);
    setProject((prev) => ({
      ...prev,
      musicUrl: url,
      musicName: file.name,
      musicFile: file,
    }));
    if (musicInputRef.current) musicInputRef.current.value = '';
  };

  const handleRemoveMusic = () => {
    if (project.musicUrl) {
      URL.revokeObjectURL(project.musicUrl);
    }
    setProject((prev) => ({
      ...prev,
      musicUrl: null,
      musicName: null,
      musicFile: null,
    }));
  };

  const handleSplit = () => {
    if (!selectedClip) return;
    const at = Math.round(selectedClip.startMs + playheadRef.current);
    if (at > selectedClip.startMs + 300 && at < selectedClip.endMs - 300) {
      const firstPart: Clip = { ...selectedClip, endMs: at };
      const secondPart: Clip = {
        ...selectedClip,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        startMs: at,
      };
      setProject((prev) => ({
        ...prev,
        clips: prev.clips.flatMap((c) =>
          c.id === selectedClip.id ? [firstPart, secondPart] : [c]
        ),
      }));
    }
  };

  const handleDuplicate = () => {
    if (!selectedClip) return;
    const copy: Clip = {
      ...selectedClip,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    };
    setProject((prev) => ({
      ...prev,
      clips: prev.clips.flatMap((c) => (c.id === selectedClip.id ? [c, copy] : [c])),
    }));
  };

  const handleMove = (dir: -1 | 1) => {
    if (!selectedClip) return;
    setProject((prev) => {
      const idx = prev.clips.findIndex((c) => c.id === selectedClip.id);
      const nextIdx = idx + dir;
      if (idx < 0 || nextIdx < 0 || nextIdx >= prev.clips.length) return prev;
      const copy = [...prev.clips];
      const [moved] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, moved);
      return { ...prev, clips: copy };
    });
  };

  const handleDelete = () => {
    if (!selectedClip) return;
    const idToDelete = selectedClip.id;
    setProject((prev) => ({
      ...prev,
      clips: prev.clips.filter((c) => c.id !== idToDelete),
    }));
    setSelectedId(null);
  };

  const handleExport = async () => {
    if (project.clips.length === 0 || progress >= 0) return;
    if (exportResult?.url) {
      URL.revokeObjectURL(exportResult.url);
      setExportResult(null);
    }
    const controller = new AbortController();
    exportAbortRef.current = controller;
    setProgress(0);
    setStatus('Rendering in browser…');

    try {
      const res = await exportProject(project, (p) => setProgress(p), controller.signal);
      setExportResult(res);
      setProgress(-1);
      setStatus(`Saved ${res.filename} ✅`);

      const a = document.createElement('a');
      a.href = res.url;
      a.download = res.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      setProgress(-1);
      setStatus(
        `Export failed: ${err instanceof Error ? err.message : 'Unknown error'}`
      );
    } finally {
      exportAbortRef.current = null;
    }
  };

  const totalOutMs = project.clips.reduce((acc, c) => acc + clipOutMs(c), 0);

  return (
    <div className="min-h-screen h-screen flex flex-col bg-[#0E0E14] text-white max-w-2xl mx-auto border-x border-white/5">
      {/* Live Video Preview */}
      <VideoPreview
        project={project}
        selectedClip={selectedClip}
        playheadRef={playheadRef}
      />

      {/* Clip Strip */}
      <div className="flex items-start gap-2 p-2 overflow-x-auto no-scrollbar border-b border-white/10 min-h-[96px] bg-[#111119]">
        {project.clips.length === 0 ? (
          <div className="text-xs text-zinc-500 px-1 py-5">No clips added yet</div>
        ) : (
          project.clips.map((c) => {
            const isSel = c.id === selectedClip?.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedId(c.id)}
                className="flex flex-col items-start shrink-0 text-left cursor-pointer group"
              >
                <div
                  className={`w-16 h-16 rounded-lg overflow-hidden bg-zinc-800 border-2 transition-colors ${
                    isSel ? 'border-[#8B7CFF]' : 'border-transparent group-hover:border-white/30'
                  }`}
                >
                  {c.thumbnailUrl ? (
                    <img
                      src={c.thumbnailUrl}
                      alt={c.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-zinc-700" />
                  )}
                </div>
                <span className="text-[10px] tabular-nums text-zinc-300 mt-1">
                  {fmt(clipOutMs(c))}
                  {c.speed !== 1 ? ` ${c.speed}x` : ''}
                </span>
              </button>
            );
          })
        )}
      </div>

      {/* Scrollable Tab Row */}
      <div className="flex items-center overflow-x-auto no-scrollbar border-b border-white/10 bg-[#14141E] shrink-0">
        {TABS.map((label, idx) => {
          const active = tab === idx;
          return (
            <button
              key={label}
              type="button"
              onClick={() => setTab(idx)}
              className={`px-4 py-2.5 text-sm font-medium shrink-0 border-b-2 transition-colors cursor-pointer ${
                active
                  ? 'border-[#8B7CFF] text-[#8B7CFF]'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* Hidden File Inputs */}
      <input
        ref={videoInputRef}
        type="file"
        accept="video/*"
        multiple
        className="hidden"
        onChange={(e) => void handleAddVideos(e.target.files)}
      />
      <input
        ref={musicInputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(e) => handleAddMusic(e.target.files)}
      />

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
        {tab === 0 && (
          <>
            <div>
              <button
                type="button"
                disabled={loadingVideos}
                onClick={() => videoInputRef.current?.click()}
                className="px-4 py-2 rounded-full bg-[#8B7CFF] text-[#0E0E14] font-semibold text-sm hover:bg-[#9D90FF] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {loadingVideos ? 'Loading videos…' : '+ Add videos'}
              </button>
            </div>

            {selectedClip && (
              <div className="flex flex-col gap-3">
                <div className="text-xs text-zinc-300">
                  Trim{' '}
                  <span className="tabular-nums text-white font-medium">
                    {fmt(selectedClip.startMs)} – {fmt(selectedClip.endMs)}
                  </span>
                </div>
                <TrimRange
                  durationMs={selectedClip.durationMs}
                  startMs={selectedClip.startMs}
                  endMs={selectedClip.endMs}
                  onChange={(s, e) =>
                    updateClip(selectedClip.id, (c) => ({
                      ...c,
                      startMs: s,
                      endMs: e,
                    }))
                  }
                />

                <div className="text-xs text-zinc-300">Speed (pitch preserved)</div>
                <Chips
                  options={SPEED_OPTIONS}
                  selected={selectedClip.speed}
                  getLabel={(s) => `${s}x`}
                  onSelect={(s) =>
                    updateClip(selectedClip.id, (c) => ({ ...c, speed: s }))
                  }
                />

                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
                  <button
                    type="button"
                    onClick={handleSplit}
                    className="shrink-0 px-3 py-1.5 rounded-full border border-white/20 text-xs font-medium hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    ✂ Split at playhead
                  </button>
                  <button
                    type="button"
                    onClick={handleDuplicate}
                    className="shrink-0 px-3 py-1.5 rounded-full border border-white/20 text-xs font-medium hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMove(-1)}
                    className="shrink-0 px-3 py-1.5 rounded-full border border-white/20 text-xs font-medium hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    ◀
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMove(1)}
                    className="shrink-0 px-3 py-1.5 rounded-full border border-white/20 text-xs font-medium hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    ▶
                  </button>
                  <button
                    type="button"
                    onClick={handleDelete}
                    className="shrink-0 px-3 py-1.5 rounded-full border border-red-400/30 text-red-300 text-xs font-medium hover:bg-red-500/15 transition-colors cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {tab === 1 && (
          <>
            <Chips
              options={LOOK_OPTIONS}
              selected={LOOK_OPTIONS.find((o) => o.value === project.look) ?? LOOK_OPTIONS[0]}
              getLabel={(o) => o.label}
              getKey={(o) => o.value}
              onSelect={(o) => setProject((p) => ({ ...p, look: o.value }))}
            />
            <SliderRow
              label="Brightness"
              value={project.brightness}
              min={-0.5}
              max={0.5}
              onChange={(v) => setProject((p) => ({ ...p, brightness: v }))}
            />
            <SliderRow
              label="Contrast"
              value={project.contrast}
              min={-0.5}
              max={0.5}
              onChange={(v) => setProject((p) => ({ ...p, contrast: v }))}
            />
            <SliderRow
              label="Saturation"
              value={project.saturation}
              min={-1}
              max={1}
              onChange={(v) => setProject((p) => ({ ...p, saturation: v }))}
            />
            <SliderRow
              label="Warmth"
              value={project.temperature}
              min={-1}
              max={1}
              onChange={(v) => setProject((p) => ({ ...p, temperature: v }))}
            />
            <SwitchRow
              checked={project.fade}
              label="Fade in / out"
              onChange={(v) => setProject((p) => ({ ...p, fade: v }))}
            />
            <div>
              <button
                type="button"
                onClick={() =>
                  setProject((p) => ({
                    ...p,
                    look: Look.NONE,
                    brightness: 0,
                    contrast: 0,
                    saturation: 0,
                    temperature: 0,
                    fade: false,
                  }))
                }
                className="text-xs font-medium text-[#8B7CFF] hover:underline cursor-pointer py-1"
              >
                Reset look
              </button>
            </div>
          </>
        )}

        {tab === 2 && (
          <>
            <Chips
              options={MOTION_OPTIONS}
              selected={
                MOTION_OPTIONS.find((o) => o.value === project.motion) ?? MOTION_OPTIONS[0]
              }
              getLabel={(o) => o.label}
              getKey={(o) => o.value}
              onSelect={(o) => setProject((p) => ({ ...p, motion: o.value }))}
            />
            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() =>
                  setProject((p) => ({ ...p, rotation: (p.rotation + 90) % 360 }))
                }
                className="px-4 py-1.5 rounded-full border border-white/20 text-xs font-medium hover:bg-white/10 transition-colors cursor-pointer"
              >
                Rotate 90°
              </button>
              <span className="text-sm text-zinc-300">Now: {project.rotation}°</span>
            </div>
          </>
        )}

        {tab === 3 && (
          <>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-zinc-400">Title / caption</span>
              <input
                type="text"
                value={project.text}
                placeholder="Enter caption text…"
                onChange={(e) => setProject((p) => ({ ...p, text: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg bg-[#181822] border border-white/15 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-[#8B7CFF]"
              />
            </label>

            <Chips
              options={TEXT_COLORS}
              selected={
                TEXT_COLORS.find((c) => c.value === project.textColor) ?? TEXT_COLORS[0]
              }
              getLabel={(c) => c.label}
              getKey={(c) => c.value}
              onSelect={(c) => setProject((p) => ({ ...p, textColor: c.value }))}
            />

            <SwitchRow
              checked={project.textBg}
              label="Dark caption box"
              onChange={(v) => setProject((p) => ({ ...p, textBg: v }))}
            />

            <SliderRow
              label="Text X"
              value={project.textX}
              min={-1}
              max={1}
              onChange={(v) => setProject((p) => ({ ...p, textX: v }))}
            />
            <SliderRow
              label="Text Y"
              value={project.textY}
              min={-1}
              max={1}
              onChange={(v) => setProject((p) => ({ ...p, textY: v }))}
            />
            <SliderRow
              label="Text size"
              value={project.textScale}
              min={0.5}
              max={4}
              onChange={(v) => setProject((p) => ({ ...p, textScale: v }))}
            />

            <div className="text-xs text-zinc-300 pt-1">Sticker</div>
            <Chips
              options={EMOJI_OPTIONS}
              selected={project.emoji}
              getLabel={(e) => (e === '' ? 'None' : e)}
              onSelect={(e) => setProject((p) => ({ ...p, emoji: e }))}
            />

            <SliderRow
              label="Sticker X"
              value={project.emojiX}
              min={-1}
              max={1}
              onChange={(v) => setProject((p) => ({ ...p, emojiX: v }))}
            />
            <SliderRow
              label="Sticker Y"
              value={project.emojiY}
              min={-1}
              max={1}
              onChange={(v) => setProject((p) => ({ ...p, emojiY: v }))}
            />
            <SliderRow
              label="Sticker size"
              value={project.emojiScale}
              min={0.2}
              max={3}
              onChange={(v) => setProject((p) => ({ ...p, emojiScale: v }))}
            />
          </>
        )}

        {tab === 4 && (
          <>
            <SliderRow
              label="Video volume"
              value={project.volume}
              min={0}
              max={2}
              onChange={(v) => setProject((p) => ({ ...p, volume: v }))}
            />
            <SwitchRow
              checked={project.silenceCut}
              label="Auto-cut silence (jump-cut mode)"
              onChange={(v) => void handleToggleSilenceCut(v)}
            />
            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => musicInputRef.current?.click()}
                className="px-4 py-1.5 rounded-full border border-white/20 text-xs font-medium hover:bg-white/10 transition-colors cursor-pointer"
              >
                {project.musicUrl ? 'Change music track' : '+ Add music track'}
              </button>
              {project.musicName && (
                <span className="text-xs text-zinc-400 truncate max-w-[200px]">
                  {project.musicName}
                </span>
              )}
            </div>
            {project.musicUrl && (
              <>
                <SliderRow
                  label="Music volume"
                  value={project.musicVolume}
                  min={0}
                  max={1.5}
                  onChange={(v) => setProject((p) => ({ ...p, musicVolume: v }))}
                />
                <div>
                  <button
                    type="button"
                    onClick={handleRemoveMusic}
                    className="text-xs font-medium text-[#8B7CFF] hover:underline cursor-pointer"
                  >
                    Remove music
                  </button>
                </div>
              </>
            )}
          </>
        )}

        {tab === 5 && (
          <>
            <div className="text-xs text-zinc-300">Aspect ratio</div>
            <Chips
              options={ASPECT_OPTIONS}
              selected={
                ASPECT_OPTIONS.find((o) => o.value === project.aspect) ?? ASPECT_OPTIONS[0]
              }
              getLabel={(o) => o.label}
              getKey={(o) => o.value}
              onSelect={(o) => setProject((p) => ({ ...p, aspect: o.value }))}
            />
            <SwitchRow
              checked={project.fill}
              label={project.fill ? 'Fill (smart crop)' : 'Fit (bars)'}
              onChange={(v) => setProject((p) => ({ ...p, fill: v }))}
            />
            <div className="text-xs text-zinc-300">Output resolution</div>
            <Chips
              options={RESOLUTION_OPTIONS}
              selected={project.height}
              getLabel={(h) => (h === 0 ? 'Source' : `${h}p`)}
              onSelect={(h) => setProject((p) => ({ ...p, height: h }))}
            />
          </>
        )}

        {tab === 6 && (
          <div className="flex flex-col gap-3">
            <div className="text-sm text-zinc-200">
              {project.clips.length} clip(s) • final length {fmt(totalOutMs)}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={project.clips.length === 0 || progress >= 0}
                onClick={() => void handleExport()}
                className="px-5 py-2 rounded-full bg-[#8B7CFF] text-[#0E0E14] font-semibold text-sm hover:bg-[#9D90FF] disabled:opacity-40 transition-colors cursor-pointer"
              >
                Export video
              </button>
              {progress >= 0 && (
                <button
                  type="button"
                  onClick={() => exportAbortRef.current?.abort()}
                  className="px-4 py-2 rounded-full border border-white/20 text-xs font-medium hover:bg-white/10 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>

            {progress >= 0 && (
              <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#3DDCFF] transition-all duration-150"
                  style={{ width: `${Math.round(progress * 100)}%` }}
                />
              </div>
            )}

            {status && <div className="text-sm text-zinc-200">{status}</div>}

            {exportResult && (
              <div>
                <a
                  href={exportResult.url}
                  download={exportResult.filename}
                  className="inline-block px-4 py-1.5 rounded-full border border-[#3DDCFF]/50 text-[#3DDCFF] text-xs font-medium hover:bg-[#3DDCFF]/10 transition-colors"
                >
                  Download {exportResult.filename}
                </a>
              </div>
            )}

            <p className="text-xs text-zinc-500 pt-1">
              100% offline. No watermark, no account, no limits.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
