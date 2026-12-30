import { describe, expect, it } from "vitest";
import {
  chooseBalancedTwoLineSplit,
  layoutGbaTitle,
} from "@/lib/imaging/bannerTypography";
import {
  compose3dsIcons,
  trimArtworkForFullBleedIcon,
} from "@/lib/imaging/composer";

const monoMeasure = (segment: string, fontSize: number) =>
  segment.length * fontSize * 0.62;

describe("GBA Floating Title Layout & Full-Cover Borderless Icon", () => {
  it("keeps short titles on a single refined line", () => {
    const res = layoutGbaTitle("Mother 3", 226, monoMeasure);
    expect(res.lines).toEqual(["MOTHER 3"]);
    expect(res.fontSize).toBeGreaterThanOrEqual(17);
    expect(res.fontSize).toBeLessThanOrEqual(19.5);
    expect(res.scaleX).toBe(1);
  });

  it("splits medium hyphenated/colon titles naturally without dropping words", () => {
    const beyblade = layoutGbaTitle("Beyblade G-Revolution", 226, monoMeasure);
    expect(beyblade.lines.join(" ")).toBe("BEYBLADE G-REVOLUTION");
    expect(beyblade.lines).toEqual(["BEYBLADE", "G-REVOLUTION"]);

    const pokemon = layoutGbaTitle("Pokemon: Emerald Version", 226, monoMeasure);
    expect(pokemon.lines).toEqual(["POKEMON:", "EMERALD VERSION"]);
  });

  it("fits very long multi-word titles cleanly across 2 balanced lines with zero dropped words", () => {
    const zelda = layoutGbaTitle(
      "The Legend of Zelda: The Minish Cap",
      226,
      monoMeasure
    );
    expect(zelda.lines).toEqual(["THE LEGEND OF ZELDA:", "THE MINISH CAP"]);
    expect(zelda.fontSize).toBeGreaterThanOrEqual(12);
    expect(zelda.scaleX).toBe(1);

    const dbz = layoutGbaTitle(
      "Dragon Ball Z: The Legacy of Goku II",
      226,
      monoMeasure
    );
    expect(dbz.lines.join(" ")).toBe("DRAGON BALL Z: THE LEGACY OF GOKU II");
    expect(dbz.lines).toEqual(["DRAGON BALL Z:", "THE LEGACY OF GOKU II"]);
  });

  it("prefers symmetric split when no punctuation separator exists", () => {
    const split = chooseBalancedTwoLineSplit(
      "SUPER MARIO ADVANCE 4 SUPER MARIO BROS 3",
      (s) => s.length * 10
    );
    expect(split).not.toBeNull();
    expect(split!.join(" ")).toBe("SUPER MARIO ADVANCE 4 SUPER MARIO BROS 3");
    expect(Math.abs(split![0].length - split![1].length)).toBeLessThanOrEqual(5);
  });

  it("trims transparent and scanner borders so full-cover 48x48 icons have zero outer border", () => {
    const w = 100;
    const h = 100;
    const data = new Uint8ClampedArray(w * h * 4);
    // Outer 5px transparent margin, next 4px flat white scanner border, inner vibrant green cover
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (x < 5 || x >= 95 || y < 5 || y >= 95) {
          data[i] = 0;
          data[i + 1] = 0;
          data[i + 2] = 0;
          data[i + 3] = 0;
        } else if (x < 9 || x >= 91 || y < 9 || y >= 91) {
          data[i] = 250;
          data[i + 1] = 250;
          data[i + 2] = 250;
          data[i + 3] = 255;
        } else {
          data[i] = 20;
          data[i + 1] = 190;
          data[i + 2] = 95;
          data[i + 3] = 255;
        }
      }
    }

    const trimmed = trimArtworkForFullBleedIcon({ width: w, height: h, data });
    expect(trimmed.width).toBeLessThan(86);
    expect(trimmed.height).toBeLessThan(86);

    const { icon48 } = compose3dsIcons({
      title: "Emerald",
      gameCode: "BPEE",
      preset: "full-bleed",
      themeId: "auto-cover",
      scaling: "smooth",
      backgroundHex: "#10131C",
      customArtwork: { width: w, height: h, data },
    });

    // Corner pixel (0, 0) and (47, 47) must be pure cover green — zero white or dark border!
    expect(icon48.data[0]).toBeLessThan(40);
    expect(icon48.data[1]).toBeGreaterThan(170);
    expect(icon48.data[2]).toBeGreaterThan(75);

    const lastIdx = (47 * 48 + 47) * 4;
    expect(icon48.data[lastIdx]).toBeLessThan(40);
    expect(icon48.data[lastIdx + 1]).toBeGreaterThan(170);
  });
});
