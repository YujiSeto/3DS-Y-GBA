"use client";

import { memo, useEffect, useRef, useState } from "react";
import { Play, Square } from "lucide-react";

interface DualScreenPreviewProps {
  cartridgeLabelRgba: Uint8ClampedArray | null;
  nameStripRgba: Uint8ClampedArray | null;
  shellRgb: [number, number, number];
  lipRgb: [number, number, number];
  icon48Rgba: Uint8ClampedArray | null;
  audioWav: Uint8Array | null;
  shortTitle: string;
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
    ctx.putImageData(new ImageData(copy, width, height), 0, 0);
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
  cartridgeLabelRgba,
  nameStripRgba,
  shellRgb,
  lipRgb,
  icon48Rgba,
  audioWav,
  shortTitle,
}: DualScreenPreviewProps) {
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

  const shellCss = `rgb(${shellRgb.join(",")})`;
  const lipCss = `rgb(${lipRgb.join(",")})`;
  const darkShellCss = `rgb(${Math.max(0, shellRgb[0] - 32)}, ${Math.max(0, shellRgb[1] - 32)}, ${Math.max(0, shellRgb[2] - 32)})`;

  return (
    <section className="rounded-3xl border border-slate-800/80 bg-[#121621]/90 p-4 shadow-[0_20px_50px_rgba(0,0,0,0.45)]">
      {/* 3DS Top Screen — Animated 3D GBA Cartridge Banner */}
      <div className="relative flex aspect-[5/3] w-full flex-col items-center justify-center overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-b from-[#171E30] via-[#101522] to-[#0B0E17] p-4">
        {/* Subtle radial ambient glow matching the cartridge color */}
        <div
          className="pointer-events-none absolute inset-0 opacity-25"
          style={{
            background: `radial-gradient(circle at 50% 42%, ${lipCss}, transparent 66%)`,
          }}
        />

        {/* Minimal Audio Jingle Preview Pill */}
        <button
          type="button"
          onClick={handleToggleAudio}
          disabled={!audioWav}
          title="Preview 3DS HOME Menu jingle"
          className="absolute right-2.5 top-2.5 z-20 flex h-7 w-7 items-center justify-center rounded-full border border-white/10 bg-black/35 text-slate-300 backdrop-blur-sm transition hover:border-cyan-400/50 hover:text-cyan-200 disabled:opacity-40"
        >
          {isPlayingAudio ? (
            <Square className="h-2.5 w-2.5 fill-current" />
          ) : (
            <Play className="ml-0.5 h-3 w-3 fill-current" />
          )}
        </button>

        {/* Live 3D Floating & Turning Stepped GBA Cartridge (matches cartridge3d.cgfx 1:1) */}
        <div
          className="relative z-10 flex flex-col items-center"
          style={{ perspective: "680px" }}
        >
          <div className="animate-gba-cart-3d relative w-[184px] sm:w-[206px]">
            {/* Overhanging Stepped GBA Top Grip Shoulder Lip (wider + proud in Z) */}
            <div
              className="relative z-10 mx-[-8px] flex h-[25px] items-center justify-center rounded-[3px] border-x border-t border-white/25 border-b border-black/35 shadow-[0_4px_10px_rgba(0,0,0,0.45)]"
              style={{
                background: `linear-gradient(180deg, ${lipCss}, ${shellCss})`,
                transform: "translateZ(3px)",
              }}
            >
              <div
                className="flex h-[13px] w-[66%] items-center justify-center rounded-full border border-black/45 shadow-inner"
                style={{ background: darkShellCss }}
              >
                <span className="font-gba text-[7px] font-bold italic tracking-[0.12em] text-white/60">
                  GAME BOY ADVANCE
                </span>
              </div>
            </div>

            {/* Narrower Recessed Main Horizontal GBA Cartridge Body */}
            <div
              className="relative rounded-b-[4px] border-x border-b border-black/45 px-2.5 pb-2.5 pt-2 shadow-[0_18px_28px_rgba(0,0,0,0.65)]"
              style={{
                background: `linear-gradient(180deg, ${shellCss}, ${darkShellCss})`,
              }}
            >
              {/* Cast overhang shadow directly beneath the projecting top lip */}
              <div className="pointer-events-none absolute inset-x-0 top-0 h-2 bg-gradient-to-b from-black/45 to-transparent" />

              {/* Subtle molded side grip grooves */}
              <div className="pointer-events-none absolute left-0 top-1.5 bottom-3 w-[3.5px] rounded-r bg-black/28" />
              <div className="pointer-events-none absolute right-0 top-1.5 bottom-3 w-[3.5px] rounded-l bg-black/28" />

              {/* Front Recessed 2:1 Cartridge Sticker Label */}
              <div className="overflow-hidden rounded-[4px] border-2 border-[#080A10] bg-[#0B0D14] shadow-[0_1px_0_rgba(255,255,255,0.2)]">
                {cartridgeLabelRgba ? (
                  <RgbaCanvas
                    rgba={cartridgeLabelRgba}
                    width={256}
                    height={128}
                    className="block aspect-[2/1] h-auto w-full"
                  />
                ) : (
                  <div className="aspect-[2/1] w-full bg-slate-900" />
                )}
              </div>

              {/* Bottom Downward Insertion Triangle */}
              <div className="mt-1.5 flex justify-center">
                <div
                  className="h-0 w-0 border-l-[5.5px] border-r-[5.5px] border-t-[5.5px] border-l-transparent border-r-transparent opacity-65"
                  style={{ borderTopColor: "rgba(0,0,0,0.68)" }}
                />
              </div>
            </div>
          </div>

          {/* Floating Transparent GBA-Outlined Title (pixel-for-pixel match with 3DS NAME TXOB) */}
          <div className="mt-2.5 flex h-[54px] w-[224px] items-center justify-center">
            {nameStripRgba ? (
              <RgbaCanvas
                rgba={nameStripRgba}
                width={256}
                height={64}
                className="h-auto w-full"
              />
            ) : (
              <p className="truncate font-gba text-sm font-bold italic uppercase tracking-wide text-white">
                {shortTitle || "GBA Game"}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Subtle 3DS Hinge */}
      <div className="my-2.5 flex items-center justify-center">
        <div className="h-[3px] w-16 rounded-full bg-slate-800" />
      </div>

      {/* 3DS Bottom Screen — Clean Edge-to-Edge HOME Menu Box Art Tile */}
      <div className="mx-auto max-w-[88%] rounded-2xl border border-slate-800 bg-[#0D1019] p-3.5">
        <div className="mb-3 truncate text-center font-gba text-xs font-bold italic uppercase tracking-wide text-slate-200">
          {shortTitle || "GBA Game"}
        </div>

        <div className="flex items-center justify-center gap-3">
          <div className="h-12 w-12 rounded-xl border border-slate-800/90 bg-slate-900/50" />
          <div className="overflow-hidden rounded-xl border-2 border-cyan-400/90 bg-slate-950 shadow-[0_0_20px_rgba(34,211,238,0.22)]">
            {icon48Rgba ? (
              <RgbaCanvas
                rgba={icon48Rgba}
                width={48}
                height={48}
                className="pixelated block h-12 w-12"
              />
            ) : (
              <div className="h-12 w-12 bg-slate-900" />
            )}
          </div>
          <div className="h-12 w-12 rounded-xl border border-slate-800/90 bg-slate-900/50" />
        </div>
      </div>
    </section>
  );
}
