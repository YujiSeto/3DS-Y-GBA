/**
 * Typed Main-Thread Client Bridge for the 3DS Y GBA Web Worker.
 *
 * Manages request IDs, streaming progress callbacks, transferable ArrayBuffers,
 * and clean disposal without leaking worker instances.
 */

import type { GbaRomInfo } from "@/lib/gba/parser";
import type { WasmToolchainStatus } from "@/lib/wasm/pipeline";
import type {
  CompiledStudioArtifacts,
  StudioBuildParams,
  WorkerProgressEvent,
  WorkerRequest,
  WorkerResponse,
} from "@/lib/worker/protocol";

interface PendingRequest {
  resolve: (response: WorkerResponse) => void;
  reject: (err: Error) => void;
  onProgress?: (event: WorkerProgressEvent) => void;
}

export class StudioWorkerClient {
  private worker: Worker;
  private nextId = 1;
  private pending = new Map<number, PendingRequest>();

  constructor() {
    this.worker = new Worker(
      new URL("../../workers/pipeline.worker.ts", import.meta.url),
      { type: "module" }
    );
    this.worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      this.handleMessage(event.data);
    };
    this.worker.onerror = (event: ErrorEvent) => {
      const error = new Error(event.message || "Web Worker runtime error");
      for (const req of this.pending.values()) {
        req.reject(error);
      }
      this.pending.clear();
    };
  }

  private handleMessage(msg: WorkerResponse): void {
    const entry = this.pending.get(msg.id);
    if (!entry) return;

    if (msg.type === "PROGRESS") {
      entry.onProgress?.(msg);
      return;
    }

    this.pending.delete(msg.id);
    if (msg.type === "ERROR") {
      entry.reject(new Error(msg.error));
    } else {
      entry.resolve(msg);
    }
  }

  private send<T extends WorkerResponse>(
    request: WorkerRequest,
    transfer?: Transferable[],
    onProgress?: (event: WorkerProgressEvent) => void
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.pending.set(request.id, {
        resolve: (res) => resolve(res as T),
        reject,
        onProgress,
      });
      if (transfer && transfer.length > 0) {
        this.worker.postMessage(request, transfer);
      } else {
        this.worker.postMessage(request);
      }
    });
  }

  async parseRomFile(
    file: File,
    onProgress?: (event: WorkerProgressEvent) => void
  ): Promise<{ romInfo: GbaRomInfo; elapsedMs: number }> {
    const buffer = await file.arrayBuffer();
    const id = this.nextId++;
    const res = await this.send<Extract<WorkerResponse, { type: "PARSE_ROM_RESULT" }>>(
      {
        id,
        type: "PARSE_ROM",
        buffer,
        fileName: file.name,
        computeSha256: true,
      },
      [buffer],
      onProgress
    );
    return { romInfo: res.romInfo, elapsedMs: res.elapsedMs };
  }

  async loadSyntheticDemoRom(
    preset?: {
      title?: string;
      gameCode?: string;
      makerCode?: string;
      fileName?: string;
    },
    onProgress?: (event: WorkerProgressEvent) => void
  ): Promise<{ romInfo: GbaRomInfo; elapsedMs: number }> {
    const id = this.nextId++;
    const res = await this.send<Extract<WorkerResponse, { type: "PARSE_ROM_RESULT" }>>(
      {
        id,
        type: "SYNTHESIZE_DEMO_ROM",
        title: preset?.title ?? "POKEMON EMER",
        gameCode: preset?.gameCode ?? "BPEE",
        makerCode: preset?.makerCode ?? "01",
        fileName: preset?.fileName ?? "Pokemon - Emerald Version (USA, Europe).gba",
      },
      undefined,
      onProgress
    );
    return { romInfo: res.romInfo, elapsedMs: res.elapsedMs };
  }

  async buildArtifacts(
    params: StudioBuildParams,
    baseUrl?: string
  ): Promise<CompiledStudioArtifacts> {
    const id = this.nextId++;
    const res = await this.send<
      Extract<WorkerResponse, { type: "BUILD_ARTIFACTS_RESULT" }>
    >({
      id,
      type: "BUILD_ARTIFACTS",
      params,
      baseUrl,
    });
    return res.artifacts;
  }

  async probeWasm(baseUrl: string): Promise<WasmToolchainStatus> {
    const id = this.nextId++;
    const res = await this.send<
      Extract<WorkerResponse, { type: "PROBE_WASM_RESULT" }>
    >({
      id,
      type: "PROBE_WASM",
      baseUrl,
    });
    return res.status;
  }

  async exportBuildKit(
    params: StudioBuildParams,
    customForwarderElf?: Uint8Array | null,
    onProgress?: (event: WorkerProgressEvent) => void,
    baseUrl?: string
  ): Promise<{ zipBytes: Uint8Array; fileName: string; elapsedMs: number }> {
    const id = this.nextId++;
    const res = await this.send<
      Extract<WorkerResponse, { type: "EXPORT_BUILD_KIT_RESULT" }>
    >(
      {
        id,
        type: "EXPORT_BUILD_KIT",
        params,
        baseUrl,
        customForwarderElf,
      },
      undefined,
      onProgress
    );
    return {
      zipBytes: res.zipBytes,
      fileName: res.fileName,
      elapsedMs: res.elapsedMs,
    };
  }

  async buildCiaWithWasm(
    params: StudioBuildParams,
    baseUrl: string,
    customForwarderElf?: Uint8Array | null,
    onProgress?: (event: WorkerProgressEvent) => void
  ): Promise<{
    ciaBytes: Uint8Array;
    fileName: string;
    logs: string[];
    elapsedMs: number;
  }> {
    const id = this.nextId++;
    const res = await this.send<
      Extract<WorkerResponse, { type: "BUILD_CIA_WASM_RESULT" }>
    >(
      {
        id,
        type: "BUILD_CIA_WASM",
        params,
        baseUrl,
        customForwarderElf,
      },
      undefined,
      onProgress
    );
    return {
      ciaBytes: res.ciaBytes,
      fileName: res.fileName,
      logs: res.logs,
      elapsedMs: res.elapsedMs,
    };
  }

  terminate(): void {
    for (const req of this.pending.values()) {
      req.reject(new Error("Worker terminated"));
    }
    this.pending.clear();
    this.worker.terminate();
  }
}
