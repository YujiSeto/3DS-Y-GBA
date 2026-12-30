#!/usr/bin/env python3
"""
Patches official mGBA 0.11.0 for clean standalone Nintendo 3DS CIA execution
with a minimalist, single-layer Nintendo Virtual Console touch companion UI
matching the 3DS Y GBA gpSP experience:

  1. Defaults top-screen scaling to 3:2 Aspect-Ratio Fit (SM_AF_TOP), and
     cycles Y cleanly across Top-Screen sizes (Fit 3:2 -> Full -> 1:1 Pixel).
  2. Maps New 3DS ZR to hold-to-fast-forward (mGUI_INPUT_FAST_FORWARD_HELD).
  3. Live zero-pause bottom-screen companion deck:
       - Clean header with game title (from romfs:/title.txt) + Settings button
       - Instant Save / Load / Slot 1..3 switcher (with slot occupancy status)
       - Live Fast Forward toggle synced with ZR
       - Rock-solid manual Screen Off (uses gspLcdInit/GSPLCD_PowerOffBacklight,
         waits for finger release, wakes reliably on any touch without mis-taps)
       - Always-visible compact CONTROLS reference card (Standard A/B vs Comfort B/Y)
       - Live feedback toast bar
  4. Replaces mGBA's multi-level text pause menu with a sleek, minimalist
     Settings overlay (Touch + D-Pad/A/B):
       - Resume, Screen Size, Sharpness, Controls (A/B vs B/Y), Reset, Exit
  5. Strips both CR and LF cleanly in mGUIGetRom() when reading romfs:/filename.
"""

from pathlib import Path
import sys


VC_MGBA_EARLY_DECLS = r"""
/* ---- 3DS Y GBA: Early state shared with _initGpu / _cleanup / _drawFrame ---- */
static C3D_Tex vcWhiteTex;
static bool vcWhiteReady = false;
static bool vcHasLcd = false;
static void vcDrawLiveHud(struct GUIFont* font);
static void vcCycleScreenSize(struct mGUIRunner* runner);
static const char* vcScreenModeLabel(void);
static void vcSetToast(const char* msg, bool ok);
"""

VC_MGBA_HELPERS = r"""
/* ---- 3DS Y GBA: Minimalist Virtual Console Companion UI for mGBA ---- */
#include <stdio.h>
#include <mgba-util/vfs.h>

#define VC_ABGR(r, g, b, a) \
	(((u32)(a) << 24) | ((u32)(b) << 16) | ((u32)(g) << 8) | (u32)(r))

static bool vcBottomOff = false;
static bool vcSleepPending = false;
static bool vcWakeWaitRelease = false;

static char vcTitle[96] = "GBA Game";
static char vcToast[64] = "";
static bool vcToastOk = true;
static int  vcToastFrames = 0;

static int  vcSlot = 1;               /* Active quick-save slot: 1..3 */
static bool vcSlotExists[4] = { 0 };  /* Cached occupancy for slots 1..3 */
static int  vcLivePressed = -1;
static bool vcFfActive = false;
static bool vcComfortLayout = false;  /* false: Standard (A/B), true: Comfort (B/Y) */

static const struct { int x, y, w, h; } vcLiveBoxes[6] = {
	{  12,  42, 106, 50 }, /* 0: Save State (live) */
	{ 124,  42, 106, 50 }, /* 1: Load State (live) */
	{ 236,  42,  72, 50 }, /* 2: Save Slot 1..3 (live) */
	{  12, 100, 166, 42 }, /* 3: Fast Forward toggle (live) */
	{ 184, 100, 124, 42 }, /* 4: Screen Off (manual sleep) */
	{ 238,   6,  72, 24 }, /* 5: Settings (opens minimalist pause overlay) */
};

static void vcFillRect(int x, int y, int w, int h, u32 abgr) {
	if (!vcWhiteReady || w <= 0 || h <= 0) {
		return;
	}
	ctrActivateTexture(&vcWhiteTex);
	ctrAddRectEx(abgr, x, y, w, h, 0, 0, 8, 8, 0);
}

static void vcDrawCard(int x, int y, int w, int h, u32 fill, u32 border) {
	if (w < 4 || h < 4) {
		vcFillRect(x, y, w, h, fill);
		return;
	}
	/* Clean beveled rounded-feel card with exact 24-bit colors */
	vcFillRect(x + 1, y + 1, w - 2, h - 2, fill);
	vcFillRect(x + 2, y, w - 4, 1, border);
	vcFillRect(x + 2, y + h - 1, w - 4, 1, border);
	vcFillRect(x, y + 2, 1, h - 4, border);
	vcFillRect(x + w - 1, y + 2, 1, h - 4, border);
	vcFillRect(x + 1, y + 1, 1, 1, border);
	vcFillRect(x + w - 2, y + 1, 1, 1, border);
	vcFillRect(x + 1, y + h - 2, 1, 1, border);
	vcFillRect(x + w - 2, y + h - 2, 1, 1, border);
}

static void vcTruncateText(struct GUIFont* font, const char* src, char* dst, size_t dstSize, unsigned maxW) {
	if (!dstSize) {
		return;
	}
	if (!src || !src[0]) {
		dst[0] = '\0';
		return;
	}
	snprintf(dst, dstSize, "%s", src);
	if (GUIFontSpanWidth(font, dst) <= maxW) {
		return;
	}
	size_t len = strlen(dst);
	while (len > 1) {
		--len;
		dst[len] = '\0';
		char tmp[112];
		snprintf(tmp, sizeof(tmp), "%s...", dst);
		if (GUIFontSpanWidth(font, tmp) <= maxW) {
			snprintf(dst, dstSize, "%s", tmp);
			return;
		}
	}
}

static void vcSetToast(const char* msg, bool ok) {
	snprintf(vcToast, sizeof(vcToast), "%s", msg ? msg : "");
	vcToastOk = ok;
	vcToastFrames = (msg && msg[0]) ? 130 : 0;
}

static void vcBottomWake(void) {
	if (vcBottomOff) {
		if (vcHasLcd) {
			GSPLCD_PowerOnBacklight(GSPLCD_SCREEN_BOTTOM);
		}
		vcBottomOff = false;
	}
	vcSleepPending = false;
}

static void vcBottomSleep(void) {
	if (!vcBottomOff) {
		if (vcHasLcd) {
			GSPLCD_PowerOffBacklight(GSPLCD_SCREEN_BOTTOM);
		}
		vcBottomOff = true;
	}
	vcSleepPending = false;
}

static void vcRefreshSlotStatus(struct mCore* core) {
	int s;
	for (s = 1; s <= 3; ++s) {
		vcSlotExists[s] = false;
		if (!core) {
			continue;
		}
		struct VFile* vf = mCoreGetState(core, s, false);
		if (vf) {
			vcSlotExists[s] = true;
			vf->close(vf);
		}
	}
}

static void vcApplyControls(struct mGUIRunner* runner, bool comfort) {
	vcComfortLayout = comfort;
	if (!runner || !runner->core) {
		return;
	}
	mInputUnbindKey(&runner->core->inputMap, _3DS_INPUT, GBA_KEY_A);
	mInputUnbindKey(&runner->core->inputMap, _3DS_INPUT, GBA_KEY_B);
	if (comfort) {
		_map3DSKey(&runner->core->inputMap, KEY_B, GBA_KEY_A);
		_map3DSKey(&runner->core->inputMap, KEY_Y, GBA_KEY_B);
	} else {
		_map3DSKey(&runner->core->inputMap, KEY_A, GBA_KEY_A);
		_map3DSKey(&runner->core->inputMap, KEY_B, GBA_KEY_B);
	}
	/* In Comfort (B/Y) mode, keep Y free from Screen Size switching */
	mInputUnbindKey(&runner->params.keyMap, _3DS_INPUT, mGUI_INPUT_SCREEN_MODE);
	if (!comfort) {
		_map3DSKey(&runner->params.keyMap, KEY_Y, mGUI_INPUT_SCREEN_MODE);
	}
}

static void vcLoadDisplayTitle(void) {
	vcTitle[0] = '\0';
	FILE* f = fopen("romfs:/title.txt", "r");
	if (f) {
		if (fgets(vcTitle, sizeof(vcTitle), f)) {
			vcTitle[strcspn(vcTitle, "\r\n")] = '\0';
		}
		fclose(f);
	}
	if (!vcTitle[0]) {
		snprintf(vcTitle, sizeof(vcTitle), "GBA Game");
	}
}

void vcMgbaInitSession(struct mGUIRunner* runner) {
	vcLoadDisplayTitle();
	vcBottomWake();
	vcWakeWaitRelease = false;
	vcLivePressed = -1;
	vcFfActive = false;
	vcToastFrames = 0;
	vcToast[0] = '\0';

	if (screenMode < SM_PA_TOP) {
		screenMode = SM_AF_TOP;
	}

	int comfort = 0;
	if (runner && mCoreConfigGetIntValue(&runner->config, "vcComfort", &comfort)) {
		vcComfortLayout = comfort != 0;
	} else {
		vcComfortLayout = false;
	}
	vcApplyControls(runner, vcComfortLayout);
	vcRefreshSlotStatus(runner ? runner->core : NULL);
}

void vcMgbaSetFastForwardState(bool active) {
	vcFfActive = active;
}

static int vcHitLiveBox(int px, int py) {
	int i;
	for (i = 0; i < 6; ++i) {
		if (px >= vcLiveBoxes[i].x && px <= vcLiveBoxes[i].x + vcLiveBoxes[i].w &&
		    py >= vcLiveBoxes[i].y && py <= vcLiveBoxes[i].y + vcLiveBoxes[i].h) {
			return i;
		}
	}
	return -1;
}

bool vcMgbaProcessLiveTouch(struct mGUIRunner* runner, bool* fastForwardToggle) {
	if (vcToastFrames > 0) {
		--vcToastFrames;
	}
	if (screenMode < SM_PA_TOP) {
		return false;
	}

	u32 kHeld = hidKeysHeld();
	bool touchDown = (kHeld & KEY_TOUCH) != 0;

	/* 1. Rock-solid Screen Off wake: any touch wakes immediately and is consumed until lift */
	if (vcBottomOff) {
		if (touchDown) {
			vcBottomWake();
			vcWakeWaitRelease = true;
			vcLivePressed = -1;
		}
		return false;
	}
	if (vcWakeWaitRelease) {
		if (!touchDown) {
			vcWakeWaitRelease = false;
		}
		return false;
	}

	/* 2. Turn LCD off cleanly once finger is released after tapping Screen Off */
	if (vcSleepPending) {
		if (!touchDown) {
			vcBottomSleep();
		}
		return false;
	}

	/* 3. Crisp press/release live touch deck */
	if (touchDown) {
		touchPosition pos;
		hidTouchRead(&pos);
		if (vcLivePressed < 0) {
			vcLivePressed = vcHitLiveBox(pos.px, pos.py);
		}
		return false;
	}

	if (vcLivePressed >= 0) {
		int idx = vcLivePressed;
		vcLivePressed = -1;
		char msg[48];

		switch (idx) {
		case 0: { /* Live Quick Save */
			bool ok = mCoreSaveState(runner->core, vcSlot,
				SAVESTATE_SCREENSHOT | SAVESTATE_SAVEDATA | SAVESTATE_RTC | SAVESTATE_METADATA);
			if (ok) {
				vcSlotExists[vcSlot] = true;
				snprintf(msg, sizeof(msg), "Saved to Slot %d!", vcSlot);
				vcSetToast(msg, true);
			} else {
				vcSetToast("Could not save state", false);
			}
			return false;
		}
		case 1: { /* Live Quick Load */
			if (!vcSlotExists[vcSlot]) {
				snprintf(msg, sizeof(msg), "Slot %d is empty", vcSlot);
				vcSetToast(msg, false);
			} else if (mCoreLoadState(runner->core, vcSlot, SAVESTATE_SCREENSHOT | SAVESTATE_RTC)) {
				snprintf(msg, sizeof(msg), "Loaded Slot %d!", vcSlot);
				vcSetToast(msg, true);
			} else {
				vcSetToast("Could not load state", false);
			}
			return false;
		}
		case 2: /* Cycle Save Slot 1 -> 2 -> 3 */
			vcSlot = (vcSlot % 3) + 1;
			snprintf(msg, sizeof(msg), "Selected Slot %d", vcSlot);
			vcSetToast(msg, true);
			return false;

		case 3: /* Live Fast Forward toggle (no pause!) */
			*fastForwardToggle = !(*fastForwardToggle);
			vcFfActive = *fastForwardToggle;
			vcSetToast(*fastForwardToggle ? "Fast Forward ON" : "Fast Forward OFF (1x)", true);
			return false;

		case 4: /* Arm manual Screen Off */
			vcSleepPending = true;
			return false;

		case 5: /* Open minimalist Settings overlay */
			return true;

		default:
			return false;
		}
	}

	return false;
}

static void vcDrawLiveHud(struct GUIFont* font) {
	if (!font || vcBottomOff) {
		return;
	}

	const u32 cBg      = VC_ABGR(0x0B, 0x0E, 0x17, 0xFF);
	const u32 cHeader  = VC_ABGR(0x10, 0x14, 0x22, 0xFF);
	const u32 cCard    = VC_ABGR(0x14, 0x1A, 0x28, 0xFF);
	const u32 cPress   = VC_ABGR(0x21, 0x2C, 0x44, 0xFF);
	const u32 cActive  = VC_ABGR(0x10, 0x2D, 0x3E, 0xFF);
	const u32 cPanel   = VC_ABGR(0x10, 0x14, 0x20, 0xFF);
	const u32 cBorder  = VC_ABGR(0x26, 0x32, 0x4C, 0xFF);
	const u32 cDivider = VC_ABGR(0x1C, 0x24, 0x38, 0xFF);
	const u32 cIndigo  = VC_ABGR(0x63, 0x66, 0xF1, 0xFF);
	const u32 cCyan    = VC_ABGR(0x22, 0xD3, 0xEE, 0xFF);
	const u32 cGreen   = VC_ABGR(0x34, 0xD3, 0x99, 0xFF);
	const u32 cAmber   = VC_ABGR(0xFB, 0xBF, 0x24, 0xFF);
	const u32 cText    = VC_ABGR(0xF1, 0xF5, 0xF9, 0xFF);
	const u32 cDim     = VC_ABGR(0x94, 0xA3, 0xB8, 0xFF);
	const u32 cMuted   = VC_ABGR(0x64, 0x74, 0x8B, 0xFF);
	const u32 cEmpty   = VC_ABGR(0x47, 0x55, 0x69, 0xFF);

	bool hasState = vcSlotExists[vcSlot];
	char titleBuf[96];
	char subBuf[32];

	/* Studio dark canvas + top accent line */
	vcFillRect(0, 0, 320, 240, cBg);
	vcFillRect(0, 0, 320, 35, cHeader);
	vcFillRect(0, 0, 320, 2, vcFfActive ? cCyan : cIndigo);
	vcFillRect(0, 35, 320, 1, cDivider);

	/* Header: Game Title + Settings pill */
	vcTruncateText(font, vcTitle, titleBuf, sizeof(titleBuf), 216);
	GUIFontPrint(font, 12, 24, GUI_ALIGN_LEFT, cText, titleBuf);

	vcDrawCard(vcLiveBoxes[5].x, vcLiveBoxes[5].y, vcLiveBoxes[5].w, vcLiveBoxes[5].h,
	           vcLivePressed == 5 ? cPress : VC_ABGR(0x1B, 0x23, 0x36, 0xFF),
	           vcLivePressed == 5 ? cCyan : cBorder);
	GUIFontPrint(font, vcLiveBoxes[5].x + vcLiveBoxes[5].w / 2, vcLiveBoxes[5].y + 18,
	             GUI_ALIGN_HCENTER, cText, "Settings");

	/* Row 1: Save | Load | Slot 1..3 */
	/* 0: Save */
	vcDrawCard(vcLiveBoxes[0].x, vcLiveBoxes[0].y, vcLiveBoxes[0].w, vcLiveBoxes[0].h,
	           vcLivePressed == 0 ? cPress : cCard,
	           vcLivePressed == 0 ? cIndigo : cBorder);
	vcFillRect(vcLiveBoxes[0].x + 8, vcLiveBoxes[0].y + 11, 3, 28, cIndigo);
	GUIFontPrint(font, vcLiveBoxes[0].x + 17, vcLiveBoxes[0].y + 22, GUI_ALIGN_LEFT, cText, "Save");
	snprintf(subBuf, sizeof(subBuf), "Slot %d", vcSlot);
	GUIFontPrint(font, vcLiveBoxes[0].x + 17, vcLiveBoxes[0].y + 41, GUI_ALIGN_LEFT, cDim, subBuf);

	/* 1: Load */
	vcDrawCard(vcLiveBoxes[1].x, vcLiveBoxes[1].y, vcLiveBoxes[1].w, vcLiveBoxes[1].h,
	           vcLivePressed == 1 ? cPress : cCard,
	           vcLivePressed == 1 ? cGreen : cBorder);
	vcFillRect(vcLiveBoxes[1].x + 8, vcLiveBoxes[1].y + 11, 3, 28, hasState ? cGreen : VC_ABGR(0x33, 0x3D, 0x52, 0xFF));
	GUIFontPrint(font, vcLiveBoxes[1].x + 17, vcLiveBoxes[1].y + 22, GUI_ALIGN_LEFT,
	             hasState ? cText : cEmpty, "Load");
	GUIFontPrint(font, vcLiveBoxes[1].x + 17, vcLiveBoxes[1].y + 41, GUI_ALIGN_LEFT,
	             hasState ? cGreen : cEmpty, hasState ? "Ready" : "Empty");

	/* 2: Slot switcher */
	vcDrawCard(vcLiveBoxes[2].x, vcLiveBoxes[2].y, vcLiveBoxes[2].w, vcLiveBoxes[2].h,
	           vcLivePressed == 2 ? cPress : cCard,
	           vcLivePressed == 2 ? cCyan : cBorder);
	snprintf(subBuf, sizeof(subBuf), "Slot %d", vcSlot);
	GUIFontPrint(font, vcLiveBoxes[2].x + vcLiveBoxes[2].w / 2, vcLiveBoxes[2].y + 22,
	             GUI_ALIGN_HCENTER, cCyan, subBuf);
	GUIFontPrint(font, vcLiveBoxes[2].x + vcLiveBoxes[2].w / 2, vcLiveBoxes[2].y + 41,
	             GUI_ALIGN_HCENTER, cDim, "Next");

	/* Row 2: Fast Forward | Screen Off */
	/* 3: Fast Forward */
	vcDrawCard(vcLiveBoxes[3].x, vcLiveBoxes[3].y, vcLiveBoxes[3].w, vcLiveBoxes[3].h,
	           vcFfActive ? cActive : (vcLivePressed == 3 ? cPress : cCard),
	           (vcFfActive || vcLivePressed == 3) ? cCyan : cBorder);
	vcFillRect(vcLiveBoxes[3].x + 8, vcLiveBoxes[3].y + 9, 3, 24, vcFfActive ? cCyan : cAmber);
	GUIFontPrint(font, vcLiveBoxes[3].x + 18, vcLiveBoxes[3].y + 27, GUI_ALIGN_LEFT,
	             vcFfActive ? cCyan : cText, vcFfActive ? "Fast ON >>" : "Fast Forward");

	/* 4: Screen Off */
	vcDrawCard(vcLiveBoxes[4].x, vcLiveBoxes[4].y, vcLiveBoxes[4].w, vcLiveBoxes[4].h,
	           vcLivePressed == 4 ? cPress : cCard,
	           vcLivePressed == 4 ? cAmber : cBorder);
	GUIFontPrint(font, vcLiveBoxes[4].x + vcLiveBoxes[4].w / 2, vcLiveBoxes[4].y + 27,
	             GUI_ALIGN_HCENTER, cDim, "Screen Off");

	/* Row 3: Always-visible Controls Reference Card */
	vcDrawCard(12, 150, 296, 62, cPanel, VC_ABGR(0x1D, 0x26, 0x3A, 0xFF));
	GUIFontPrint(font, 22, 168, GUI_ALIGN_LEFT, cIndigo, "CONTROLS");
	GUIFontPrint(font, 298, 168, GUI_ALIGN_RIGHT, cMuted,
	             vcComfortLayout ? "Comfort (B/Y)" : "Standard (A/B)");
	if (vcComfortLayout) {
		GUIFontPrint(font, 22, 187, GUI_ALIGN_LEFT, cText, "B=A   Y=B   L/R=L/R   ZR=Fast");
		GUIFontPrint(font, 22, 205, GUI_ALIGN_LEFT, cDim, "X = Settings    mGBA High-Accuracy");
	} else {
		GUIFontPrint(font, 22, 187, GUI_ALIGN_LEFT, cText, "A=A   B=B   L/R=L/R   ZR=Fast");
		GUIFontPrint(font, 22, 205, GUI_ALIGN_LEFT, cDim, "X = Settings   Y = Screen   mGBA");
	}

	/* Footer Live Feedback Toast */
	if (vcToastFrames > 0 && vcToast[0]) {
		GUIFontPrint(font, 160, 232, GUI_ALIGN_HCENTER, vcToastOk ? cGreen : cAmber, vcToast);
	} else {
		GUIFontPrint(font, 160, 232, GUI_ALIGN_HCENTER, cMuted, "Tap Screen Off to dim; tap to wake");
	}
}

static const char* vcScreenModeLabel(void) {
	switch (screenMode) {
	case SM_AF_TOP: return "Fit 3:2";
	case SM_SF_TOP: return "Full Screen";
	case SM_PA_TOP: return "1:1 Pixel";
	default:        return "Fit 3:2";
	}
}

static const char* vcFilterModeLabel(void) {
	switch (filterMode) {
	case FM_LINEAR_3x: return "UltraSharp";
	case FM_LINEAR_2x: return "Crisp";
	case FM_LINEAR_1x: return "Smooth";
	default:           return "UltraSharp";
	}
}

static void vcCycleScreenSize(struct mGUIRunner* runner) {
	if (screenMode == SM_AF_TOP) {
		screenMode = SM_SF_TOP;
	} else if (screenMode == SM_SF_TOP) {
		screenMode = SM_PA_TOP;
	} else {
		screenMode = SM_AF_TOP;
	}
	mCoreConfigSetUIntValue(&runner->config, "screenMode", screenMode);
	mCoreConfigSave(&runner->config);
}

static void vcCycleSharpness(struct mGUIRunner* runner) {
	if (filterMode == FM_LINEAR_3x) {
		filterMode = FM_LINEAR_2x;
	} else if (filterMode == FM_LINEAR_2x) {
		filterMode = FM_LINEAR_1x;
	} else {
		filterMode = FM_LINEAR_3x;
	}
	C3D_TexSetFilter(&upscaleBufferTex, GPU_LINEAR, GPU_LINEAR);
	mCoreConfigSetUIntValue(&runner->config, "filterMode", filterMode);
	mCoreConfigSave(&runner->config);
}

/* Minimalist Virtual Console Settings Overlay (Touch + D-Pad/A/B).
 * Returns: 0 = Resume, 1 = Reset Game, 2 = Exit to HOME Menu. */
int vcMgbaRunSettingsMenu(struct mGUIRunner* runner) {
	vcBottomWake();
	vcWakeWaitRelease = false;
	vcLivePressed = -1;

	const u32 cBg      = VC_ABGR(0x0B, 0x0E, 0x17, 0xFF);
	const u32 cHeader  = VC_ABGR(0x10, 0x14, 0x22, 0xFF);
	const u32 cCard    = VC_ABGR(0x14, 0x1A, 0x28, 0xFF);
	const u32 cSel     = VC_ABGR(0x1C, 0x26, 0x3D, 0xFF);
	const u32 cDanger  = VC_ABGR(0x2B, 0x14, 0x1E, 0xFF);
	const u32 cBorder  = VC_ABGR(0x26, 0x32, 0x4C, 0xFF);
	const u32 cIndigo  = VC_ABGR(0x63, 0x66, 0xF1, 0xFF);
	const u32 cCyan    = VC_ABGR(0x22, 0xD3, 0xEE, 0xFF);
	const u32 cGreen   = VC_ABGR(0x34, 0xD3, 0x99, 0xFF);
	const u32 cRose    = VC_ABGR(0xFB, 0x71, 0x85, 0xFF);
	const u32 cText    = VC_ABGR(0xF1, 0xF5, 0xF9, 0xFF);
	const u32 cMuted   = VC_ABGR(0x64, 0x74, 0x8B, 0xFF);

	int cursor = 0;
	int pressedRow = -2; /* -2 = none, -1 = Resume pill, 0..4 = settings rows */
	bool waitTouchRelease = true;

	while (aptMainLoop()) {
		hidScanInput();
		u32 kDown = hidKeysDown();
		u32 kHeld = hidKeysHeld();
		bool touchDown = (kHeld & KEY_TOUCH) != 0;

		if (kDown & (KEY_B | KEY_X)) {
			vcWakeWaitRelease = touchDown;
			return 0;
		}
		if (kDown & KEY_UP) {
			cursor = (cursor + 4) % 5;
		}
		if (kDown & KEY_DOWN) {
			cursor = (cursor + 1) % 5;
		}

		int activate = -2;
		if (kDown & (KEY_A | KEY_LEFT | KEY_RIGHT)) {
			if (cursor < 3 || (kDown & KEY_A)) {
				activate = cursor;
			}
		}

		if (waitTouchRelease) {
			if (!touchDown) {
				waitTouchRelease = false;
			}
		} else if (touchDown) {
			touchPosition pos;
			hidTouchRead(&pos);
			if (pressedRow == -2) {
				if (pos.px >= 234 && pos.px <= 308 && pos.py >= 6 && pos.py <= 30) {
					pressedRow = -1;
				} else if (pos.px >= 14 && pos.px <= 306 && pos.py >= 44 && pos.py <= 214) {
					int row = (pos.py - 44) / 34;
					if (row >= 0 && row < 5) {
						pressedRow = row;
						cursor = row;
					}
				}
			}
		} else if (pressedRow != -2) {
			activate = pressedRow;
			pressedRow = -2;
		}

		if (activate == -1) {
			return 0;
		} else if (activate == 0) {
			vcCycleScreenSize(runner);
		} else if (activate == 1) {
			vcCycleSharpness(runner);
		} else if (activate == 2) {
			vcApplyControls(runner, !vcComfortLayout);
			mCoreConfigSetIntValue(&runner->config, "vcComfort", vcComfortLayout ? 1 : 0);
			mCoreConfigSave(&runner->config);
		} else if (activate == 3) {
			vcSetToast("Game reset", true);
			return 1;
		} else if (activate == 4) {
			return 2;
		}

		/* Render paused faded game on top screen + minimalist Settings on bottom screen */
		_drawStart();
		_drawFrame(runner, true);
		_guiPrepare();

		struct GUIFont* font = runner->params.font;
		vcFillRect(0, 0, 320, 240, cBg);
		vcFillRect(0, 0, 320, 35, cHeader);
		vcFillRect(0, 0, 320, 2, cIndigo);
		vcFillRect(0, 35, 320, 1, VC_ABGR(0x1C, 0x24, 0x38, 0xFF));

		GUIFontPrint(font, 14, 24, GUI_ALIGN_LEFT, cText, "Settings");
		vcDrawCard(234, 6, 74, 24,
		           pressedRow == -1 ? VC_ABGR(0x10, 0x45, 0x38, 0xFF) : VC_ABGR(0x0E, 0x2E, 0x26, 0xFF),
		           cGreen);
		GUIFontPrint(font, 271, 24, GUI_ALIGN_HCENTER, cGreen, "Resume");

		const char* labels[5] = {
			"Screen Size",
			"Sharpness",
			"Controls",
			"Reset Game",
			"Exit to HOME",
		};
		const char* values[5] = {
			vcScreenModeLabel(),
			vcFilterModeLabel(),
			vcComfortLayout ? "Comfort (B/Y)" : "Standard (A/B)",
			"Restart",
			"Quit",
		};

		int i;
		for (i = 0; i < 5; ++i) {
			int ry = 44 + i * 34;
			bool isSelected = (cursor == i) || (pressedRow == i);
			bool isExit = (i == 4);
			u32 bg = isExit ? (isSelected ? VC_ABGR(0x3F, 0x18, 0x26, 0xFF) : cDanger)
			                : (isSelected ? cSel : cCard);
			u32 bd = isExit ? (isSelected ? cRose : VC_ABGR(0x55, 0x22, 0x34, 0xFF))
			                : (isSelected ? cCyan : cBorder);
			vcDrawCard(14, ry, 292, 29, bg, bd);
			GUIFontPrint(font, 26, ry + 21, GUI_ALIGN_LEFT, isExit ? cRose : cText, labels[i]);
			GUIFontPrint(font, 294, ry + 21, GUI_ALIGN_RIGHT,
			             isExit ? cRose : (i == 3 ? cMuted : cCyan), values[i]);
		}

		GUIFontPrint(font, 160, 232, GUI_ALIGN_HCENTER, cMuted,
		             "Tap option or use D-Pad + A   |   B: Resume");

		_guiFinish();
		_drawEnd();
	}

	return 2;
}
"""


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

    # 2. Declare vcWhiteTex / vcHasLcd / forward declarations before _initGpu()
    src = replace_once(
        src,
        "static bool core2;\n\nstatic bool _initGpu(void) {",
        "static bool core2;\n"
        + VC_MGBA_EARLY_DECLS
        + "\nstatic bool _initGpu(void) {",
        "declare early VC state before _initGpu",
    )

    # 3. Initialize 8x8 pure white texture in _initGpu() for crisp 24-bit companion cards
    src = replace_once(
        src,
        "\treturn ctrInitGpu();\n}",
        "\tif (C3D_TexInit(&vcWhiteTex, 8, 8, GPU_RGBA8)) {\n"
        "\t\tmemset(vcWhiteTex.data, 0xFF, 8 * 8 * 4);\n"
        "\t\tGSPGPU_FlushDataCache(vcWhiteTex.data, 8 * 8 * 4);\n"
        "\t\tC3D_TexSetFilter(&vcWhiteTex, GPU_NEAREST, GPU_NEAREST);\n"
        "\t\tvcWhiteReady = true;\n"
        "\t}\n"
        "\treturn ctrInitGpu();\n}",
        "init vcWhiteTex in _initGpu",
    )

    # 4. Clean up vcWhiteTex and always restore bottom LCD backlight in _cleanup()
    src = replace_once(
        src,
        "\tC3D_TexDelete(&outputTexture[1]);\n"
        "\tC3D_Fini();",
        "\tC3D_TexDelete(&outputTexture[1]);\n"
        "\tif (vcWhiteReady) {\n"
        "\t\tC3D_TexDelete(&vcWhiteTex);\n"
        "\t\tvcWhiteReady = false;\n"
        "\t}\n"
        "\tC3D_Fini();",
        "delete vcWhiteTex in _cleanup",
    )
    src = replace_once(
        src,
        "\tptmuExit();\n"
        "\tmcuHwcExit();\n}",
        "\tif (vcHasLcd) {\n"
        "\t\tGSPLCD_PowerOnBacklight(GSPLCD_SCREEN_BOTTOM);\n"
        "\t\tgspLcdExit();\n"
        "\t\tvcHasLcd = false;\n"
        "\t}\n"
        "\tptmuExit();\n"
        "\tmcuHwcExit();\n}",
        "restore LCD backlight in _cleanup",
    )

    # 5. Render minimalist live companion HUD in _drawFrame, then inject VC helpers right after _drawFrame
    src = replace_once(
        src,
        "\t_drawTex(runner->core, faded, interframeBlending);\n}",
        "\t_drawTex(runner->core, faded, interframeBlending);\n"
        "\tif (!faded && screenMode >= SM_PA_TOP && runner->params.font) {\n"
        "\t\t_guiPrepare();\n"
        "\t\tvcDrawLiveHud(runner->params.font);\n"
        "\t\t_guiFinish();\n"
        "\t}\n"
        "}\n"
        + VC_MGBA_HELPERS,
        "_drawFrame live companion HUD + VC helpers",
    )

    # 6. Keep Y screen-mode shortcut cleanly cycling the 3 top-screen sizes
    src = replace_once(
        src,
        "static void _incrementScreenMode(struct mGUIRunner* runner) {\n"
        "\tUNUSED(runner);\n"
        "\tscreenMode = (screenMode + 1) % SM_MAX;\n"
        "\tmCoreConfigSetUIntValue(&runner->config, \"screenMode\", screenMode);\n"
        "}",
        "static void _incrementScreenMode(struct mGUIRunner* runner) {\n"
        "\tvcCycleScreenSize(runner);\n"
        "\tvcSetToast(vcScreenModeLabel(), true);\n"
        "}",
        "_incrementScreenMode top-screen cycle",
    )

    # 7. Init gspLcd at startup + map New 3DS ZR to hold Fast Forward
    src = replace_once(
        src,
        "\tptmuInit();\n"
        "\tmcuHwcInit();\n"
        "\tcamInit();",
        "\tptmuInit();\n"
        "\tmcuHwcInit();\n"
        "\tcamInit();\n"
        "\tvcHasLcd = R_SUCCEEDED(gspLcdInit());",
        "init gspLcd in main",
    )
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

    # 1. Declare 3DS VC companion hooks near top of gui-runner.c
    src = replace_once(
        src,
        "void mGUIRun(struct mGUIRunner* runner, const char* path) {",
        "#ifdef __3DS__\n"
        "extern void vcMgbaInitSession(struct mGUIRunner* runner);\n"
        "extern void vcMgbaSetFastForwardState(bool active);\n"
        "extern bool vcMgbaProcessLiveTouch(struct mGUIRunner* runner, bool* fastForwardToggle);\n"
        "extern int vcMgbaRunSettingsMenu(struct mGUIRunner* runner);\n"
        "#endif\n\n"
        "void mGUIRun(struct mGUIRunner* runner, const char* path) {",
        "declare 3DS VC companion hooks in gui-runner.c",
    )

    # 2. Initialize companion session right after gameLoaded
    src = replace_once(
        src,
        "\tif (runner->gameLoaded) {\n"
        "\t\trunner->gameLoaded(runner);\n"
        "\t}\n"
        "\tmLOG(GUI_RUNNER, INFO, \"Game starting\");",
        "\tif (runner->gameLoaded) {\n"
        "\t\trunner->gameLoaded(runner);\n"
        "\t}\n"
        "#ifdef __3DS__\n"
        "\tvcMgbaInitSession(runner);\n"
        "#endif\n"
        "\tmLOG(GUI_RUNNER, INFO, \"Game starting\");",
        "call vcMgbaInitSession after gameLoaded",
    )

    # 3. Process live bottom-screen touch deck inside active gameplay loop
    src = replace_once(
        src,
        "\t\t\tif (guiKeys & (1 << mGUI_INPUT_FAST_FORWARD_TOGGLE)) {\n"
        "\t\t\t\tfastForward = !fastForward;\n"
        "\t\t\t}\n"
        "\t\t\tbool fastForwarding = fastForward || (heldKeys & (1 << mGUI_INPUT_FAST_FORWARD_HELD));",
        "\t\t\tif (guiKeys & (1 << mGUI_INPUT_FAST_FORWARD_TOGGLE)) {\n"
        "\t\t\t\tfastForward = !fastForward;\n"
        "\t\t\t}\n"
        "#ifdef __3DS__\n"
        "\t\t\tif (vcMgbaProcessLiveTouch(runner, &fastForward)) {\n"
        "\t\t\t\tbreak;\n"
        "\t\t\t}\n"
        "#endif\n"
        "\t\t\tbool fastForwarding = fastForward || (heldKeys & (1 << mGUI_INPUT_FAST_FORWARD_HELD));\n"
        "#ifdef __3DS__\n"
        "\t\t\tvcMgbaSetFastForwardState(fastForwarding);\n"
        "#endif",
        "live touch deck in mGUIRun",
    )

    # 4. Suppress stock corner OSD status icon on 3DS so it never overlaps Settings button
    src = replace_once(
        src,
        "\t\t\t\tif (showOSD || drawFps) {",
        "#ifdef __3DS__\n"
        "\t\t\t\tif (drawFps) {\n"
        "#else\n"
        "\t\t\t\tif (showOSD || drawFps) {\n"
        "#endif",
        "suppress overlapping stock OSD icon on 3DS",
    )

    # 5. Use minimalist VC Settings overlay instead of multi-level stock menu on 3DS
    src = replace_once(
        src,
        "\t\tGUIInvalidateKeys(&runner->params);\n"
        "\t\tuint32_t keys = 0xFFFFFFFF; // Huge hack to avoid an extra variable!\n"
        "\t\tstruct GUIMenuItem* item;\n"
        "\t\tenum GUIMenuExitReason reason = GUIShowMenu(&runner->params, &pauseMenu, &item);",
        "#ifdef __3DS__\n"
        "\t\tint vcAction = vcMgbaRunSettingsMenu(runner);\n"
        "\t\tif (vcAction == 2) {\n"
        "\t\t\trunning = false;\n"
        "\t\t} else if (vcAction == 1) {\n"
        "\t\t\trunner->core->reset(runner->core);\n"
        "\t\t}\n"
        "\t\tif (running && runner->unpaused) {\n"
        "\t\t\trunner->unpaused(runner);\n"
        "\t\t}\n"
        "\t\tGUIInvalidateKeys(&runner->params);\n"
        "\t\tcontinue;\n"
        "#endif\n"
        "\t\tGUIInvalidateKeys(&runner->params);\n"
        "\t\tuint32_t keys = 0xFFFFFFFF; // Huge hack to avoid an extra variable!\n"
        "\t\tstruct GUIMenuItem* item;\n"
        "\t\tenum GUIMenuExitReason reason = GUIShowMenu(&runner->params, &pauseMenu, &item);",
        "replace stock pause menu with vcMgbaRunSettingsMenu on 3DS",
    )

    # 6. Safe CR/LF trimming + explicit NUL termination in mGUIGetRom()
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
    print("[patch-mgba-romfs] Patched mGBA 0.11.0 3DS minimalist VC companion UI successfully.")


if __name__ == "__main__":
    main()
