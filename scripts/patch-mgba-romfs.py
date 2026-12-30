#!/usr/bin/env python3
"""
Patches official mGBA 0.11.0 for clean standalone Nintendo 3DS CIA execution:
  1. Defaults top-screen scaling to 3:2 Aspect-Ratio Fit (SM_AF_TOP) instead of
     small 1:1 pixel-accurate borders.
  2. Maps New 3DS ZR to hold-to-fast-forward (mGUI_INPUT_FAST_FORWARD_HELD).
  3. Shows a subtle low-glare control hint on the dark bottom screen while
     playing on the top screen, and lets tapping the bottom screen cleanly open
     the Save State / Settings / Exit menu on finger release.
  4. Strips both CR and LF cleanly in mGUIGetRom() when reading romfs:/filename.
"""

from pathlib import Path
import sys


def replace_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise ValueError(f"Expected 1 occurrence of '{label}', found {count}")
    return text.replace(old, new, 1)


def patch_main_c(path: Path) -> None:
    src = path.read_text(encoding="utf-8")

    # 1. Default screenMode to Aspect-Ratio Fit on Top Screen (3:2 full height)
    src = replace_once(
        src,
        "} screenMode = SM_PA_TOP;",
        "} screenMode = SM_AF_TOP;",
        "default screenMode global",
    )
    src = replace_once(
        src,
        '.title = "Screen mode",\n'
        '\t\t\t\t.data = GUI_V_S("screenMode"),\n'
        "\t\t\t\t.submenu = 0,\n"
        "\t\t\t\t.state = SM_PA_TOP,",
        '.title = "Screen mode",\n'
        '\t\t\t\t.data = GUI_V_S("screenMode"),\n'
        "\t\t\t\t.submenu = 0,\n"
        "\t\t\t\t.state = SM_AF_TOP,",
        "default screenMode configExtra state",
    )

    # 2. Subtle bottom-screen hint while playing on top screen
    src = replace_once(
        src,
        "\t_drawTex(runner->core, faded, interframeBlending);\n}",
        "\t_drawTex(runner->core, faded, interframeBlending);\n"
        "\tif (!faded && screenMode >= SM_PA_TOP && runner->params.font) {\n"
        "\t\t_guiPrepare();\n"
        '\t\tGUIFontPrint(runner->params.font, 160, 110, GUI_ALIGN_HCENTER, 0xFF969696, "Tap screen or press X: Menu & Saves");\n'
        '\t\tGUIFontPrint(runner->params.font, 160, 134, GUI_ALIGN_HCENTER, 0xFF606060, "Y: Screen Size  |  ZR: Fast Forward");\n'
        "\t\t_guiFinish();\n"
        "\t}\n"
        "}",
        "_drawFrame bottom screen hint",
    )

    # 3. Map New 3DS ZR to hold Fast Forward out of the box
    src = replace_once(
        src,
        "\t_map3DSKey(&runner.params.keyMap, KEY_CSTICK_DOWN, mGUI_INPUT_DECREASE_BRIGHTNESS);",
        "\t_map3DSKey(&runner.params.keyMap, KEY_CSTICK_DOWN, mGUI_INPUT_DECREASE_BRIGHTNESS);\n"
        "\t_map3DSKey(&runner.params.keyMap, KEY_ZR, mGUI_INPUT_FAST_FORWARD_HELD);",
        "map KEY_ZR fast-forward",
    )

    path.write_text(src, encoding="utf-8")


def patch_gui_runner_c(path: Path) -> None:
    src = path.read_text(encoding="utf-8")

    # 1. Open pause / save-state menu cleanly on bottom-screen tap release
    src = replace_once(
        src,
        "\t\tint frame = 0;\n"
        "\t\twhile (running) {\n"
        "\t\t\tif (runner->running) {\n"
        "\t\t\t\trunning = runner->running(runner);\n"
        "\t\t\t\tif (!running) {\n"
        "\t\t\t\t\tbreak;\n"
        "\t\t\t\t}\n"
        "\t\t\t}\n"
        "\t\t\tuint32_t guiKeys;\n"
        "\t\t\tuint32_t heldKeys;\n"
        "\t\t\tGUIPollInput(&runner->params, &guiKeys, &heldKeys);\n"
        "\t\t\tif (guiKeys & (1 << GUI_INPUT_CANCEL)) {\n"
        "\t\t\t\tbreak;\n"
        "\t\t\t}",
        "\t\tint frame = 0;\n"
        "\t\tbool touchReady = false;\n"
        "\t\tbool touchWasDown = false;\n"
        "\t\twhile (running) {\n"
        "\t\t\tif (runner->running) {\n"
        "\t\t\t\trunning = runner->running(runner);\n"
        "\t\t\t\tif (!running) {\n"
        "\t\t\t\t\tbreak;\n"
        "\t\t\t\t}\n"
        "\t\t\t}\n"
        "\t\t\tuint32_t guiKeys;\n"
        "\t\t\tuint32_t heldKeys;\n"
        "\t\t\tGUIPollInput(&runner->params, &guiKeys, &heldKeys);\n"
        "\t\t\tif (guiKeys & (1 << GUI_INPUT_CANCEL)) {\n"
        "\t\t\t\tbreak;\n"
        "\t\t\t}\n"
        "\t\t\tif (runner->params.pollCursor) {\n"
        "\t\t\t\tunsigned cx = 0;\n"
        "\t\t\t\tunsigned cy = 0;\n"
        "\t\t\t\tbool touchDown = runner->params.pollCursor(&cx, &cy) == GUI_CURSOR_DOWN;\n"
        "\t\t\t\tif (!touchDown) {\n"
        "\t\t\t\t\tif (touchWasDown) {\n"
        "\t\t\t\t\t\tbreak;\n"
        "\t\t\t\t\t}\n"
        "\t\t\t\t\ttouchReady = true;\n"
        "\t\t\t\t\ttouchWasDown = false;\n"
        "\t\t\t\t} else if (touchReady) {\n"
        "\t\t\t\t\ttouchWasDown = true;\n"
        "\t\t\t\t}\n"
        "\t\t\t}",
        "touch-to-open-menu in mGUIRun",
    )

    # 2. Safe CR/LF trimming + explicit NUL termination in mGUIGetRom()
    src = replace_once(
        src,
        "\tsize_t len = strlen(out);\n"
        "\tssize_t size = read(fd, out + len, outLength - len);\n"
        "\tif (size > 0 && out[len + size - 1] == '\\n') {\n"
        "\t\tout[len + size - 1] = '\\0';\n"
        "\t}",
        "\tsize_t len = strlen(out);\n"
        "\tssize_t size = read(fd, out + len, outLength - len - 1);\n"
        "\tif (size > 0) {\n"
        "\t\tout[len + size] = '\\0';\n"
        "\t\twhile (size > 0 && (out[len + size - 1] == '\\n' || out[len + size - 1] == '\\r')) {\n"
        "\t\t\tout[len + size - 1] = '\\0';\n"
        "\t\t\t--size;\n"
        "\t\t}\n"
        "\t}",
        "mGUIGetRom CR/LF trim",
    )

    path.write_text(src, encoding="utf-8")


def main() -> None:
    if len(sys.argv) != 2:
        print("Usage: patch-mgba-romfs.py <path/to/mgba-repo>", file=sys.stderr)
        sys.exit(1)

    root = Path(sys.argv[1])
    patch_main_c(root / "src" / "platform" / "3ds" / "main.c")
    patch_gui_runner_c(root / "src" / "feature" / "gui" / "gui-runner.c")
    print("[patch-mgba-romfs] Patched mGBA 0.11.0 3DS standalone UX successfully.")


if __name__ == "__main__":
    main()
