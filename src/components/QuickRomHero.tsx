"use client";

import { useRef, useState } from "react";
import {
  AlertTriangle,
  Globe,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";

export interface SampleHeaderPreset {
  label: string;
  title: string;
  gameCode: string;
  makerCode: string;
  fileName: string;
}

export const SAMPLE_HEADER_PRESETS: readonly SampleHeaderPreset[] = [
  {
    label: "Pokémon Emerald (BPEE)",
    title: "POKEMON EMER",
    gameCode: "BPEE",
    makerCode: "01",
    fileName: "Pokemon - Emerald Version (USA, Europe).gba",
  },
  {
    label: "Metroid: Zero Mission (BMXE)",
    title: "METROID ZERO",
    gameCode: "BMXE",
    makerCode: "01",
    fileName: "Metroid - Zero Mission (USA).gba",
  },
  {
    label: "Zelda: The Minish Cap (BZME)",
    title: "ZELDA MINISH",
    gameCode: "BZME",
    makerCode: "01",
    fileName: "Legend of Zelda, The - The Minish Cap (USA).gba",
  },
  {
    label: "Mario Kart: Super Circuit (AMKE)",
    title: "MARIOKARTADV",
    gameCode: "AMKE",
    makerCode: "01",
    fileName: "Mario Kart - Super Circuit (USA).gba",
  },
];

interface QuickRomHeroProps {
  autoFetchCover: boolean;
  isParsing: boolean;
  parseError: string | null;
  onToggleAutoFetchCover: (enabled: boolean) => void;
  onSelectRomFile: (file: File) => void;
  onSelectSample: (preset: SampleHeaderPreset) => void;
}

export function QuickRomHero({
  autoFetchCover,
  isParsing,
  parseError,
  onToggleAutoFetchCover,
  onSelectRomFile,
  onSelectSample,
}: QuickRomHeroProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = (files: FileList | null) => {
    const file = files?.[0];
    if (file) onSelectRomFile(file);
  };

  return (
    <section className="mx-auto max-w-3xl py-6 sm:py-10">
      <div className="mb-7 text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 font-mono text-[11px] font-medium text-indigo-300">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
          <span>100% Client-Side • NATIVE_FIRM gpSP / mGBA</span>
        </span>
        <h2 className="mt-4 font-display text-3xl font-bold tracking-tight text-slate-50 sm:text-4xl">
          Drop your GBA ROM. Get your 3DS forwarder.
        </h2>
        <p className="mx-auto mt-2.5 max-w-xl text-sm leading-relaxed text-slate-400">
          Reads the GBA header locally in a Web Worker, automatically fetches official box art &amp; title by Game Code, encodes the PICA200{" "}
          <span className="font-mono text-slate-300">0x36C0</span> SMDH icon, and prepares your{" "}
          <span className="font-mono text-cyan-300">.cia</span> pipeline in one step.
        </p>
      </div>

      {/* Main Drag-and-Drop Card */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={`group relative flex cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed px-6 py-12 text-center transition duration-200 ${
          isDragging
            ? "border-cyan-400 bg-cyan-500/10 shadow-[0_0_40px_rgba(34,211,238,0.18)]"
            : "border-slate-700/90 bg-[#121621]/90 hover:border-indigo-400/70 hover:bg-[#151A28] shadow-[0_24px_60px_rgba(0,0,0,0.45)]"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".gba,application/octet-stream"
          className="hidden"
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = "";
          }}
        />

        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-indigo-400/35 bg-gradient-to-br from-indigo-500/20 to-cyan-500/15 text-indigo-300 shadow-[0_0_28px_rgba(110,106,222,0.22)] transition group-hover:scale-105 group-hover:text-cyan-300">
          <Upload className="h-7 w-7" />
        </div>

        <p className="font-display text-lg font-semibold text-slate-100">
          {isParsing
            ? "Reading GBA cartridge header locally..."
            : "Drop your .gba ROM file here"}
        </p>
        <p className="mt-1 text-xs text-slate-400">
          or click to select from your computer — your ROM file is never uploaded
        </p>

        {/* Auto-cover toggle inside drop card */}
        <label
          onClick={(e) => e.stopPropagation()}
          className="mt-6 inline-flex cursor-pointer items-center gap-2 rounded-full border border-slate-700/90 bg-[#0C0F17] px-3.5 py-1.5 text-xs text-slate-300 transition hover:border-slate-600"
        >
          <input
            type="checkbox"
            checked={autoFetchCover}
            onChange={(e) => onToggleAutoFetchCover(e.target.checked)}
            className="h-3.5 w-3.5 accent-cyan-400"
          />
          <Globe className="h-3.5 w-3.5 text-cyan-400" />
          <span>Auto-fetch official cover art &amp; title (by 4-char Game Code only)</span>
        </label>
      </div>

      {parseError ? (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{parseError}</span>
        </div>
      ) : null}

      {/* Quick Synthetic Sample Pills */}
      <div className="mt-7 text-center">
        <p className="mb-2.5 flex items-center justify-center gap-1.5 text-xs text-slate-400">
          <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
          <span>No ROM handy? Test automatic cover fetch with a synthetic header:</span>
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {SAMPLE_HEADER_PRESETS.map((preset) => (
            <button
              key={preset.gameCode}
              type="button"
              disabled={isParsing}
              onClick={() => onSelectSample(preset)}
              className="rounded-xl border border-slate-800 bg-[#121621] px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-indigo-400/60 hover:bg-[#171C2B] hover:text-indigo-200 disabled:opacity-50"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
