"use client";

import { useRef, useState } from "react";
import { AlertTriangle, Upload } from "lucide-react";

export interface SampleHeaderPreset {
  label: string;
  title: string;
  gameCode: string;
  makerCode: string;
  fileName: string;
}

export const SAMPLE_HEADER_PRESETS: readonly SampleHeaderPreset[] = [
  {
    label: "Pokémon Emerald",
    title: "POKEMON EMER",
    gameCode: "BPEE",
    makerCode: "01",
    fileName: "Pokemon - Emerald Version (USA, Europe).gba",
  },
  {
    label: "Metroid: Zero Mission",
    title: "METROID ZERO",
    gameCode: "BMXE",
    makerCode: "01",
    fileName: "Metroid - Zero Mission (USA).gba",
  },
  {
    label: "Zelda: The Minish Cap",
    title: "ZELDA MINISH",
    gameCode: "BZME",
    makerCode: "01",
    fileName: "Legend of Zelda, The - The Minish Cap (USA).gba",
  },
];

interface QuickRomHeroProps {
  isParsing: boolean;
  parseError: string | null;
  onSelectRomFile: (file: File) => void;
  onSelectSample: (preset: SampleHeaderPreset) => void;
}

export function QuickRomHero({
  isParsing,
  parseError,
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
    <section className="mx-auto max-w-xl py-12 sm:py-20">
      <div className="mb-8 text-center">
        <h2 className="font-display text-3xl font-bold tracking-tight text-slate-50 sm:text-4xl">
          GBA games on your 3DS.
        </h2>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-slate-400">
          Drop a <span className="font-mono text-slate-300">.gba</span> ROM to generate an installable{" "}
          <span className="font-mono text-slate-300">.cia</span> with a 3D GBA cartridge banner and official box art icon.
        </p>
      </div>

      {/* Clean Minimal Drag-and-Drop Surface */}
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
        className={`group flex cursor-pointer flex-col items-center justify-center rounded-3xl border border-dashed px-6 py-16 text-center transition duration-200 ${
          isDragging
            ? "border-cyan-400 bg-cyan-500/10"
            : "border-slate-700/80 bg-[#121621]/85 hover:border-indigo-400/70 hover:bg-[#151A28] shadow-[0_24px_60px_rgba(0,0,0,0.45)]"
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

        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-700/80 bg-slate-800/70 text-indigo-300 transition group-hover:scale-105 group-hover:border-indigo-400/50 group-hover:text-cyan-300">
          <Upload className="h-6 w-6" />
        </div>

        <p className="font-display text-base font-semibold text-slate-100">
          {isParsing ? "Reading ROM..." : "Drop your .gba ROM here"}
        </p>
        <p className="mt-1 text-xs text-slate-500">
          or click to browse — processed 100% locally
        </p>
      </div>

      {parseError ? (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{parseError}</span>
        </div>
      ) : null}

      <div className="mt-7 flex flex-wrap items-center justify-center gap-2 text-xs text-slate-500">
        <span>Try a sample:</span>
        {SAMPLE_HEADER_PRESETS.map((preset) => (
          <button
            key={preset.gameCode}
            type="button"
            disabled={isParsing}
            onClick={() => onSelectSample(preset)}
            className="rounded-full border border-slate-800 bg-[#121621] px-3 py-1 text-xs text-slate-300 transition hover:border-indigo-400/50 hover:text-indigo-200 disabled:opacity-50"
          >
            {preset.label}
          </button>
        ))}
      </div>
    </section>
  );
}
