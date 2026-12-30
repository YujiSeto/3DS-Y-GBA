"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Binary, Cpu, HardDrive, Palette, Wrench } from "lucide-react";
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
  title: "GBA Game",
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
    SMDH_APP_FLAGS.VISIBLE |
      SMDH_APP_FLAGS.ALLOW_3D |
      SMDH_APP_FLAGS.EXTENDED_BANNER |
      SMDH_APP_FLAGS.RECORD_USAGE
  );
  const [dither, setDither] = useState(true);
  const [backgroundHex, setBackgroundHex] = useState("#10131C");

  // Icon (bottom screen = Box Art), 3D Cartridge Banner (top screen = Cartridge Art), & Audio
  const [iconPreset, setIconPreset] = useState<IconFramePreset>("box-art");
  const [bannerTheme, setBannerTheme] = useState<BannerThemeId>("auto-cover");
  const [scaling, setScaling] = useState<ScalingFilter>("smooth");
  const [bannerSubtitle, setBannerSubtitle] = useState("");
  const [showEngineBadge, setShowEngineBadge] = useState(false);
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

  // WASM toolchain status & optional local ELF override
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

  const getWasmBaseUrl = useCallback(() => {
    const basePath = (process.env.NEXT_PUBLIC_BASE_PATH ?? "").replace(/\/$/, "");
    return `${window.location.origin}${basePath}`;
  }, []);

  const triggerCoverLookup = useCallback(
    async (info: GbaRomInfo) => {
      coverAbortRef.current?.abort();
      const controller = new AbortController();
      coverAbortRef.current = controller;

      setCoverState({ status: "loading" });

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
          setLongTitle(cleanTitle);
          setRsf((prev) => ({ ...prev, title: cleanTitle.slice(0, 64) }));
        }

        if (result.boxartBlob || result.logoArtBlob) {
          const [decodedBox, decodedLogo] = await Promise.all([
            result.boxartBlob
              ? decodeLocalImageFile(result.boxartBlob, 512)
              : Promise.resolve(null),
            result.logoArtBlob
              ? decodeLocalImageFile(result.logoArtBlob, 512)
              : Promise.resolve(null),
          ]);
          if (controller.signal.aborted) return;
          setCustomArtwork(decodedBox);
          setCartridgeArtwork(decodedLogo);
          setCustomArtworkName(result.matchedCandidate ?? `${info.gameCode}.png`);
          setIconPreset("box-art");
          setBannerTheme("auto-cover");
          setCoverState({
            status: "found",
            label: result.matchedCandidate ?? info.gameCode,
          });
        } else {
          setCustomArtwork(null);
          setCartridgeArtwork(null);
          setCustomArtworkName(null);
          setCoverState({
            status: "fallback",
            reason: "Using generated artwork",
          });
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setCoverState({
          status: "fallback",
          reason: "Using local artwork",
        });
      }
    },
    []
  );

  const applyParsedRom = useCallback(
    (info: GbaRomInfo, elapsedMs: number) => {
      setRomInfo(info);
      setCustomArtwork(null);
      setCartridgeArtwork(null);
      setCustomArtworkName(null);
      setShortTitle(info.suggestedDisplayTitle.slice(0, 63));
      setLongTitle(info.suggestedDisplayTitle.slice(0, 127));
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
      appendLog(`Parsed "${info.fileName}" [${info.gameCode}] in ${elapsedMs}ms.`);
      void triggerCoverLookup(info);
    },
    [appendLog, triggerCoverLookup]
  );

  const refreshWasmStatus = useCallback(async () => {
    const client = workerRef.current;
    if (!client || typeof window === "undefined") return;
    try {
      const status = await client.probeWasm(getWasmBaseUrl());
      setWasmStatus(status);
    } catch {
      // Ignore offline probe error
    }
  }, [getWasmBaseUrl]);

  useEffect(() => {
    const client = new StudioWorkerClient();
    workerRef.current = client;

    void client
      .probeWasm(getWasmBaseUrl())
      .then((status) => setWasmStatus(status))
      .catch(() => {
        // Ignore offline probe error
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
        applyParsedRom(info, elapsedMs);
      } catch (err) {
        setParseError(err instanceof Error ? err.message : String(err));
      } finally {
        setIsParsingRom(false);
      }
    },
    [applyParsedRom]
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
        applyParsedRom(info, elapsedMs);
      } catch (err) {
        setParseError(err instanceof Error ? err.message : String(err));
      } finally {
        setIsParsingRom(false);
      }
    },
    [applyParsedRom]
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

  useEffect(() => {
    if (!studioParams || !workerRef.current) return;
    const seq = ++buildSequenceRef.current;

    const timer = window.setTimeout(() => {
      const client = workerRef.current;
      if (!client) return;
      void client
        .buildArtifacts(studioParams, getWasmBaseUrl())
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
  }, [studioParams, getWasmBaseUrl]);

  const handleUploadCartridgeArt = useCallback(
    async (file: File) => {
      try {
        coverAbortRef.current?.abort();
        const decoded = await decodeLocalImageFile(file, 512);
        setCartridgeArtwork(decoded);
        setCoverState({ status: "custom", label: file.name });
      } catch (err) {
        setBuildError(err instanceof Error ? err.message : String(err));
      }
    },
    []
  );

  const handleUploadBoxIconArt = useCallback(
    async (file: File) => {
      try {
        coverAbortRef.current?.abort();
        const decoded = await decodeLocalImageFile(file, 512);
        setCustomArtwork(decoded);
        setCustomArtworkName(file.name);
        setCoverState({ status: "custom", label: file.name });
      } catch (err) {
        setBuildError(err instanceof Error ? err.message : String(err));
      }
    },
    []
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
            ? `Loaded custom WAV "${file.name}".`
            : `WAV validation error: ${meta.error}`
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
      } catch (err) {
        setBuildError(err instanceof Error ? err.message : String(err));
      }
    },
    []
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
    setProgressPercent(15);
    setProgressMessage("Packaging Build Kit...");

    try {
      const result = await client.exportBuildKit(
        studioParams,
        customElfBytes,
        (evt) => {
          setProgressPercent(evt.percent);
          setProgressMessage(evt.message);
          appendLog(evt.message);
        },
        getWasmBaseUrl()
      );
      downloadLocalBlob(result.zipBytes, result.fileName, "application/zip");
    } catch (err) {
      setBuildError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsBuilding(false);
    }
  }, [studioParams, customElfBytes, appendLog, getWasmBaseUrl]);

  const handleBuildWasmCia = useCallback(async () => {
    const client = workerRef.current;
    if (!client || !studioParams) return;
    setIsBuilding(true);
    setBuildError(null);
    setProgressPercent(15);
    setProgressMessage("Building 3D banner & .cia...");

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
    } catch (err) {
      setBuildError(err instanceof Error ? err.message : String(err));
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
      ? forwarder.core === "mgba"
        ? Boolean(wasmStatus?.mgbaStandaloneElf)
        : Boolean(wasmStatus?.gpspStandaloneElf)
      : forwarder.core === "gpsp"
        ? Boolean(wasmStatus?.forwarderGpspElf)
        : Boolean(wasmStatus?.forwarderMgbaElf));
  const isDirectCiaReady = Boolean(wasmStatus?.isWasmReady) && hasTargetElf;

  return (
    <div className="flex min-h-screen flex-col">
      <StudioHeader
        hasLoadedRom={Boolean(romInfo)}
        onResetRom={handleResetRom}
        onOpenPrivacyAudit={() => setPrivacyOpen(true)}
        isBusy={isParsingRom || isBuilding}
      />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        {!romInfo ? (
          <QuickRomHero
            isParsing={isParsingRom}
            parseError={parseError}
            onSelectRomFile={(file) => void handleSelectRomFile(file)}
            onSelectSample={(preset) => void handleLoadSample(preset)}
          />
        ) : (
          <div className="space-y-6">
            {/* Minimalist 2-Column Studio Stage */}
            <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <DualScreenPreview
                  cartridgeLabelRgba={artifacts?.cartridgeLabelRgba ?? null}
                  shellRgb={artifacts?.shellRgb ?? [70, 74, 126]}
                  lipRgb={artifacts?.lipRgb ?? [104, 108, 160]}
                  icon48Rgba={artifacts?.decodedIcon48Rgba ?? null}
                  audioWav={artifacts?.audioWav ?? null}
                  shortTitle={shortTitle}
                />
              </div>

              <div className="lg:col-span-7">
                <QuickBuildCard
                  romInfo={romInfo}
                  shortTitle={shortTitle}
                  bannerTheme={bannerTheme}
                  core={forwarder.core}
                  coverState={coverState}
                  wasmStatus={wasmStatus}
                  hasTargetElf={hasTargetElf}
                  canExport={canExport}
                  isBuilding={isBuilding}
                  progressPercent={progressPercent}
                  progressMessage={progressMessage}
                  buildError={buildError}
                  showAdvanced={showAdvanced}
                  onChangeShortTitle={(val) => {
                    setShortTitle(val);
                    setLongTitle(val.slice(0, 127));
                  }}
                  onChangeBannerTheme={setBannerTheme}
                  onChangeCore={(core) =>
                    setForwarder((prev) => ({ ...prev, core }))
                  }
                  onSelectNewRom={(file) => void handleSelectRomFile(file)}
                  onUploadCartridgeArt={(file) => void handleUploadCartridgeArt(file)}
                  onUploadBoxIconArt={(file) => void handleUploadBoxIconArt(file)}
                  onGeneratePrimary={() => {
                    if (isDirectCiaReady) {
                      void handleBuildWasmCia();
                    } else {
                      void handleExportBuildKit();
                    }
                  }}
                  onOpenInstallGuide={() => setInstallGuideOpen(true)}
                  onToggleAdvanced={() => setShowAdvanced((prev) => !prev)}
                />
              </div>
            </div>

            {/* Power-User Advanced Drawer (Hidden Completely Until Requested) */}
            {showAdvanced ? (
              <section className="rounded-3xl border border-slate-800/80 bg-[#121621]/90 p-5 shadow-lg">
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
                        label: "SMDH & Hex",
                        icon: Binary,
                      },
                      {
                        id: "forwarder" as AdvancedTab,
                        label: "Emulator & RSF",
                        icon: Cpu,
                      },
                      {
                        id: "pipeline" as AdvancedTab,
                        label: "WASM & Exports",
                        icon: Wrench,
                      },
                      {
                        id: "header" as AdvancedTab,
                        label: "ROM Header",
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
                    onUploadArtwork={(file) => void handleUploadBoxIconArt(file)}
                    onClearArtwork={() => {
                      setCustomArtwork(null);
                      setCartridgeArtwork(null);
                      setCustomArtworkName(null);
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
                    onLoadDemo={() => {
                      if (romInfo) void triggerCoverLookup(romInfo);
                    }}
                    isParsing={isParsingRom}
                    parseError={parseError}
                  />
                )}
              </section>
            ) : null}
          </div>
        )}
      </main>

      <PrivacyAuditModal
        isOpen={privacyOpen}
        onClose={() => setPrivacyOpen(false)}
      />

      <InstallGuideModal
        isOpen={installGuideOpen}
        ciaFileName={buildCiaFileName(
          rsf.productCode,
          shortTitle || romInfo?.suggestedDisplayTitle || "GBA_Game"
        )}
        packagingMode={forwarder.packagingMode}
        core={forwarder.core}
        sdRomPath={forwarder.sdRomPath}
        onClose={() => setInstallGuideOpen(false)}
      />
    </div>
  );
}
