"use client";

import { Cpu, RotateCcw, ShieldCheck, Sparkles } from "lucide-react";

interface StudioHeaderProps {
  hasLoadedRom: boolean;
  onLoadDemo: () => void;
  onResetRom: () => void;
  onOpenPrivacyAudit: () => void;
  isBusy: boolean;
}

export function StudioHeader({
  hasLoadedRom,
  onLoadDemo,
  onResetRom,
  onOpenPrivacyAudit,
  isBusy,
}: StudioHeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#0B0D13]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-indigo-400/35 bg-gradient-to-br from-indigo-500/25 via-indigo-600/20 to-cyan-500/20 shadow-[0_0_24px_rgba(110,106,222,0.22)]">
            <Cpu className="h-4.5 w-4.5 text-indigo-300" />
            <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#0B0D13] bg-cyan-400 shadow-[0_0_8px_#22d3ee]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display text-base font-bold tracking-tight text-slate-50">
                3DS Y GBA
              </h1>
              <span className="rounded-md border border-indigo-500/30 bg-indigo-500/10 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-indigo-300">
                NATIVE_FIRM
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              GBA Forwarder Studio for Nintendo 3DS
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenPrivacyAudit}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-300 transition hover:border-emerald-400/50 hover:bg-emerald-500/15"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            <span className="hidden sm:inline">100% Local Worker</span>
            <span className="sm:hidden">Local</span>
          </button>

          {hasLoadedRom ? (
            <button
              type="button"
              onClick={onResetRom}
              disabled={isBusy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-500 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5 text-slate-400" />
              <span>New ROM</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onLoadDemo}
              disabled={isBusy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-indigo-400/50 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
              <span>Try Demo</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
