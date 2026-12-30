"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AdvancedOptionsPanel } from "@/components/AdvancedOptionsPanel";
import { DualScreenPreview } from "@/components/DualScreenPreview";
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
  const [dither, setDither] = useState(true);

  // Icon (bottom screen = Box Art), 3D Cartridge Banner (top screen = Cartridge Art), & Audio
  const [iconPreset, setIconPreset] = useState<IconFramePreset>("box-art");
  const [bannerTheme, setBannerTheme] = useState<BannerThemeId>("auto-cover");
  const [scaling, setScaling] = useState<ScalingFilter>("smooth");
  const [bannerSubtitle, setBannerSubtitle] = useState("");
  const [customArtwork, setCustomArtwork] = useState<RgbaImage | null>(null);
  const [cartridgeArtwork, setCartridgeArtwork] = useState<RgbaImage | null>(null);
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
  const [buildError, setBuildError] = useState<string | null>(null);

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
          setIconPreset("box-art");
          setBannerTheme("auto-cover");
          setCoverState({
            status: "found",
            label: result.matchedCandidate ?? info.gameCode,
          });
        } else {
          setCustomArtwork(null);
          setCartridgeArtwork(null);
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
    (info: GbaRomInfo) => {
      setRomInfo(info);
      setCustomArtwork(null);
      setCartridgeArtwork(null);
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
      void triggerCoverLookup(info);
    },
    [triggerCoverLookup]
  );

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
        const { romInfo: info } = await client.loadSyntheticDemoRom({
          title: preset.title,
          gameCode: preset.gameCode,
          makerCode: preset.makerCode,
          fileName: preset.fileName,
        });
        applyParsedRom(info);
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
        const { romInfo: info } = await client.parseRomFile(file);
        applyParsedRom(info);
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
        regionLockout: SMDH_REGION_FLAGS.REGION_FREE,
        flags:
          SMDH_APP_FLAGS.VISIBLE |
          SMDH_APP_FLAGS.ALLOW_3D |
          SMDH_APP_FLAGS.EXTENDED_BANNER |
          SMDH_APP_FLAGS.RECORD_USAGE,
        dither,
        backgroundHex: "#10131C",
      },
      visuals: {
        iconPreset,
        bannerTheme,
        scaling,
        bannerSubtitle,
        showEngineBadge: false,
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
    dither,
    iconPreset,
    bannerTheme,
    scaling,
    bannerSubtitle,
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
        setCoverState({ status: "custom", label: file.name });
      } catch (err) {
        setBuildError(err instanceof Error ? err.message : String(err));
      }
    },
    []
  );

  const handleUploadWav = useCallback(async (file: File) => {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const meta = inspectWavBuffer(bytes);
      setCustomWavBytes(bytes);
      setCustomWavName(file.name);
      if (!meta.valid && meta.error) {
        setBuildError(meta.error);
      }
    } catch (err) {
      setBuildError(err instanceof Error ? err.message : String(err));
    }
  }, []);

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
        },
        getWasmBaseUrl()
      );
      downloadLocalBlob(result.zipBytes, result.fileName, "application/zip");
    } catch (err) {
      setBuildError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsBuilding(false);
    }
  }, [studioParams, customElfBytes, getWasmBaseUrl]);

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
  }, [studioParams, customElfBytes, getWasmBaseUrl]);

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
                  nameStripRgba={artifacts?.nameStripRgba ?? null}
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

            {/* Streamlined Advanced Drawer (Only Real Controls That Affect the Compiled .cia) */}
            {showAdvanced ? (
              <AdvancedOptionsPanel
                romInfo={romInfo}
                publisher={publisher}
                rsf={rsf}
                titleId={currentTitleId}
                rsfValidation={artifacts?.rsfValidation ?? null}
                iconPreset={iconPreset}
                scaling={scaling}
                dither={dither}
                jinglePreset={jinglePreset}
                customWavName={customWavName}
                audioMeta={artifacts?.audioMeta ?? null}
                customElfName={customElfName}
                canExport={canExport}
                isBuilding={isBuilding}
                onChangePublisher={setPublisher}
                onChangeRsf={(patch) =>
                  setRsf((prev) => ({ ...prev, ...patch }))
                }
                onRandomizeUniqueId={handleRandomizeUniqueId}
                onChangeIconPreset={setIconPreset}
                onChangeScaling={setScaling}
                onChangeDither={setDither}
                onChangeJinglePreset={setJinglePreset}
                onUploadWav={(file) => void handleUploadWav(file)}
                onClearWav={() => {
                  setCustomWavBytes(null);
                  setCustomWavName(null);
                }}
                onSelectElfFile={(file) => void handleSelectElfFile(file)}
                onClearElfFile={() => {
                  setCustomElfBytes(null);
                  setCustomElfName(null);
                }}
                onExportBuildKit={() => void handleExportBuildKit()}
              />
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
