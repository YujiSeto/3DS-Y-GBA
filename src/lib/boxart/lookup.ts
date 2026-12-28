/**
 * Pure Client-Side GBA Official Title, Box Art, and Clear Logo Resolver.
 *
 * Privacy guarantee:
 * - The user's `.gba` ROM file is NEVER transmitted.
 * - Only the public 4-character GBA Game Code (from 0xAC–0xAF, e.g. "BPEE")
 *   is queried against public read-only GitHub repositories:
 *     1. niemasd/GameDB-GBA (maps 4-char Game Code -> official No-Intro release name & title)
 *     2. libretro-thumbnails/Nintendo_-_Game_Boy_Advance:
 *        - Named_Boxarts -> Retail box cover (for 3DS HOME Menu bottom-screen icon tile & color matching)
 *        - Named_Logos   -> Official transparent PNG game logo (for realistic 3D GBA Cartridge labels!)
 *
 * Includes Git symlink resolution on raw.githubusercontent.com (many regional
 * libretro-thumbnails entries are 1-line text symlinks pointing to another `.png`
 * in the same directory).
 */

const GAMEDB_RAW_BASE =
  "https://raw.githubusercontent.com/niemasd/GameDB-GBA/main/games";
const LIBRETRO_GBA_BASE =
  "https://raw.githubusercontent.com/libretro-thumbnails/Nintendo_-_Game_Boy_Advance/master";

export type BoxartSource = "libretro-boxart" | "libretro-logo" | "libretro-title" | "none";

export interface BoxartLookupResult {
  gameCode: string;
  /** Cleaned official display title (e.g. "The Legend of Zelda: The Minish Cap") */
  officialTitle: string | null;
  /** Primary No-Intro release name returned by GameDB-GBA */
  releaseName: string | null;
  /** Exact Libretro thumbnail filename stem that matched */
  matchedCandidate: string | null;
  /** Public CDN URL for retail box cover */
  boxartUrl: string | null;
  /** Downloaded PNG Blob for retail box cover (bottom-screen 3DS tile) */
  boxartBlob: Blob | null;
  /** Public CDN URL for transparent official game clear logo (3D cartridge label) */
  logoArtUrl: string | null;
  /** Downloaded transparent PNG Blob for official game clear logo */
  logoArtBlob: Blob | null;
  /** Optional fallback title screen URL (only populated when both boxart and logo miss) */
  titleArtUrl: string | null;
  /** Optional fallback title screen Blob */
  titleArtBlob: Blob | null;
  source: BoxartSource;
}

/**
 * Applies the official Libretro thumbnail filename sanitization rule:
 * replaces `&`, `*`, `/`, `:`, `` ` ``, `<`, `>`, `?`, `\`, `|`, and `"` with `_`.
 */
export function sanitizeLibretroName(name: string): string {
  return name.replace(/[&*/:`<>?\\|"]/g, "_").trim();
}

/**
 * Formats No-Intro / GameDB titles for clean 3DS HOME Menu display.
 * Example: "Legend of Zelda, The: The Minish Cap" -> "The Legend of Zelda: The Minish Cap"
 */
export function normalizeOfficialTitle(rawTitle: string): string {
  const trimmed = rawTitle.trim();
  if (!trimmed) return "";

  const colonIdx = trimmed.indexOf(":");
  if (colonIdx !== -1) {
    const head = trimmed.slice(0, colonIdx).trim();
    const tail = trimmed.slice(colonIdx + 1).trim();
    if (head.endsWith(", The")) {
      return `The ${head.slice(0, -5)}: ${tail}`;
    }
    return `${head}: ${tail}`;
  }

  if (trimmed.endsWith(", The")) {
    return `The ${trimmed.slice(0, -5)}`;
  }

  return trimmed;
}

function extractBaseNoIntroTitle(releaseName: string): string {
  const idx = releaseName.indexOf(" (");
  return (idx === -1 ? releaseName : releaseName.slice(0, idx)).trim();
}

/**
 * Builds an ordered, deduplicated list of Libretro thumbnail filename candidates
 * from GameDB No-Intro release names and an optional local ROM filename.
 */
export function buildBoxartCandidates(
  releaseNames: string[],
  fallbackFileName?: string
): string[] {
  const seen = new Set<string>();
  const candidates: string[] = [];

  const push = (raw: string) => {
    const sanitized = sanitizeLibretroName(raw);
    if (!sanitized || seen.has(sanitized)) return;
    seen.add(sanitized);
    candidates.push(sanitized);
  };

  for (const name of releaseNames) {
    const trimmed = name.trim();
    if (!trimmed) continue;

    push(trimmed);

    const withoutRev = trimmed
      .replace(/\s*\((?:Rev\s*[A-Z0-9]+|v\d+(?:\.\d+)*)\)/gi, "")
      .trim();
    push(withoutRev);

    const base = extractBaseNoIntroTitle(withoutRev);
    if (base) {
      const regionVariants = [
        `${base} (USA)`,
        `${base} (USA, Europe)`,
        `${base} (USA, Australia)`,
        `${base} (Europe) (En,Fr,De,Es,It)`,
        `${base} (Europe)`,
        `${base} (World)`,
        `${base} (Japan)`,
      ];
      for (const variant of regionVariants) {
        push(variant);
      }
    }
  }

  if (fallbackFileName) {
    const stem = fallbackFileName
      .replace(/^.*[\\/]/, "")
      .replace(/\.gba$/i, "")
      .trim();
    if (stem && stem.length >= 3) {
      push(stem);
    }
  }

  return candidates.slice(0, 10);
}

async function fetchTextIfOk(
  url: string,
  fetchFn: typeof fetch,
  signal?: AbortSignal
): Promise<string | null> {
  try {
    const res = await fetchFn(url, { signal, mode: "cors" });
    if (!res.ok) return null;
    const text = (await res.text()).trim();
    return text || null;
  } catch {
    return null;
  }
}

/**
 * Fetches an image PNG Blob from a raw GitHub directory, transparently resolving
 * up to 2 relative Git symlink hops (which GitHub serves as `text/plain` containing
 * the target `.png` filename).
 */
async function fetchLibretroPngIfOk(
  folderUrl: string,
  fileNameWithExt: string,
  fetchFn: typeof fetch,
  signal?: AbortSignal,
  maxHops = 2
): Promise<{ url: string; blob: Blob } | null> {
  let currentFile = fileNameWithExt;

  for (let hop = 0; hop <= maxHops; hop++) {
    if (signal?.aborted) {
      throw new DOMException("Boxart lookup aborted", "AbortError");
    }

    const encoded = encodeURIComponent(currentFile);
    const url = `${folderUrl}/${encoded}`;

    try {
      const res = await fetchFn(url, { signal, mode: "cors" });
      if (!res.ok) return null;

      const contentType = (res.headers.get("content-type") ?? "").toLowerCase();

      // Git symlinks on raw.githubusercontent.com return 200 text/plain with the target filename
      if (contentType.startsWith("text/")) {
        const target = (await res.text()).trim();
        if (
          hop < maxHops &&
          target.length > 4 &&
          target.length < 260 &&
          !target.includes("\n") &&
          !target.includes("/") &&
          !target.includes("\\") &&
          !target.includes("..") &&
          target.toLowerCase().endsWith(".png")
        ) {
          currentFile = target;
          continue;
        }
        return null;
      }

      if (contentType && !contentType.startsWith("image/")) {
        return null;
      }

      const blob = await res.blob();
      // Reject tiny non-PNG blobs just in case a symlink lacked a text/ content-type header
      if (blob.size < 300) {
        try {
          const maybeTarget = (await blob.text()).trim();
          if (
            hop < maxHops &&
            maybeTarget.length > 4 &&
            maybeTarget.length < 260 &&
            !maybeTarget.includes("\n") &&
            !maybeTarget.includes("/") &&
            !maybeTarget.includes("\\") &&
            !maybeTarget.includes("..") &&
            maybeTarget.toLowerCase().endsWith(".png")
          ) {
            currentFile = maybeTarget;
            continue;
          }
        } catch {
          // Not text; fall through
        }
      }

      return { url, blob };
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        throw err;
      }
      return null;
    }
  }

  return null;
}

async function resolveFirstInFolder(
  folderName: "Named_Boxarts" | "Named_Logos" | "Named_Titles",
  candidates: string[],
  fetchFn: typeof fetch,
  signal?: AbortSignal
): Promise<{ candidate: string; url: string; blob: Blob } | null> {
  const folderUrl = `${LIBRETRO_GBA_BASE}/${folderName}`;
  for (const candidate of candidates) {
    const found = await fetchLibretroPngIfOk(
      folderUrl,
      `${candidate}.png`,
      fetchFn,
      signal
    );
    if (found) {
      return { candidate, url: found.url, blob: found.blob };
    }
  }
  return null;
}

/**
 * Resolves the official commercial GBA title, retail box art PNG (bottom screen icon),
 * AND official transparent clear logo PNG (3D GBA cartridge label) using only the
 * public 4-character GBA Game Code.
 */
export async function lookupGbaMetadataAndBoxart(options: {
  gameCode: string;
  fileName?: string;
  signal?: AbortSignal;
  fetchFn?: typeof fetch;
}): Promise<BoxartLookupResult> {
  const fetchFn = options.fetchFn ?? fetch;
  const cleanCode = options.gameCode
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 4);

  let officialTitle: string | null = null;
  let releaseNames: string[] = [];

  if (cleanCode.length === 4) {
    const encodedCode = encodeURIComponent(cleanCode);
    const [rawTitle, rawReleases] = await Promise.all([
      fetchTextIfOk(
        `${GAMEDB_RAW_BASE}/${encodedCode}/title.txt`,
        fetchFn,
        options.signal
      ),
      fetchTextIfOk(
        `${GAMEDB_RAW_BASE}/${encodedCode}/release_name.txt`,
        fetchFn,
        options.signal
      ),
    ]);

    if (rawTitle) {
      const firstLine = rawTitle.split(/\r?\n/)[0] ?? "";
      officialTitle = normalizeOfficialTitle(firstLine) || null;
    }
    if (rawReleases) {
      releaseNames = rawReleases
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
    }
  }

  const primaryRelease = releaseNames[0] ?? null;
  const candidates = buildBoxartCandidates(releaseNames, options.fileName);

  // Fetch Retail Box Art (Named_Boxarts) and Official Transparent Clear Logo (Named_Logos) in parallel
  const [boxMatch, logoMatch] = await Promise.all([
    resolveFirstInFolder("Named_Boxarts", candidates, fetchFn, options.signal),
    resolveFirstInFolder("Named_Logos", candidates, fetchFn, options.signal),
  ]);

  if (boxMatch || logoMatch) {
    return {
      gameCode: cleanCode,
      officialTitle,
      releaseName: primaryRelease,
      matchedCandidate: boxMatch?.candidate ?? logoMatch?.candidate ?? null,
      boxartUrl: boxMatch?.url ?? null,
      boxartBlob: boxMatch?.blob ?? null,
      logoArtUrl: logoMatch?.url ?? null,
      logoArtBlob: logoMatch?.blob ?? null,
      titleArtUrl: null,
      titleArtBlob: null,
      source: boxMatch ? "libretro-boxart" : "libretro-logo",
    };
  }

  // Last-resort fallback only if BOTH retail box cover and official clear logo are unavailable
  const titleMatch = await resolveFirstInFolder(
    "Named_Titles",
    candidates.slice(0, 2),
    fetchFn,
    options.signal
  );

  if (titleMatch) {
    return {
      gameCode: cleanCode,
      officialTitle,
      releaseName: primaryRelease,
      matchedCandidate: titleMatch.candidate,
      boxartUrl: titleMatch.url,
      boxartBlob: titleMatch.blob,
      logoArtUrl: null,
      logoArtBlob: null,
      titleArtUrl: titleMatch.url,
      titleArtBlob: titleMatch.blob,
      source: "libretro-title",
    };
  }

  return {
    gameCode: cleanCode,
    officialTitle,
    releaseName: primaryRelease,
    matchedCandidate: null,
    boxartUrl: null,
    boxartBlob: null,
    logoArtUrl: null,
    logoArtBlob: null,
    titleArtUrl: null,
    titleArtBlob: null,
    source: "none",
  };
}
