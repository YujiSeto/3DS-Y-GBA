"use client";

import { useMemo, useState } from "react";
import { Binary } from "lucide-react";
import {
  formatHexDump,
  SMDH_APP_FLAGS,
  SMDH_LARGE_ICON_OFFSET,
  SMDH_REGION_FLAGS,
  SMDH_SETTINGS_OFFSET,
  SMDH_SMALL_ICON_OFFSET,
  SMDH_TITLES_OFFSET,
  SMDH_TOTAL_SIZE,
} from "@/lib/smdh/encoder";

interface SmdhMetadataPanelProps {
  shortTitle: string;
  longTitle: string;
  publisher: string;
  regionLockout: number;
  flags: number;
  iconBin: Uint8Array | null;
  onChangeShortTitle: (value: string) => void;
  onChangeLongTitle: (value: string) => void;
  onChangePublisher: (value: string) => void;
  onChangeRegionLockout: (value: number) => void;
  onChangeFlags: (value: number) => void;
}

const REGION_OPTIONS = [
  { label: "Region Free (0x7FFFFFFF)", value: SMDH_REGION_FLAGS.REGION_FREE },
  { label: "North America (0x00000002)", value: SMDH_REGION_FLAGS.NORTH_AMERICA },
  { label: "Europe (0x00000004)", value: SMDH_REGION_FLAGS.EUROPE },
  { label: "Japan (0x00000001)", value: SMDH_REGION_FLAGS.JAPAN },
  { label: "Australia (0x00000008)", value: SMDH_REGION_FLAGS.AUSTRALIA },
  { label: "Korea (0x00000020)", value: SMDH_REGION_FLAGS.KOREA },
];

const HEX_REGIONS = [
  { label: "Header (0x0000)", offset: 0x0000, len: 64 },
  { label: "UTF-16LE Title (0x0008)", offset: SMDH_TITLES_OFFSET, len: 128 },
  { label: "App Settings (0x2008)", offset: SMDH_SETTINGS_OFFSET, len: 64 },
  { label: "24×24 Small (0x2040)", offset: SMDH_SMALL_ICON_OFFSET, len: 128 },
  { label: "48×48 Large (0x24C0)", offset: SMDH_LARGE_ICON_OFFSET, len: 128 },
];

export function SmdhMetadataPanel({
  shortTitle,
  longTitle,
  publisher,
  regionLockout,
  flags,
  iconBin,
  onChangeShortTitle,
  onChangeLongTitle,
  onChangePublisher,
  onChangeRegionLockout,
  onChangeFlags,
}: SmdhMetadataPanelProps) {
  const [selectedHexRegion, setSelectedHexRegion] = useState(0);

  const toggleFlag = (bit: number) => {
    onChangeFlags((flags & bit) !== 0 ? flags & ~bit : flags | bit);
  };

  const hexDump = useMemo(() => {
    if (!iconBin) return "";
    const region = HEX_REGIONS[selectedHexRegion] ?? HEX_REGIONS[0]!;
    return formatHexDump(iconBin, region.offset, region.len);
  }, [iconBin, selectedHexRegion]);

  return (
    <div className="space-y-5">
      {/* UTF-16LE Localized Title Fields */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <label className="font-medium text-slate-200">
              Short Title (HOME Menu Label)
            </label>
            <span className="font-mono text-[10px] text-slate-400">
              {shortTitle.length}/63 UTF-16LE
            </span>
          </div>
          <input
            type="text"
            maxLength={63}
            value={shortTitle}
            onChange={(e) => onChangeShortTitle(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-[#0D1018] px-3 py-2 text-xs text-slate-100 outline-none focus:border-indigo-400"
          />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <label className="font-medium text-slate-200">Publisher</label>
            <span className="font-mono text-[10px] text-slate-400">
              {publisher.length}/63 UTF-16LE
            </span>
          </div>
          <input
            type="text"
            maxLength={63}
            value={publisher}
            onChange={(e) => onChangePublisher(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-[#0D1018] px-3 py-2 text-xs text-slate-100 outline-none focus:border-indigo-400"
          />
        </div>

        <div className="sm:col-span-2">
          <div className="mb-1 flex items-center justify-between text-xs">
            <label className="font-medium text-slate-200">
              Long Title / Description
            </label>
            <span className="font-mono text-[10px] text-slate-400">
              {longTitle.length}/127 UTF-16LE
            </span>
          </div>
          <input
            type="text"
            maxLength={127}
            value={longTitle}
            onChange={(e) => onChangeLongTitle(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-[#0D1018] px-3 py-2 text-xs text-slate-100 outline-none focus:border-indigo-400"
          />
        </div>
      </div>

      {/* Application Settings */}
      <div className="grid grid-cols-1 gap-3.5 rounded-xl border border-slate-800 bg-[#0D1018] p-4 sm:grid-cols-2">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-200">
            Region Lockout (`0x2018`)
          </label>
          <select
            value={regionLockout}
            onChange={(e) => onChangeRegionLockout(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-700 bg-[#141926] px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-indigo-400"
          >
            {REGION_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <span className="mb-1.5 block text-xs font-medium text-slate-200">
            SMDH Application Flags (`0x2028` = 0x{flags.toString(16).toUpperCase().padStart(4, "0")})
          </span>
          <div className="grid grid-cols-2 gap-2 text-xs text-slate-300">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={(flags & SMDH_APP_FLAGS.VISIBLE) !== 0}
                onChange={() => toggleFlag(SMDH_APP_FLAGS.VISIBLE)}
                className="accent-indigo-500"
              />
              <span>Visible</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={(flags & SMDH_APP_FLAGS.RECORD_USAGE) !== 0}
                onChange={() => toggleFlag(SMDH_APP_FLAGS.RECORD_USAGE)}
                className="accent-indigo-500"
              />
              <span>Activity Log</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={(flags & SMDH_APP_FLAGS.ALLOW_3D) !== 0}
                onChange={() => toggleFlag(SMDH_APP_FLAGS.ALLOW_3D)}
                className="accent-indigo-500"
              />
              <span>Allow 3D</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={(flags & SMDH_APP_FLAGS.NEW_3DS_EXCLUSIVE) !== 0}
                onChange={() => toggleFlag(SMDH_APP_FLAGS.NEW_3DS_EXCLUSIVE)}
                className="accent-cyan-400"
              />
              <span>New 3DS Only</span>
            </label>
          </div>
        </div>
      </div>

      {/* Live 0x36C0 Binary Memory Map & Hex Inspector */}
      <div className="rounded-xl border border-slate-800 bg-[#0A0D14] p-4">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Binary className="h-4 w-4 text-cyan-400" />
            <span className="text-xs font-semibold text-slate-200">
              Live SMDH (`icon.bin`) Binary Inspector
            </span>
          </div>
          <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
            Exact Size: 0x{SMDH_TOTAL_SIZE.toString(16).toUpperCase()} ({iconBin?.byteLength ?? SMDH_TOTAL_SIZE} B)
          </span>
        </div>

        <div className="mb-3 flex flex-wrap gap-1.5">
          {HEX_REGIONS.map((region, idx) => (
            <button
              key={region.label}
              type="button"
              onClick={() => setSelectedHexRegion(idx)}
              className={`rounded-md border px-2 py-1 font-mono text-[10px] transition ${
                selectedHexRegion === idx
                  ? "border-indigo-400 bg-indigo-500/20 text-indigo-200"
                  : "border-slate-800 bg-[#121622] text-slate-400 hover:text-slate-200"
              }`}
            >
              {region.label}
            </button>
          ))}
        </div>

        <pre className="overflow-x-auto rounded-lg border border-slate-800/80 bg-[#06080D] p-3 font-mono text-[11px] leading-relaxed text-slate-300">
          {hexDump || "Load a ROM or Demo to inspect the live 0x36C0 SMDH binary."}
        </pre>
      </div>
    </div>
  );
}
