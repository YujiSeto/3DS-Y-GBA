import { describe, expect, it } from "vitest";
import {
  buildBoxartCandidates,
  lookupGbaMetadataAndBoxart,
  normalizeOfficialTitle,
  sanitizeLibretroName,
} from "@/lib/boxart/lookup";

describe("Client-Side GBA Boxart & Official Title Lookup", () => {
  it("sanitizes Libretro forbidden characters into underscores", () => {
    expect(
      sanitizeLibretroName(
        "Legend of Zelda, The - A Link to the Past & Four Swords (USA)"
      )
    ).toBe("Legend of Zelda, The - A Link to the Past _ Four Swords (USA)");
    expect(sanitizeLibretroName('Game: "Hero" / Quest?')).toBe(
      "Game_ _Hero_ _ Quest_"
    );
  });

  it("normalizes trailing ', The' for clean 3DS HOME Menu display", () => {
    expect(
      normalizeOfficialTitle("Legend of Zelda, The: The Minish Cap")
    ).toBe("The Legend of Zelda: The Minish Cap");
    expect(normalizeOfficialTitle("Sims, The")).toBe("The Sims");
    expect(normalizeOfficialTitle("Metroid: Zero Mission")).toBe(
      "Metroid: Zero Mission"
    );
  });

  it("builds deduplicated candidate list with region fallbacks", () => {
    const candidates = buildBoxartCandidates([
      "Metroid - Zero Mission (USA) (Rev 1)",
    ]);
    expect(candidates[0]).toBe("Metroid - Zero Mission (USA) (Rev 1)");
    expect(candidates).toContain("Metroid - Zero Mission (USA)");
    expect(candidates).toContain("Metroid - Zero Mission (USA, Australia)");
    expect(candidates).toContain("Metroid - Zero Mission (USA, Europe)");
  });

  it("resolves official title, boxart, and transparent logo via mocked GameDB-GBA + Libretro fetch", async () => {
    const fakePngBytes = new Uint8Array(512);
    fakePngBytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const fakePngBlob = new Blob([fakePngBytes], {
      type: "image/png",
    });

    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/BMXE/title.txt")) {
        return new Response("Metroid: Zero Mission\n", { status: 200 });
      }
      if (url.endsWith("/BMXE/release_name.txt")) {
        return new Response("Metroid - Zero Mission (USA)\n", { status: 200 });
      }
      if (
        url.endsWith(
          "/Named_Boxarts/Metroid%20-%20Zero%20Mission%20(USA%2C%20Australia).png"
        ) ||
        url.endsWith(
          "/Named_Logos/Metroid%20-%20Zero%20Mission%20(USA).png"
        )
      ) {
        return new Response(fakePngBlob, {
          status: 200,
          headers: { "content-type": "image/png" },
        });
      }
      return new Response("Not Found", { status: 404 });
    };

    const result = await lookupGbaMetadataAndBoxart({
      gameCode: "bmxe",
      fetchFn: mockFetch,
    });

    expect(result.gameCode).toBe("BMXE");
    expect(result.officialTitle).toBe("Metroid: Zero Mission");
    expect(result.releaseName).toBe("Metroid - Zero Mission (USA)");
    expect(result.matchedCandidate).toBe(
      "Metroid - Zero Mission (USA, Australia)"
    );
    expect(result.source).toBe("libretro-boxart");
    expect(result.boxartBlob).not.toBeNull();
    expect(result.logoArtBlob).not.toBeNull();
  });

  it("transparently resolves Git symlinks returned as text/plain by raw.githubusercontent.com", async () => {
    const fakePngBytes = new Uint8Array(512);
    fakePngBytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const fakePngBlob = new Blob([fakePngBytes], { type: "image/png" });

    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/BZME/title.txt")) {
        return new Response("Legend of Zelda, The: The Minish Cap\n", {
          status: 200,
        });
      }
      if (url.endsWith("/BZME/release_name.txt")) {
        return new Response("Legend of Zelda, The - The Minish Cap (USA)\n", {
          status: 200,
        });
      }
      if (
        url.endsWith(
          "/Named_Logos/Legend%20of%20Zelda%2C%20The%20-%20The%20Minish%20Cap%20(USA).png"
        )
      ) {
        return new Response(
          "Legend of Zelda, The - The Minish Cap (Europe) (En,Fr,De,Es,It).png",
          {
            status: 200,
            headers: { "content-type": "text/plain; charset=utf-8" },
          }
        );
      }
      if (
        url.endsWith(
          "/Named_Logos/Legend%20of%20Zelda%2C%20The%20-%20The%20Minish%20Cap%20(Europe)%20(En%2CFr%2CDe%2CEs%2CIt).png"
        ) ||
        url.endsWith(
          "/Named_Boxarts/Legend%20of%20Zelda%2C%20The%20-%20The%20Minish%20Cap%20(USA).png"
        )
      ) {
        return new Response(fakePngBlob, {
          status: 200,
          headers: { "content-type": "image/png" },
        });
      }
      return new Response("Not Found", { status: 404 });
    };

    const result = await lookupGbaMetadataAndBoxart({
      gameCode: "BZME",
      fetchFn: mockFetch,
    });

    expect(result.officialTitle).toBe("The Legend of Zelda: The Minish Cap");
    expect(result.boxartBlob).not.toBeNull();
    expect(result.logoArtBlob).not.toBeNull();
    expect(result.logoArtUrl).toContain(
      "Europe)%20(En%2CFr%2CDe%2CEs%2CIt).png"
    );
  });

  it("gracefully returns source=none when game code is homebrew/unlisted", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response("Not Found", { status: 404 });

    const result = await lookupGbaMetadataAndBoxart({
      gameCode: "ASDE",
      fetchFn: mockFetch,
    });

    expect(result.officialTitle).toBeNull();
    expect(result.boxartBlob).toBeNull();
    expect(result.source).toBe("none");
  });
});
