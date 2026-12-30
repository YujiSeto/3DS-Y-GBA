"use client";

import { useRef } from "react";
import { AlertTriangle, Dices, Music2, Upload } from "lucide-react";
import type { BannerJinglePreset, WavMetadata } from "@/lib/audio/wav";
import type { RsfConfig, RsfValidationResult } from "@/lib/rsf/generator";

interface AdvancedOptionsPanelProps {
  rsf: RsfConfig;
  titleId: string;
  rsfValidation: RsfValidationResult | null;
  jinglePreset: BannerJinglePreset;
  customWavName: string | null;
  audioMeta: WavMetadata | null;
  onChangeRsf: (patch: Partial<RsfConfig>) => void;
  onRandomizeUniqueId: () => void;
  onChangeJinglePreset: (preset: BannerJinglePreset) => void;
  onUploadWav: (file: File) => void;
  onClearWav: () => void;
}

const JINGLE_PRESETS: ReadonlyArray<{ id: BannerJinglePreset; label: string }> = [
  { id: "gba-chime", label: "GBA Chime" },
  { id: "3ds-sparkle", label: "3DS Sparkle" },
  { id: "retro-arpeggio", label: "Retro Arpeggio" },
  { id: "silent", label: "Silent" },
];

export function AdvancedOptionsPanel({
  rsf,
  titleId,
  rsfValidation,
  jinglePreset,
  customWavName,
  audioMeta,
  onChangeRsf,
  onRandomizeUniqueId,
  onChangeJinglePreset,
  onUploadWav,
  onClearWav,
}: AdvancedOptionsPanelProps) {
  const wavInputRef = useRef<HTMLInputElement | null>(null);
  const uniqueIdInput = rsf.uniqueId.toString(16).toUpperCase().padStart(5, "0");

  return (
    <section className="grid grid-cols-1 gap-5 rounded-3xl border border-slate-800/80 bg-[#121621]/90 p-5 shadow-lg lg:grid-cols-12">
      {/* 1. HOME Menu Banner Jingle */}
      <div className="space-y-2.5 lg:col-span-7">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200">
            <Music2 className="h-3.5 w-3.5 text-cyan-300" />
            <span>HOME Menu Audio Jingle</span>
          </span>
          <div className="flex items-center gap-1.5">
            <input
              ref={wavInputRef}
              type="file"
              accept=".wav,audio/wav"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUploadWav(f);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => wavInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-800/70 px-2 py-1 text-[11px] text-slate-300 transition hover:border-cyan-400/50 hover:text-white"
            >
              <Upload className="h-3 w-3" />
              <span>{customWavName ? "Swap .wav" : "Custom .wav"}</span>
            </button>
            {customWavName ? (
              <button
                type="button"
                onClick={onClearWav}
                className="rounded-lg border border-slate-700/80 px-2 py-1 text-[11px] text-slate-400 hover:text-rose-300"
              >
                Reset
              </button>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {JINGLE_PRESETS.map((jingle) => {
            const active = !customWavName && jinglePreset === jingle.id;
            return (
              <button
                key={jingle.id}
                type="button"
                onClick={() => {
                  if (customWavName) onClearWav();
                  onChangeJinglePreset(jingle.id);
                }}
                className={`rounded-xl border px-2.5 py-2 text-xs font-medium transition ${
                  active
                    ? "border-cyan-400 bg-cyan-500/15 text-cyan-100"
                    : "border-slate-800 bg-[#0C0F17] text-slate-400 hover:border-slate-700 hover:text-slate-200"
                }`}
              >
                {jingle.label}
              </button>
            );
          })}
        </div>

        {customWavName ? (
          <p className="font-mono text-[11px] text-cyan-300">
            Active WAV: {customWavName}
          </p>
        ) : null}
        {audioMeta && !audioMeta.valid ? (
          <p className="text-xs text-rose-300">{audioMeta.error}</p>
        ) : audioMeta?.warning ? (
          <p className="text-xs text-amber-300">{audioMeta.warning}</p>
        ) : null}
      </div>

      {/* 2. Unique ID (avoids overwriting another installed version on 3DS HOME Menu) */}
      <div className="space-y-2.5 lg:col-span-5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-200">
            3DS Unique ID
          </span>
          <span className="rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 font-mono text-[10px] text-indigo-200">
            {titleId}
          </span>
        </div>

        <div className="flex gap-2">
          <div className="relative flex-1">
            <span className="pointer-events-none absolute left-3 top-2 font-mono text-xs text-slate-500">
              0x
            </span>
            <input
              type="text"
              maxLength={5}
              value={uniqueIdInput}
              onChange={(e) => {
                const hex = e.target.value.replace(/[^0-9a-fA-F]/g, "");
                const parsed = parseInt(hex || "0", 16);
                if (!Number.isNaN(parsed)) {
                  onChangeRsf({ uniqueId: parsed & 0xfffff });
                }
              }}
              className="w-full rounded-xl border border-slate-700/80 bg-[#0C0F17] py-2 pl-8 pr-3 font-mono text-xs text-cyan-200 outline-none focus:border-cyan-400"
            />
          </div>
          <button
            type="button"
            onClick={onRandomizeUniqueId}
            title="Randomize Unique ID to avoid overwriting an existing title"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-800/80 px-3 text-xs font-medium text-slate-200 transition hover:border-cyan-400/50 hover:text-cyan-200"
          >
            <Dices className="h-3.5 w-3.5" />
            <span>Random</span>
          </button>
        </div>

        <p className="text-[11px] text-slate-500">
          Randomize if installing two versions or ROM hacks of the same game.
        </p>

        {rsfValidation && rsfValidation.errors.length > 0 ? (
          <div className="space-y-1 rounded-xl border border-rose-500/40 bg-rose-500/10 p-2 text-xs text-rose-200">
            {rsfValidation.errors.map((err) => (
              <p key={err} className="flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                <span>{err}</span>
              </p>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}
