"use client";

import { memo, useEffect, useRef, useState } from "react";
import { Grid2x2, Play, Square, Volume2 } from "lucide-react";
import type { WavMetadata } from "@/lib/audio/wav";
import type { ForwarderCore } from "@/lib/forwarder/config";

interface DualScreenPreviewProps {
  bannerRgba: Uint8ClampedArray | null;
  icon48Rgba: Uint8ClampedArray | null;
  icon24Rgba: Uint8ClampedArray | null;
  audioWav: Uint8Array | null;
  audioMeta: WavMetadata | null;
  shortTitle: string;
  publisher: string;
  titleId: string;
  core: ForwarderCore;
  workerElapsedMs: number | null;
}

const RgbaCanvas = memo(function RgbaCanvas({
  rgba,
  width,
  height,
  className,
}: {
  rgba: Uint8ClampedArray | null;
  width: number;
  height: number;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !rgba) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const copy = new Uint8ClampedArray(rgba.length);
    copy.set(rgba);
    const imgData = new ImageData(copy, width, height);
    ctx.putImageData(imgData, 0, 0);
  }, [rgba, width, height]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className={className}
    />
  );
});

export function DualScreenPreview({
  bannerRgba,
  icon48Rgba,
  icon24Rgba,
  audioWav,
  audioMeta,
  shortTitle,
  publisher,
  titleId,
  core,
  workerElapsedMs,
}: DualScreenPreviewProps) {
  const [inspectSmallIcon, setInspectSmallIcon] = useState(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const handleToggleAudio = () => {
    if (isPlayingAudio && audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      setIsPlayingAudio(false);
      return;
    }

    if (!audioWav) return;
    const copy = new Uint8Array(audioWav.byteLength);
    copy.set(audioWav);
    const blob = new Blob([copy], { type: "audio/wav" });
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audioRef.current = audio;

    audio.onended = () => {
      setIsPlayingAudio(false);
      URL.revokeObjectURL(url);
    };
    audio.onerror = () => {
      setIsPlayingAudio(false);
      URL.revokeObjectURL(url);
    };

    setIsPlayingAudio(true);
    void audio.play().catch(() => {
      setIsPlayingAudio(false);
      URL.revokeObjectURL(url);
    });
  };

  return (
    <section className="rounded-2xl border border-slate-800/90 bg-[#121621]/95 p-4 shadow-[0_18px_50px_rgba(0,0,0,0.45)]">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-100">
            Nintendo 3DS HOME Menu Preview
          </h2>
          <p className="text-[11px] text-slate-400">
            Live round-trip decoded from <span className="font-mono text-indigo-300">0x36C0</span> RGB565 Morton SMDH
          </p>
        </div>
        {workerElapsedMs !== null ? (
          <span className="rounded-md border border-slate-700/80 bg-slate-900/90 px-2 py-0.5 font-mono text-[10px] text-cyan-300">
            Worker {workerElapsedMs}ms
          </span>
        ) : null}
      </div>

      {/* Top Screen Shell (400x240 aspect ratio) */}
      <div className="rounded-2xl border border-slate-700/70 bg-gradient-to-b from-[#1B2030] to-[#131722] p-3 shadow-inner">
        <div className="mb-1.5 flex items-center justify-between px-1">
          <span className="font-mono text-[10px] uppercase tracking-widest text-slate-500">
            Top Screen • 256×128 Banner
          </span>
          <div className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399]" />
            <span className="font-mono text-[10px] text-slate-400">
              {core.toUpperCase()}
            </span>
          </div>
        </div>

        <div className="relative flex aspect-[5/3] w-full items-center justify-center overflow-hidden rounded-xl border border-slate-800 bg-[#0A0D16] p-3">
          {/* Subtle 3DS top-screen grid backdrop */}
          <div
            className="pointer-events-none absolute inset-0 opacity-25"
            style={{
              backgroundImage:
                "linear-gradient(to right, rgba(99,102,241,0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(99,102,241,0.16) 1px, transparent 1px)",
              backgroundSize: "16px 16px",
            }}
          />

          {bannerRgba ? (
            <div className="relative z-10 w-[86%] overflow-hidden rounded-lg border border-indigo-400/25 shadow-[0_14px_30px_rgba(0,0,0,0.65)] transition-transform duration-300 hover:scale-[1.02]">
              <RgbaCanvas
                rgba={bannerRgba}
                width={256}
                height={128}
                className="block h-auto w-full"
              />
            </div>
          ) : (
            <div className="relative z-10 text-center font-mono text-xs text-slate-500">
              Load a .gba ROM or Demo to render banner
            </div>
          )}

          {/* Top status overlay bar mimicking 3DS HOME Menu */}
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/55 to-transparent px-3 py-1.5 font-mono text-[10px] text-slate-300/80">
            <span>NATIVE_FIRM</span>
            <span>{titleId}</span>
          </div>
        </div>

        {/* Audio jingle bar */}
        <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0D111A] px-2.5 py-1.5">
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <Volume2 className="h-3.5 w-3.5 text-cyan-400" />
            <span className="font-mono text-[11px]">
              {audioMeta && audioMeta.valid
                ? `WAV ${audioMeta.sampleRate}Hz • ${audioMeta.bitsPerSample}-bit • ${audioMeta.durationSeconds.toFixed(2)}s`
                : "Audio jingle ready"}
            </span>
          </div>
          <button
            type="button"
            onClick={handleToggleAudio}
            disabled={!audioWav}
            className="inline-flex items-center gap-1 rounded-md border border-cyan-500/35 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-medium text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-40"
          >
            {isPlayingAudio ? (
              <>
                <Square className="h-3 w-3 fill-current" />
                <span>Stop</span>
              </>
            ) : (
              <>
                <Play className="h-3 w-3 fill-current" />
                <span>Preview Jingle</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Hinge Divider */}
      <div className="my-2 flex items-center justify-center gap-3">
        <div className="h-1 flex-1 rounded-full bg-gradient-to-r from-transparent via-slate-700/70 to-slate-700/90" />
        <div className="flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-[#0F131D] px-2.5 py-0.5">
          <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 shadow-[0_0_8px_#22d3ee]" />
          <span className="font-mono text-[9px] uppercase tracking-widest text-slate-400">
            PICA200 RGB565
          </span>
        </div>
        <div className="h-1 flex-1 rounded-full bg-gradient-to-l from-transparent via-slate-700/70 to-slate-700/90" />
      </div>

      {/* Bottom Touch Screen Shell (HOME Menu Tile Grid) */}
      <div className="mx-auto max-w-[92%] rounded-2xl border border-slate-700/70 bg-gradient-to-b from-[#171C2A] to-[#111520] p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="font-mono text-[10px] uppercase tracking-widest text-slate-500">
            Bottom Screen • HOME Menu Tile
          </span>
          <button
            type="button"
            onClick={() => setInspectSmallIcon((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/80 px-2 py-0.5 font-mono text-[10px] text-slate-300 transition hover:border-indigo-400/50 hover:text-indigo-200"
          >
            <Grid2x2 className="h-3 w-3" />
            <span>{inspectSmallIcon ? "24×24 Small" : "48×48 Large"}</span>
          </button>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0D1019] p-3">
          {/* Tooltip bubble mimicking 3DS HOME Menu hovered title */}
          <div className="mb-3 rounded-lg border border-indigo-400/30 bg-[#151B2C] px-3 py-1.5 text-center shadow-sm">
            <p className="truncate text-xs font-semibold text-slate-100">
              {shortTitle || "Untitled GBA Forwarder"}
            </p>
            <p className="truncate text-[10px] text-slate-400">
              {publisher || "3DS Y GBA"}
            </p>
          </div>

          {/* 3DS Icon Row with active highlighted center tile */}
          <div className="flex items-center justify-center gap-3 py-1">
            <div className="h-12 w-12 rounded-xl border border-slate-800 bg-slate-900/70 opacity-45" />

            <div className="relative rounded-xl border-2 border-cyan-400/90 bg-slate-950 p-1 shadow-[0_0_20px_rgba(34,211,238,0.28)]">
              {inspectSmallIcon ? (
                icon24Rgba ? (
                  <RgbaCanvas
                    rgba={icon24Rgba}
                    width={24}
                    height={24}
                    className="pixelated h-12 w-12 rounded-md"
                  />
                ) : (
                  <div className="h-12 w-12 rounded-md bg-slate-900" />
                )
              ) : icon48Rgba ? (
                <RgbaCanvas
                  rgba={icon48Rgba}
                  width={48}
                  height={48}
                  className="pixelated h-12 w-12 rounded-md"
                />
              ) : (
                <div className="h-12 w-12 rounded-md bg-slate-900" />
              )}
            </div>

            <div className="h-12 w-12 rounded-xl border border-slate-800 bg-slate-900/70 opacity-45" />
          </div>

          {/* Bottom 3DS "Open" softkey bar */}
          <div className="mt-3 flex items-center justify-between border-t border-slate-800/80 pt-2 font-mono text-[10px] text-slate-400">
            <span>Manual</span>
            <span className="rounded bg-indigo-500/20 px-3 py-0.5 font-semibold text-indigo-200">
              Open
            </span>
            <span>HOME</span>
          </div>
        </div>
      </div>
    </section>
  );
}
