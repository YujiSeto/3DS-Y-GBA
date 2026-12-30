import { describe, expect, it } from "vitest";
import {
  chooseBalancedTwoLineSplit,
  layoutGbaTitle,
} from "@/lib/imaging/bannerTypography";

const monoMeasure = (segment: string, fontSize: number) =>
  segment.length * fontSize * 0.62;

describe("GBA Floating Title Layout & Balanced Line Wrapping", () => {
  it("keeps short titles on a single large line", () => {
    const res = layoutGbaTitle("Mother 3", 236, monoMeasure);
    expect(res.lines).toEqual(["MOTHER 3"]);
    expect(res.fontSize).toBeGreaterThanOrEqual(22);
    expect(res.scaleX).toBe(1);
  });

  it("splits medium hyphenated/colon titles naturally without dropping words", () => {
    const beyblade = layoutGbaTitle("Beyblade G-Revolution", 236, monoMeasure);
    expect(beyblade.lines.join(" ")).toBe("BEYBLADE G-REVOLUTION");
    expect(beyblade.lines.length).toBe(2);
    expect(beyblade.lines).toEqual(["BEYBLADE", "G-REVOLUTION"]);

    const pokemon = layoutGbaTitle("Pokemon: Emerald Version", 236, monoMeasure);
    expect(pokemon.lines).toEqual(["POKEMON:", "EMERALD VERSION"]);
  });

  it("fits very long multi-word titles cleanly across 2 balanced lines with zero dropped words", () => {
    const zelda = layoutGbaTitle(
      "The Legend of Zelda: The Minish Cap",
      236,
      monoMeasure
    );
    expect(zelda.lines).toEqual(["THE LEGEND OF ZELDA:", "THE MINISH CAP"]);
    expect(zelda.fontSize).toBeGreaterThanOrEqual(14);
    expect(zelda.scaleX).toBe(1);

    const dbz = layoutGbaTitle(
      "Dragon Ball Z: The Legacy of Goku II",
      236,
      monoMeasure
    );
    expect(dbz.lines.join(" ")).toBe("DRAGON BALL Z: THE LEGACY OF GOKU II");
    expect(dbz.lines.length).toBe(2);
    expect(dbz.lines[0]).toBe("DRAGON BALL Z:");
    expect(dbz.lines[1]).toBe("THE LEGACY OF GOKU II");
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
});
