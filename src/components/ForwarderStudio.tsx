"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Binary,
  ChevronDown,
  ChevronUp,
  Cpu,
  HardDrive,
  Palette,
  SlidersHorizontal,
  Wrench,
} from "lucide-react";
import { ArtworkAudioStudio } from "@/components/ArtworkAudioStudio";
import { BuildPipelinePanel } from "@/components/BuildPipelinePanel";
import { DualScreenPreview } from "@/components/DualScreenPreview";
import { ForwarderRsfPanel } from "@/components/ForwarderRsfPanel";
import { InstallGuideModal } from "@/components/InstallGuideModal";
import { PrivacyAuditModal } from "@/components/PrivacyAuditModal";
import {
  QuickBuildCard,
  type CoverFetchState,
} from "@/components/QuickBuildCard";
import {
  QuickRomHero,
  SAMPLE_HEADER_PRESETS,
  type SampleHeaderPreset,
} from "@/components/QuickRomHero";
import { RomDropzonePanel } from "@/components/RomDropzonePanel";
import { SmdhMetadataPanel } from "@/components/SmdhMetadataPanel";
import { StudioHeader } from "@/components/StudioHeader";
import { inspectWavBuffer, type BannerJinglePreset } from "@/lib/audio/wav";
import { lookupGbaMetadataAndBoxart } from "@/lib/boxart/lookup";
import { decodeLocalImageFile, downloadLocalBlob } from "@/lib/browser/files";
import {
  buildDefaultSdRomPath,
  type ForwarderOptions,
} from "@/lib/forwarder/config";
import { formatTitleId, type GbaRomInfo } from "@/lib/gba/parser";
import type {
  BannerThemeId,
  IconFramePreset,
  RgbaImage,
  ScalingFilter,
} from "@/lib/imaging/composer";
import { buildCiaFileName } from "@/lib/qr/fbi";
import type { RsfConfig } from "@/lib/rsf/generator";
import { SMDH_APP_FLAGS, SMDH_REGION_FLAGS } from "@/lib/smdh/encoder";
import type { WasmToolchainStatus } from "@/lib/wasm/pipeline";
import { StudioWorkerClient } from "@/lib/worker/client";
import type {
  CompiledStudioArtifacts,
  StudioBuildParams,
} from "@/lib/worker/protocol";

type AdvancedTab = "visuals" | "smdh" | "forwarder" | "pipeline" | "header";

const DEFAULT_FORWARDER_OPTIONS: ForwarderOptions = {
  packagingMode: "standalone",
  core: "gpsp",
  sdRomPath: "sdmc:/roms/gba/game.gba",
  biosPath: "sdmc:/retroarch/cores/system/gba_bios.bin",
  saveDirectory: "sdmc:/roms/gba/saves",
  scalingMode: "fit-3-2",
  enableDynarec: true,
  audioSync: true,
  enableRewind: false,
  fastForwardRatio: 0,
  enableRtc: true,
  showFps: false,
};

const DEFAULT_RSF_CONFIG: RsfConfig = {
  title: "GBA Forwarder",
  companyCode: "00",
  productCode: "CTR-P-YGBA",
  uniqueId: 0xf4210,
  romFsRootPath: "romfs",
  systemMode: "64MB",
  systemModeExt: "124MB",
  saveDataSize: "0K",
  stackSizeHex: "0x40000",
  remasterVersion: 0,
  enableNew3dsSpeedup: true,
};

export function ForwarderStudio() {
  const workerRef = useRef<StudioWorkerClient | null>(null);
  const buildSequenceRef = useRef(0);
  const coverAbortRef = useRef<AbortController | null>(null);

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [activeTab, setActiveTab] = useState<AdvancedTab>("visuals");
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);

  // Automatic client-side box art lookup toggle (enabled by default for 1-step UX)
  const [autoFetchCover, setAutoFetchCover] = useState(true);
  const [coverState, setCoverState] = useState<CoverFetchState>({ status: "idle" });

  // ROM state
  const [romInfo, setRomInfo] = useState<GbaRomInfo | null>(null);
  const [isParsingRom, setIsParsingRom] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);

  // SMDH metadata state
  const [shortTitle, setShortTitle] = useState("");
  const [longTitle, setLongTitle] = useState("");
  const [publisher, setPublisher] = useState("");
  const [regionLockout, setRegionLockout] = useState<number>(
    SMDH_REGION_FLAGS.REGION_FREE
  );
  const [smdhFlags, setSmdhFlags] = useState<number>(
    SMDH_APP_FLAGS.VISIBLE | SMDH_APP_FLAGS.RECORD_USAGE
  );
  const [dither, setDither] = useState(true);
  const [backgroundHex, setBackgroundHex] = useState("#10131C");

  // Icon, Banner & Audio state
  const [iconPreset, setIconPreset] = useState<IconFramePreset>("box-art");
  const [bannerTheme, setBannerTheme] = useState<BannerThemeId>("auto-cover");
  const [scaling, setScaling] = useState<ScalingFilter>("smooth");
  const [bannerSubtitle, setBannerSubtitle] = useState("");
  const [showEngineBadge, setShowEngineBadge] = useState(true);
  const [customArtwork, setCustomArtwork] = useState<RgbaImage | null>(null);
  const [cartridgeArtwork, setCartridgeArtwork] = useState<RgbaImage | null>(null);
  const [customArtworkName, setCustomArtworkName] = useState<string | null>(null);
  const [jinglePreset, setJinglePreset] = useState<BannerJinglePreset>("gba-chime");
  const [customWavBytes, setCustomWavBytes] = useState<Uint8Array | null>(null);
  const [customWavName, setCustomWavName] = useState<string | null>(null);

  // Forwarder & RSF state
  const [forwarder, setForwarder] = useState<ForwarderOptions>(
    DEFAULT_FORWARDER_OPTIONS
  );
  const [rsf, setRsf] = useState<RsfConfig>(DEFAULT_RSF_CONFIG);

  // Local optional ELF stub & WASM status
  const [wasmStatus, setWasmStatus] = useState<WasmToolchainStatus | null>(null);
  const [customElfBytes, setCustomElfBytes] = useState<Uint8Array | null>(null);
  const [customElfName, setCustomElfName] = useState<string | null>(null);

  // Compiled live worker artifacts
  const [artifacts, setArtifacts] = useState<CompiledStudioArtifacts | null>(null);

  // Build / Export progress state
  const [isBuilding, setIsBuilding] = useState(false);
  const [progressPercent, setProgressPercent] = useState(0);
  const [progressMessage, setProgressMessage] = useState("");
  const [logs, setLogs] = useState<string[]>([]);
  const [buildError, setBuildError] = useState<string | null>(null);

  const appendLog = useCallback((line: string) => {
    const stamp = new Date().toLocaleTimeString("en-US", { hour12: false });
    setLogs((prev) => [...prev.slice(-30), `[${stamp}] ${line}`]);
  }, []);

  const triggerCoverLookup = useCallback(
    async (info: GbaRomInfo) => {
      coverAbortRef.current?.abort();
      const controller = new AbortController();
      coverAbortRef.current = controller;

      setCoverState({ status: "loading" });
      appendLog(
        `Looking up official title & box art for Game Code "${info.gameCode}"...`
      );

      try {
        const result = await lookupGbaMetadataAndBoxart({
          gameCode: info.gameCode,
          fileName: info.fileName,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        if (result.officialTitle) {
          const cleanTitle = result.officialTitle.slice(0, 63);
          setShortTitle(cleanTitle);
          setLongTitle(`${cleanTitle} — NATIVE_FIRM GBA`.slice(0, 127));
          setRsf((prev) => ({ ...prev, title: cleanTitle.slice(0, 64) }));
          appendLog(`Resolved official title: "${result.officialTitle}".`);
        }

        if (result.boxartBlob) {
          const [decodedBox, decodedTitle] = await Promise.all([
            decodeLocalImageFile(result.boxartBlob, 512),
            result.titleArtBlob
              ? decodeLocalImageFile(result.titleArtBlob, 512)
              : Promise.resolve(null),
          ]);
          if (controller.signal.aborted) return;
          setCustomArtwork(decodedBox);
          setCartridgeArtwork(decodedTitle);
          setCustomArtworkName(result.matchedCandidate ?? `${info.gameCode}.png`);
          setIconPreset("box-art");
          setBannerTheme("auto-cover");
          setCoverState({
            status: "found",
            label: decodedTitle
              ? `${result.matchedCandidate ?? info.gameCode} (Box + Cartridge Art)`
              : result.matchedCandidate ?? info.gameCode,
          });
          appendLog(
            `Fetched official box art (${decodedBox.width}×${decodedBox.height})${decodedTitle ? " + 3:2 cartridge label art" : ""} via Libretro.`
          );
        } else {
          setCustomArtwork(null);
          setCartridgeArtwork(null);
          setCustomArtworkName(null);
          setIconPreset("cartridge");
          setCoverState({
            status: "fallback",
            reason: "No retail cover found — using GBA cartridge art",
          });
          appendLog(
            `No retail cover found for "${info.gameCode}". Using procedural GBA artwork.`
          );
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setCoverState({
          status: "fallback",
          reason: "Offline or lookup unavailable — using local art",
        });
        appendLog(
          `Cover lookup skipped: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    },
    [appendLog]
  );

  const applyParsedRom = useCallback(
    (info: GbaRomInfo, elapsedMs: number, shouldFetchCover: boolean) => {
      setRomInfo(info);
      setCustomArtwork(null);
      setCartridgeArtwork(null);
      setCustomArtworkName(null);
      setShortTitle(info.suggestedDisplayTitle.slice(0, 63));
      setLongTitle(
        `${info.suggestedDisplayTitle} (${info.gameCode}) — NATIVE_FIRM GBA`.slice(
          0,
          127
        )
      );
      setPublisher(info.publisherName.slice(0, 63));
      setBannerSubtitle(info.publisherName.slice(0, 32));
      setForwarder((prev) => ({
        ...prev,
        sdRomPath: buildDefaultSdRomPath(info.fileName),
        enableRtc: info.hasRtc,
      }));
      setRsf((prev) => ({
        ...prev,
        title: info.suggestedDisplayTitle.slice(0, 64),
        companyCode: /^[A-Z0-9]{2}$/.test(info.makerCode.toUpperCase())
          ? info.makerCode.toUpperCase()
          : "00",
        productCode: info.suggestedProductCode,
        uniqueId: info.suggestedUniqueId,
      }));
      appendLog(
        `Parsed "${info.fileName}" [${info.gameCode}] (${info.saveType}) in ${elapsedMs}ms.`
      );

      if (shouldFetchCover) {
        void triggerCoverLookup(info);
      } else {
        setIconPreset("cartridge");
        setCoverState({
          status: "fallback",
          reason: "Auto-cover disabled (air-gapped offline mode)",
        });
      }
    },
    [appendLog, triggerCoverLookup]
  );

  const getWasmBaseUrl = useCallback(() => {
    const basePath = (process.env.NEXT_PUBLIC_BASE_PATH ?? "").replace(/\/$/, "");
    return `${window.location.origin}${basePath}`;
  }, []);

  const refreshWasmStatus = useCallback(async () => {
    const client = workerRef.current;
    if (!client || typeof window === "undefined") return;
    try {
      const status = await client.probeWasm(getWasmBaseUrl());
      setWasmStatus(status);
    } catch (err) {
      appendLog(
        `WASM probe skipped: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }, [appendLog, getWasmBaseUrl]);

  // Initialize dedicated Web Worker & probe /public/wasm/ once on mount
  useEffect(() => {
    const client = new StudioWorkerClient();
    workerRef.current = client;

    void client
      .probeWasm(getWasmBaseUrl())
      .then((status) => setWasmStatus(status))
      .catch(() => {
        // Ignore probe errors if offline
      });

    return () => {
      coverAbortRef.current?.abort();
      client.terminate();
      workerRef.current = null;
    };
  }, [getWasmBaseUrl]);

  const handleLoadSample = useCallback(
    async (preset: SampleHeaderPreset) => {
      const client = workerRef.current;
      if (!client) return;
      setIsParsingRom(true);
      setParseError(null);
      setBuildError(null);
      try {
        const { romInfo: info, elapsedMs } = await client.loadSyntheticDemoRom({
          title: preset.title,
          gameCode: preset.gameCode,
          makerCode: preset.makerCode,
          fileName: preset.fileName,
        });
        applyParsedRom(info, elapsedMs, autoFetchCover);
      } catch (err) {
        setParseError(err instanceof Error ? err.message : String(err));
      } finally {
        setIsParsingRom(false);
      }
    },
    [applyParsedRom, autoFetchCover]
  );

  const handleSelectRomFile = useCallback(
    async (file: File) => {
      const client = workerRef.current;
      if (!client) return;
      setIsParsingRom(true);
      setParseError(null);
      setBuildError(null);
      try {
        const { romInfo: info, elapsedMs } = await client.parseRomFile(file);
        applyParsedRom(info, elapsedMs, autoFetchCover);
      } catch (err) {
        setParseError(err instanceof Error ? err.message : String(err));
      } finally {
        setIsParsingRom(false);
      }
    },
    [applyParsedRom, autoFetchCover]
  );

  const handleResetRom = useCallback(() => {
    coverAbortRef.current?.abort();
    setRomInfo(null);
    setArtifacts(null);
    setCustomArtwork(null);
    setCartridgeArtwork(null);
    setCustomArtworkName(null);
    setCoverState({ status: "idle" });
    setParseError(null);
    setBuildError(null);
    setShowAdvanced(false);
  }, []);

  const studioParams = useMemo<StudioBuildParams | null>(() => {
    if (!romInfo) return null;
    return {
      romInfo,
      smdh: {
        shortTitle,
        longTitle,
        publisher,
        regionLockout,
        flags: smdhFlags,
        dither,
        backgroundHex,
      },
      visuals: {
        iconPreset,
        bannerTheme,
        scaling,
        bannerSubtitle,
        showEngineBadge,
        customArtwork,
        cartridgeArtwork,
      },
      audio: {
        preset: jinglePreset,
        customWavBytes,
      },
      forwarder,
      rsf: {
        ...rsf,
        title: shortTitle || romInfo.suggestedDisplayTitle,
      },
    };
  }, [
    romInfo,
    shortTitle,
    longTitle,
    publisher,
    regionLockout,
    smdhFlags,
    dither,
    backgroundHex,
    iconPreset,
    bannerTheme,
    scaling,
    bannerSubtitle,
    showEngineBadge,
    customArtwork,
    cartridgeArtwork,
    jinglePreset,
    customWavBytes,
    forwarder,
    rsf,
  ]);

  // Debounced live artifact build inside Web Worker whenever studio settings change
  useEffect(() => {
    if (!studioParams || !workerRef.current) return;
    const seq = ++buildSequenceRef.current;

    const timer = window.setTimeout(() => {
      const client = workerRef.current;
      if (!client) return;
      void client
        .buildArtifacts(studioParams)
        .then((compiled) => {
          if (seq === buildSequenceRef.current) {
            setArtifacts(compiled);
          }
        })
        .catch((err) => {
          if (seq === buildSequenceRef.current) {
            setBuildError(err instanceof Error ? err.message : String(err));
          }
        });
    }, 55);

    return () => window.clearTimeout(timer);
  }, [studioParams]);

  const handleUploadArtwork = useCallback(
    async (file: File) => {
      try {
        coverAbortRef.current?.abort();
        const decoded = await decodeLocalImageFile(file, 512);
        setCustomArtwork(decoded);
        setCartridgeArtwork(decoded);
        setCustomArtworkName(file.name);
        setCoverState({ status: "custom", label: file.name });
        appendLog(
          `Loaded custom local cover "${file.name}" (${decoded.width}×${decoded.height}).`
        );
      } catch (err) {
        setBuildError(err instanceof Error ? err.message : String(err));
      }
    },
    [appendLog]
  );

  const handleUploadWav = useCallback(
    async (file: File) => {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const meta = inspectWavBuffer(bytes);
        setCustomWavBytes(bytes);
        setCustomWavName(file.name);
        appendLog(
          meta.valid
            ? `Loaded custom WAV "${file.name}" (${meta.sampleRate}Hz, ${meta.durationSeconds.toFixed(2)}s).`
            : `WAV validation failed for "${file.name}": ${meta.error}`
        );
      } catch (err) {
        setBuildError(err instanceof Error ? err.message : String(err));
      }
    },
    [appendLog]
  );

  const handleSelectElfFile = useCallback(
    async (file: File) => {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        setCustomElfBytes(bytes);
        setCustomElfName(file.name);
        appendLog(
          `Attached local NATIVE_FIRM forwarder stub "${file.name}" (${bytes.byteLength} bytes).`
        );
      } catch (err) {
        setBuildError(err instanceof Error ? err.message : String(err));
      }
    },
    [appendLog]
  );

  const handleRandomizeUniqueId = useCallback(() => {
    const randomOffset = Math.floor(Math.random() * 0x8000);
    setRsf((prev) => ({ ...prev, uniqueId: 0xf0000 + randomOffset }));
  }, []);

  const handleExportBuildKit = useCallback(async () => {
    const client = workerRef.current;
    if (!client || !studioParams) return;
    setIsBuilding(true);
    setBuildError(null);
    setProgressPercent(10);
    setProgressMessage("Packaging Build Kit (.zip) in Web Worker...");

    try {
      const result = await client.exportBuildKit(
        studioParams,
        customElfBytes,
        (evt) => {
          setProgressPercent(evt.percent);
          setProgressMessage(evt.message);
          appendLog(evt.message);
        }
      );
      downloadLocalBlob(result.zipBytes, result.fileName, "application/zip");
      appendLog(
        `Exported ${result.fileName} (${result.zipBytes.byteLength} bytes) in ${result.elapsedMs}ms.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setBuildError(msg);
      appendLog(`Build Kit export error: ${msg}`);
    } finally {
      setIsBuilding(false);
    }
  }, [studioParams, customElfBytes, appendLog]);

  const handleBuildWasmCia = useCallback(async () => {
    const client = workerRef.current;
    if (!client || !studioParams) return;
    setIsBuilding(true);
    setBuildError(null);
    setProgressPercent(10);
    setProgressMessage("Running bannertool + makerom in WebAssembly...");

    try {
      const result = await client.buildCiaWithWasm(
        studioParams,
        getWasmBaseUrl(),
        customElfBytes,
        (evt) => {
          setProgressPercent(evt.percent);
          setProgressMessage(evt.message);
          appendLog(evt.message);
        }
      );
      downloadLocalBlob(
        result.ciaBytes,
        result.fileName,
        "application/octet-stream"
      );
      appendLog(
        `Compiled ${result.fileName} (${result.ciaBytes.byteLength} bytes) via WASM in ${result.elapsedMs}ms.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setBuildError(msg);
      appendLog(`WASM CIA error: ${msg}`);
    } finally {
      setIsBuilding(false);
    }
  }, [studioParams, customElfBytes, appendLog, getWasmBaseUrl]);

  const currentTitleId = formatTitleId(rsf.uniqueId);
  const canExport = Boolean(
    artifacts && artifacts.rsfValidation.valid && artifacts.audioMeta.valid
  );
  const hasTargetElf =
    Boolean(customElfName) ||
    (forwarder.packagingMode === "standalone"
      ? Boolean(wasmStatus?.gpspStandaloneElf)
      : forwarder.core === "gpsp"
        ? Boolean(wasmStatus?.forwarderGpspElf)
        : Boolean(wasmStatus?.forwarderMgbaElf));
  const isDirectCiaReady = Boolean(wasmStatus?.isWasmReady) && hasTargetElf;

  return (
    <div className="flex min-h-screen flex-col">
      <StudioHeader
        hasLoadedRom={Boolean(romInfo)}
        onLoadDemo={() => void handleLoadSample(SAMPLE_HEADER_PRESETS[0]!)}
        onResetRom={handleResetRom}
        onOpenPrivacyAudit={() => setPrivacyOpen(true)}
        isBusy={isParsingRom || isBuilding}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
        {!romInfo ? (
          <QuickRomHero
            autoFetchCover={autoFetchCover}
            isParsing={isParsingRom}
            parseError={parseError}
            onToggleAutoFetchCover={setAutoFetchCover}
            onSelectRomFile={(file) => void handleSelectRomFile(file)}
            onSelectSample={(preset) => void handleLoadSample(preset)}
          />
        ) : (
          <div className="space-y-6">
            {/* Streamlined 2-Column Ready-to-Build Stage */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <DualScreenPreview
                  bannerRgba={artifacts?.bannerRgba ?? null}
                  icon48Rgba={artifacts?.decodedIcon48Rgba ?? null}
                  icon24Rgba={artifacts?.decodedIcon24Rgba ?? null}
                  audioWav={artifacts?.audioWav ?? null}
                  audioMeta={artifacts?.audioMeta ?? null}
                  shortTitle={shortTitle}
                  publisher={publisher}
                  titleId={currentTitleId}
                  core={forwarder.core}
                  workerElapsedMs={artifacts?.elapsedMs ?? null}
                />
              </div>

              <div className="lg:col-span-7">
                <QuickBuildCard
                  romInfo={romInfo}
                  shortTitle={shortTitle}
                  publisher={publisher}
                  packagingMode={forwarder.packagingMode}
                  core={forwarder.core}
                  sdRomPath={forwarder.sdRomPath}
                  titleId={currentTitleId}
                  iconPreset={iconPreset}
                  bannerTheme={bannerTheme}
                  coverState={coverState}
                  autoFetchCover={autoFetchCover}
                  wasmStatus={wasmStatus}
                  hasTargetElf={hasTargetElf}
                  canExport={canExport}
                  isBuilding={isBuilding}
                  progressPercent={progressPercent}
                  progressMessage={progressMessage}
                  buildError={buildError}
                  onChangeShortTitle={(val) => {
                    setShortTitle(val);
                    setLongTitle(`${val} — NATIVE_FIRM GBA`.slice(0, 127));
                  }}
                  onChangePublisher={(val) => {
                    setPublisher(val);
                    setBannerSubtitle(val.slice(0, 32));
                  }}
                  onChangePackagingMode={(packagingMode) =>
                    setForwarder((prev) => ({ ...prev, packagingMode }))
                  }
                  onChangeSdRomPath={(sdRomPath) =>
                    setForwarder((prev) => ({ ...prev, sdRomPath }))
                  }
                  onChangeIconPreset={setIconPreset}
                  onChangeBannerTheme={setBannerTheme}
                  onSelectNewRom={(file) => void handleSelectRomFile(file)}
                  onUploadCover={(file) => void handleUploadArtwork(file)}
                  onRetryCoverFetch={() => void triggerCoverLookup(romInfo)}
                  onToggleAutoFetchCover={(enabled) => {
                    setAutoFetchCover(enabled);
                    if (enabled && romInfo) {
                      void triggerCoverLookup(romInfo);
                    }
                  }}
                  onGeneratePrimary={() => {
                    if (isDirectCiaReady) {
                      void handleBuildWasmCia();
                    } else {
                      void handleExportBuildKit();
                    }
                  }}
                  onExportBuildKit={() => void handleExportBuildKit()}
                  onOpenInstallGuide={() => setInstallGuideOpen(true)}
                />
              </div>
            </div>

            {/* Collapsible Customize & Advanced Settings Drawer */}
            <div className="rounded-2xl border border-slate-800/90 bg-[#121621]/90 shadow-lg">
              <button
                type="button"
                onClick={() => setShowAdvanced((prev) => !prev)}
                className="flex w-full items-center justify-between px-5 py-4 text-left transition hover:bg-slate-800/30"
              >
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-800/80 text-indigo-300">
                    <SlidersHorizontal className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="font-display text-sm font-semibold text-slate-100">
                      Customize &amp; Advanced Settings
                    </p>
                    <p className="text-xs text-slate-400">
                      Icon frames, banner themes, jingle audio, SMDH 0x36C0 hex inspector, RSF, and WASM tools
                    </p>
                  </div>
                </div>
                {showAdvanced ? (
                  <ChevronUp className="h-5 w-5 text-slate-400" />
                ) : (
                  <ChevronDown className="h-5 w-5 text-slate-400" />
                )}
              </button>

              {showAdvanced ? (
                <div className="border-t border-slate-800 p-5">
                  <div className="mb-5 flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3.5">
                    {(
                      [
                        {
                          id: "visuals" as AdvancedTab,
                          label: "Icon, Banner & Audio",
                          icon: Palette,
                        },
                        {
                          id: "smdh" as AdvancedTab,
                          label: "SMDH & 0x36C0 Hex",
                          icon: Binary,
                        },
                        {
                          id: "forwarder" as AdvancedTab,
                          label: "NATIVE_FIRM & RSF",
                          icon: Cpu,
                        },
                        {
                          id: "pipeline" as AdvancedTab,
                          label: "WASM & Downloads",
                          icon: Wrench,
                        },
                        {
                          id: "header" as AdvancedTab,
                          label: "GBA Header",
                          icon: HardDrive,
                        },
                      ] as const
                    ).map((tab) => {
                      const Icon = tab.icon;
                      const active = activeTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setActiveTab(tab.id)}
                          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                            active
                              ? "border-indigo-400/70 bg-indigo-500/15 text-indigo-100"
                              : "border-transparent bg-[#0D1018] text-slate-400 hover:border-slate-700 hover:text-slate-200"
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <span>{tab.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {activeTab === "visuals" ? (
                    <ArtworkAudioStudio
                      iconPreset={iconPreset}
                      bannerTheme={bannerTheme}
                      scaling={scaling}
                      dither={dither}
                      backgroundHex={backgroundHex}
                      bannerSubtitle={bannerSubtitle}
                      showEngineBadge={showEngineBadge}
                      customArtworkName={customArtworkName}
                      jinglePreset={jinglePreset}
                      customWavName={customWavName}
                      audioMeta={artifacts?.audioMeta ?? null}
                      onChangeIconPreset={setIconPreset}
                      onChangeBannerTheme={setBannerTheme}
                      onChangeScaling={setScaling}
                      onChangeDither={setDither}
                      onChangeBackgroundHex={setBackgroundHex}
                      onChangeBannerSubtitle={setBannerSubtitle}
                      onChangeShowEngineBadge={setShowEngineBadge}
                      onUploadArtwork={(file) => void handleUploadArtwork(file)}
                      onClearArtwork={() => {
                        setCustomArtwork(null);
                        setCustomArtworkName(null);
                        setIconPreset("cartridge");
                        setCoverState({
                          status: "fallback",
                          reason: "Reset to procedural GBA artwork",
                        });
                      }}
                      onChangeJinglePreset={setJinglePreset}
                      onUploadWav={(file) => void handleUploadWav(file)}
                      onClearWav={() => {
                        setCustomWavBytes(null);
                        setCustomWavName(null);
                      }}
                    />
                  ) : activeTab === "smdh" ? (
                    <SmdhMetadataPanel
                      shortTitle={shortTitle}
                      longTitle={longTitle}
                      publisher={publisher}
                      regionLockout={regionLockout}
                      flags={smdhFlags}
                      iconBin={artifacts?.iconBin ?? null}
                      onChangeShortTitle={setShortTitle}
                      onChangeLongTitle={setLongTitle}
                      onChangePublisher={setPublisher}
                      onChangeRegionLockout={setRegionLockout}
                      onChangeFlags={setSmdhFlags}
                    />
                  ) : activeTab === "forwarder" ? (
                    <ForwarderRsfPanel
                      forwarder={forwarder}
                      rsf={rsf}
                      titleId={currentTitleId}
                      rsfText={artifacts?.rsfText ?? ""}
                      rsfValidation={artifacts?.rsfValidation ?? null}
                      romFsFiles={artifacts?.romFsFiles ?? null}
                      onChangeForwarder={(patch) =>
                        setForwarder((prev) => ({ ...prev, ...patch }))
                      }
                      onChangeRsf={(patch) =>
                        setRsf((prev) => ({ ...prev, ...patch }))
                      }
                      onRandomizeUniqueId={handleRandomizeUniqueId}
                    />
                  ) : activeTab === "pipeline" ? (
                    <BuildPipelinePanel
                      packagingMode={forwarder.packagingMode}
                      core={forwarder.core}
                      wasmStatus={wasmStatus}
                      customElfName={customElfName}
                      canExport={canExport}
                      isBuilding={isBuilding}
                      progressPercent={progressPercent}
                      progressMessage={progressMessage}
                      logs={logs}
                      buildError={buildError}
                      onRefreshWasm={() => void refreshWasmStatus()}
                      onSelectElfFile={(file) => void handleSelectElfFile(file)}
                      onClearElfFile={() => {
                        setCustomElfBytes(null);
                        setCustomElfName(null);
                      }}
                      onExportBuildKit={() => void handleExportBuildKit()}
                      onBuildWasmCia={() => void handleBuildWasmCia()}
                      onDownloadIconBin={() => {
                        if (artifacts) {
                          downloadLocalBlob(artifacts.iconBin, "icon.bin");
                        }
                      }}
                      onDownloadBannerPng={() => {
                        if (artifacts) {
                          downloadLocalBlob(
                            artifacts.bannerPng,
                            "banner_256x128.png",
                            "image/png"
                          );
                        }
                      }}
                      onDownloadRsf={() => {
                        if (artifacts?.rsfText) {
                          downloadLocalBlob(
                            artifacts.rsfText,
                            "template.rsf",
                            "text/yaml"
                          );
                        }
                      }}
                    />
                  ) : (
                    <RomDropzonePanel
                      romInfo={romInfo}
                      onSelectRomFile={(file) => void handleSelectRomFile(file)}
                      onLoadDemo={() =>
                        void handleLoadSample(SAMPLE_HEADER_PRESETS[0]!)
                      }
                      isParsing={isParsingRom}
                      parseError={parseError}
                    />
                  )}
                </div>
              ) : null}
            </div>
          </div>
        )}
      </main>

      <footer className="border-t border-slate-800/70 bg-[#0A0C12] py-4">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 font-mono text-[11px] text-slate-500 sm:px-6">
          <span>3DS Y GBA • 100% Client-Side 3DS NATIVE_FIRM GBA Forwarder Studio</span>
          <span>SMDH 0x36C0 (PICA200 RGB565 Morton) • bannertool &amp; makerom</span>
        </div>
      </footer>

      <PrivacyAuditModal
        isOpen={privacyOpen}
        onClose={() => setPrivacyOpen(false)}
      />

      <InstallGuideModal
        isOpen={installGuideOpen}
        ciaFileName={buildCiaFileName(
          rsf.productCode,
          shortTitle || romInfo?.suggestedDisplayTitle || "GBA_Forwarder"
        )}
        packagingMode={forwarder.packagingMode}
        sdRomPath={forwarder.sdRomPath}
        onClose={() => setInstallGuideOpen(false)}
      />
    </div>
  );
}
