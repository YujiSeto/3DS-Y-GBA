"use client";

import { Lock, RotateCcw } from "lucide-react";

interface StudioHeaderProps {
  hasLoadedRom: boolean;
  onResetRom: () => void;
  onOpenPrivacyAudit: () => void;
  isBusy: boolean;
}

export function StudioHeader({
  hasLoadedRom,
  onResetRom,
  onOpenPrivacyAudit,
  isBusy,
}: StudioHeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/60 bg-[#0B0D13]/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
        <div className="flex items-center gap-2.5">
          <div className="h-2.5 w-2.5 rounded-full bg-indigo-400 shadow-[0_0_12px_rgba(129,140,248,0.85)]" />
          <h1 className="font-display text-base font-bold tracking-tight text-slate-100">
            3DS Y GBA
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenPrivacyAudit}
            title="100% private client-side processing"
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900/70 px-2.5 py-1 text-[11px] font-medium text-slate-400 transition hover:border-slate-700 hover:text-slate-200"
          >
            <Lock className="h-3 w-3 text-emerald-400" />
            <span>Private</span>
          </button>

          {hasLoadedRom ? (
            <button
              type="button"
              onClick={onResetRom}
              disabled={isBusy}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-800/70 px-3 py-1 text-xs font-medium text-slate-200 transition hover:border-slate-500 disabled:opacity-50"
            >
              <RotateCcw className="h-3 w-3 text-slate-400" />
              <span>New ROM</span>
            </button>
          ) : null}
        </div>
      </div>
    </header>
  );
}
