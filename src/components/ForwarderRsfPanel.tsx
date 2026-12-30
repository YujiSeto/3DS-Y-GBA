"use client";

import { useState } from "react";
import { AlertTriangle, Check, Copy, Cpu, Dices, FileCode } from "lucide-react";
import type {
  DisplayScalingMode,
  ForwarderCore,
  ForwarderOptions,
  ForwarderRomFsFiles,
} from "@/lib/forwarder/config";
import type {
  RsfConfig,
  RsfValidationResult,
  SaveDataSizeOption,
  SystemModeExtOption,
  SystemModeOption,
} from "@/lib/rsf/generator";

interface ForwarderRsfPanelProps {
  forwarder: ForwarderOptions;
  rsf: RsfConfig;
  titleId: string;
  rsfText: string;
  rsfValidation: RsfValidationResult | null;
  romFsFiles: ForwarderRomFsFiles | null;
  onChangeForwarder: (patch: Partial<ForwarderOptions>) => void;
  onChangeRsf: (patch: Partial<RsfConfig>) => void;
  onRandomizeUniqueId: () => void;
}

type CodePreviewTab = "rsf" | "forwarder" | "retroarch";

export function ForwarderRsfPanel({
  forwarder,
  rsf,
  titleId,
  rsfText,
  rsfValidation,
  romFsFiles,
  onChangeForwarder,
  onChangeRsf,
  onRandomizeUniqueId,
}: ForwarderRsfPanelProps) {
  const [previewTab, setPreviewTab] = useState<CodePreviewTab>("rsf");
  const [copied, setCopied] = useState(false);

  const uniqueIdInput = rsf.uniqueId.toString(16).toUpperCase().padStart(5, "0");

  const activeCodeText =
    previewTab === "rsf"
      ? rsfText
      : previewTab === "forwarder"
        ? romFsFiles?.["romfs/forwarder.cfg"] ?? ""
        : romFsFiles?.["romfs/retroarch.cfg"] ?? "";

  const handleCopy = async () => {
    if (!activeCodeText) return;
    await navigator.clipboard.writeText(activeCodeText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="space-y-5">
      {/* NATIVE_FIRM Emulator Engine Selection */}
      <div>
        <label className="mb-2 block text-xs font-semibold text-slate-200">
          NATIVE_FIRM Emulator Engine (No AGB_FIRM Console Reboot)
        </label>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {(
            [
              {
                id: "gpsp" as ForwarderCore,
                title: "gpSP 3D (Standalone)",
                badge: "Old 3DS + New 3DS",
                desc: "ARM JIT recompiler for locked 60fps, instant Fast Forward, and minimalist touch save-state controls.",
              },
              {
                id: "mgba" as ForwarderCore,
                title: "mGBA 0.11 (Standalone)",
                badge: "New 3DS Recommended",
                desc: "High-accuracy audio and hardware timing for demanding titles (GAX audio, RTC, ROM hacks) with built-in save states.",
              },
            ] as const
          ).map((engine) => {
            const active = forwarder.core === engine.id;
            return (
              <button
                key={engine.id}
                type="button"
                onClick={() => onChangeForwarder({ core: engine.id })}
                className={`rounded-xl border p-3.5 text-left transition ${
                  active
                    ? "border-cyan-400 bg-cyan-500/10 shadow-[0_0_20px_rgba(34,211,238,0.12)]"
                    : "border-slate-800 bg-[#0D1018] hover:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                    <Cpu className="h-3.5 w-3.5 text-cyan-300" />
                    {engine.title}
                  </span>
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                    {engine.badge}
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
                  {engine.desc}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* SDMC Forwarder Paths & Runtime Settings */}
      <div className="grid grid-cols-1 gap-3.5 rounded-xl border border-slate-800 bg-[#0D1018] p-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-slate-200">
            3DS SD Card ROM Path (`romfs/rom_path.txt`)
          </label>
          <input
            type="text"
            value={forwarder.sdRomPath}
            onChange={(e) => onChangeForwarder({ sdRomPath: e.target.value })}
            className="w-full rounded-lg border border-slate-700 bg-[#141926] px-3 py-2 font-mono text-xs text-cyan-200 outline-none focus:border-cyan-400"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-200">
            GBA BIOS Path on SD Card
          </label>
          <input
            type="text"
            value={forwarder.biosPath}
            onChange={(e) => onChangeForwarder({ biosPath: e.target.value })}
            className="w-full rounded-lg border border-slate-700 bg-[#141926] px-3 py-2 font-mono text-xs text-slate-200 outline-none focus:border-indigo-400"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-200">
            Save Directory on SD Card
          </label>
          <input
            type="text"
            value={forwarder.saveDirectory}
            onChange={(e) => onChangeForwarder({ saveDirectory: e.target.value })}
            className="w-full rounded-lg border border-slate-700 bg-[#141926] px-3 py-2 font-mono text-xs text-slate-200 outline-none focus:border-indigo-400"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-200">
            Display Scaling Mode
          </label>
          <select
            value={forwarder.scalingMode}
            onChange={(e) =>
              onChangeForwarder({ scalingMode: e.target.value as DisplayScalingMode })
            }
            className="w-full rounded-lg border border-slate-700 bg-[#141926] px-3 py-2 text-xs text-slate-100 outline-none focus:border-indigo-400"
          >
            <option value="pixel-perfect">Pixel-Perfect Integer (240×160)</option>
            <option value="fit-3-2">3DS Full Height (3:2 Aspect Fit)</option>
            <option value="stretch">Full Screen Stretch (400×240)</option>
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1 text-xs text-slate-300">
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={forwarder.enableDynarec}
              onChange={(e) => onChangeForwarder({ enableDynarec: e.target.checked })}
              className="accent-indigo-500"
            />
            <span>Dynarec JIT</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={forwarder.enableRtc}
              onChange={(e) => onChangeForwarder({ enableRtc: e.target.checked })}
              className="accent-indigo-500"
            />
            <span>RTC Clock</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={forwarder.audioSync}
              onChange={(e) => onChangeForwarder({ audioSync: e.target.checked })}
              className="accent-indigo-500"
            />
            <span>Audio Sync</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={forwarder.enableRewind}
              onChange={(e) => onChangeForwarder({ enableRewind: e.target.checked })}
              className="accent-cyan-400"
            />
            <span>Rewind Buffer</span>
          </label>
        </div>
      </div>

      {/* 3DS CIA Identity & RSF Parameters */}
      <div className="space-y-3.5 rounded-xl border border-slate-800 bg-[#0D1018] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-slate-200">
            3DS Title Identity &amp; `makerom` RSF Parameters
          </h3>
          <span className="rounded-md border border-indigo-500/35 bg-indigo-500/15 px-2 py-0.5 font-mono text-[11px] text-indigo-200">
            Title ID: {titleId}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Unique ID (Hex 0x00000–0xFFFFF)
            </label>
            <div className="flex gap-1.5">
              <div className="relative flex-1">
                <span className="pointer-events-none absolute left-2.5 top-2 font-mono text-xs text-slate-500">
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
                  className="w-full rounded-lg border border-slate-700 bg-[#141926] py-2 pl-7 pr-2 font-mono text-xs text-cyan-200 outline-none focus:border-cyan-400"
                />
              </div>
              <button
                type="button"
                onClick={onRandomizeUniqueId}
                title="Generate random homebrew Unique ID (0xF0000–0xF7FFF)"
                className="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 text-slate-300 transition hover:border-cyan-400/50 hover:text-cyan-200"
              >
                <Dices className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Product Code
            </label>
            <input
              type="text"
              maxLength={10}
              value={rsf.productCode}
              onChange={(e) =>
                onChangeRsf({ productCode: e.target.value.toUpperCase() })
              }
              className="w-full rounded-lg border border-slate-700 bg-[#141926] px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-indigo-400"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Company Code (2 chars)
            </label>
            <input
              type="text"
              maxLength={2}
              value={rsf.companyCode}
              onChange={(e) =>
                onChangeRsf({ companyCode: e.target.value.toUpperCase() })
              }
              className="w-full rounded-lg border border-slate-700 bg-[#141926] px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-indigo-400"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Old 3DS System Mode
            </label>
            <select
              value={rsf.systemMode}
              onChange={(e) =>
                onChangeRsf({ systemMode: e.target.value as SystemModeOption })
              }
              className="w-full rounded-lg border border-slate-700 bg-[#141926] px-3 py-2 font-mono text-xs text-slate-100"
            >
              <option value="64MB">64MB (Universal Standard)</option>
              <option value="80MB">80MB (Extended)</option>
              <option value="96MB">96MB (Max Old 3DS)</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              New 3DS Extended Mode
            </label>
            <select
              value={rsf.systemModeExt}
              onChange={(e) =>
                onChangeRsf({
                  systemModeExt: e.target.value as SystemModeExtOption,
                })
              }
              className="w-full rounded-lg border border-slate-700 bg-[#141926] px-3 py-2 font-mono text-xs text-slate-100"
            >
              <option value="124MB">124MB (Recommended)</option>
              <option value="178MB">178MB (Max New 3DS)</option>
              <option value="Legacy">Legacy</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              CTR SaveDataSize
            </label>
            <select
              value={rsf.saveDataSize}
              onChange={(e) =>
                onChangeRsf({ saveDataSize: e.target.value as SaveDataSizeOption })
              }
              className="w-full rounded-lg border border-slate-700 bg-[#141926] px-3 py-2 font-mono text-xs text-slate-100"
            >
              <option value="0K">0K (Saves on SD Card)</option>
              <option value="128K">128K</option>
              <option value="512K">512K</option>
              <option value="1M">1M</option>
            </select>
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={Boolean(rsf.enableNew3dsSpeedup)}
            onChange={(e) =>
              onChangeRsf({ enableNew3dsSpeedup: e.target.checked })
            }
            className="accent-cyan-400"
          />
          <span>Enable New 3DS 804MHz CPU &amp; L2 Cache in RSF AccessControlInfo</span>
        </label>

        {rsfValidation && rsfValidation.errors.length > 0 ? (
          <div className="space-y-1 rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-200">
            {rsfValidation.errors.map((err) => (
              <p key={err} className="flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                <span>{err}</span>
              </p>
            ))}
          </div>
        ) : null}

        {rsfValidation && rsfValidation.warnings.length > 0 ? (
          <div className="space-y-1 rounded-lg border border-amber-500/35 bg-amber-500/10 p-2.5 text-xs text-amber-200">
            {rsfValidation.warnings.map((warn) => (
              <p key={warn} className="flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span>{warn}</span>
              </p>
            ))}
          </div>
        ) : null}
      </div>

      {/* Live RSF & RomFS Code Preview */}
      <div className="rounded-xl border border-slate-800 bg-[#0A0D14] p-4">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <FileCode className="h-4 w-4 text-indigo-300" />
            <div className="flex gap-1">
              {(
                [
                  { id: "rsf", label: "template.rsf" },
                  { id: "forwarder", label: "romfs/forwarder.cfg" },
                  { id: "retroarch", label: "romfs/retroarch.cfg" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPreviewTab(tab.id)}
                  className={`rounded-md border px-2.5 py-1 font-mono text-[11px] transition ${
                    previewTab === tab.id
                      ? "border-indigo-400 bg-indigo-500/20 text-indigo-200"
                      : "border-slate-800 bg-[#121622] text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            disabled={!activeCodeText}
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] text-slate-200 transition hover:border-indigo-400/50 disabled:opacity-40"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-emerald-400" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>

        <pre className="max-h-60 overflow-auto rounded-lg border border-slate-800/80 bg-[#06080D] p-3 font-mono text-[11px] leading-relaxed text-slate-300">
          {activeCodeText || "Fix RSF validation errors above to preview generated output."}
        </pre>
      </div>
    </div>
  );
}
