/**
 * Pure Client-Side GBA Official Title, Box Art, and Cartridge Label Art Resolver.
 *
 * Privacy guarantee:
 * - The user's `.gba` ROM file is NEVER transmitted.
 * - Only the public 4-character GBA Game Code (from 0xAC–0xAF, e.g. "BPEE")
 *   is queried against public read-only GitHub repositories:
 *     1. niemasd/GameDB-GBA (maps 4-char Game Code -> official No-Intro release name & title)
 *     2. libretro-thumbnails/Nintendo_-_Game_Boy_Advance:
 *        - Named_Boxarts -> Square retail box cover (for Box Art / 3DS VC / Full Cover modes)
 *        - Named_Titles  -> 3:2 widescreen title logo art (ideal for wide GBA Cartridge stickers!)
 */

const GAMEDB_RAW_BASE =
  "https://raw.githubusercontent.com/niemasd/GameDB-GBA/main/games";
const LIBRETRO_GBA_BASE =
  "https://raw.githubusercontent.com/libretro-thumbnails/Nintendo_-_Game_Boy_Advance/master";

export type BoxartSource = "libretro-boxart" | "libretro-title" | "none";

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
  /** Downloaded PNG Blob for retail box cover (square/box) */
  boxartBlob: Blob | null;
  /** Public CDN URL for 3:2 widescreen title screen art (cartridge sticker) */
  titleArtUrl: string | null;
  /** Downloaded PNG Blob for 3:2 widescreen title logo art (cartridge sticker) */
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
        `${base} (Japan)`,
        `${base} (World)`,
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

  return candidates.slice(0, 8);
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

async function fetchImageBlobIfOk(
  url: string,
  fetchFn: typeof fetch,
  signal?: AbortSignal
): Promise<Blob | null> {
  try {
    const res = await fetchFn(url, { signal, mode: "cors" });
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type") ?? "";
    if (contentType && !contentType.startsWith("image/")) {
      return null;
    }
    return await res.blob();
  } catch {
    return null;
  }
}

/**
 * Resolves the official commercial GBA title, retail box art PNG, AND 3:2 title screen art
 * (for wide GBA cartridge stickers) using only the public 4-character GBA Game Code.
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

  // 1. Find the matching Libretro candidate in Named_Boxarts
  for (const candidate of candidates) {
    if (options.signal?.aborted) {
      throw new DOMException("Boxart lookup aborted", "AbortError");
    }
    const encoded = encodeURIComponent(candidate);
    const boxartUrl = `${LIBRETRO_GBA_BASE}/Named_Boxarts/${encoded}.png`;
    const boxartBlob = await fetchImageBlobIfOk(boxartUrl, fetchFn, options.signal);

    if (boxartBlob) {
      // Also fetch the companion 3:2 widescreen Title Screen art for GBA Cartridge stickers!
      const titleArtUrl = `${LIBRETRO_GBA_BASE}/Named_Titles/${encoded}.png`;
      const titleArtBlob = await fetchImageBlobIfOk(
        titleArtUrl,
        fetchFn,
        options.signal
      );

      return {
        gameCode: cleanCode,
        officialTitle,
        releaseName: primaryRelease,
        matchedCandidate: candidate,
        boxartUrl,
        boxartBlob,
        titleArtUrl: titleArtBlob ? titleArtUrl : null,
        titleArtBlob,
        source: "libretro-boxart",
      };
    }
  }

  // 2. Fallback: try Named_Titles directly if box art is missing
  for (const candidate of candidates.slice(0, 2)) {
    if (options.signal?.aborted) {
      throw new DOMException("Boxart lookup aborted", "AbortError");
    }
    const encoded = encodeURIComponent(candidate);
    const titleArtUrl = `${LIBRETRO_GBA_BASE}/Named_Titles/${encoded}.png`;
    const titleArtBlob = await fetchImageBlobIfOk(
      titleArtUrl,
      fetchFn,
      options.signal
    );
    if (titleArtBlob) {
      return {
        gameCode: cleanCode,
        officialTitle,
        releaseName: primaryRelease,
        matchedCandidate: candidate,
        boxartUrl: titleArtUrl,
        boxartBlob: titleArtBlob,
        titleArtUrl,
        titleArtBlob,
        source: "libretro-title",
      };
    }
  }

  return {
    gameCode: cleanCode,
    officialTitle,
    releaseName: primaryRelease,
    matchedCandidate: null,
    boxartUrl: null,
    boxartBlob: null,
    titleArtUrl: null,
    titleArtBlob: null,
    source: "none",
  };
}
