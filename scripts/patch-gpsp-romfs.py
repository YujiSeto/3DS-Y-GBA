#!/usr/bin/env python3
"""
Surgically patches bheppe/gpsp-3d (`gpsp3ds/source/main.c`) for 3DS Y GBA
self-contained NATIVE_FIRM CIAs:
  1. Auto-boots embedded `romfs:/game.gba` directly without file browser.
  2. Persists SRAM and save states to writable `sdmc:/3ds/gpsp3d/saves/<save_id>.srm`.
  3. Reads the clean game title from `romfs:/title.txt`.
  4. Enables New 3DS 804 MHz + L2 cache (`osSetSpeedupEnable(true)`), disables
     debug profiler overhead (`opt_profiler = 0`), and maps `ZR` + `Y` to Fast Forward.
  5. Replaces the cluttered developer UI with a clean, single-layer Nintendo
     Virtual Console companion bottom screen:
     - Live zero-pause Save / Load / 3-Slot switcher / Fast Forward toggle
     - Live visual 3DS -> GBA Controls reference card
     - Rock-solid manual `Screen Off` (waits for finger lift, wakes reliably on any tap)
     - Clean, non-duplicate `Settings` overlay (Screen Size, Fast Speed, Controls A/B vs B/Y,
       Audio Sync Smooth/Crisp, Reset, Exit).
"""

import pathlib
import sys


VC_HUD_AND_MENU_HELPERS = r"""
/* ---- 3DS Y GBA: Minimalist Virtual Console Companion UI ---- */
static bool state_exists(int slot);
static void make_state_path(void);

static bool vc_standalone_mode = false;
static char vc_display_title[96] = "";
static char vc_toast_msg[52] = "";
static int  vc_toast_ok = 1;
static int  vc_toast_frames = 0;

/* Touch state machines for crisp press/release feedback & rock-solid Screen Off wake */
static int  vc_live_pressed = -1;
static bool vc_sleep_pending = false;
static bool vc_wake_wait_release = false;
static bool vc_comfort_layout = false; /* false: A=A, B=B, Y/ZR=FF | true: B=A, Y=B, X/ZR=FF */

static const struct { int x, y, w, h; } vc_live_boxes[6] = {
   {  12,  42, 106, 50 }, /* 0: Save State (live) */
   { 124,  42, 106, 50 }, /* 1: Load State (live) */
   { 236,  42,  72, 50 }, /* 2: Save Slot 1..3 (live) */
   {  12, 100, 166, 42 }, /* 3: Fast Forward toggle (live, no pause) */
   { 184, 100, 124, 42 }, /* 4: Screen Off (manual sleep, wakes on any tap) */
   { 238,   6,  72, 24 }, /* 5: Settings (opens pause overlay) */
};

static void vc_load_title(void)
{
   FILE *tf = fopen("romfs:/title.txt", "r");
   if (tf)
   {
      if (fgets(vc_display_title, sizeof(vc_display_title), tf))
         vc_display_title[strcspn(vc_display_title, "\r\n")] = '\0';
      fclose(tf);
   }
   if (!vc_display_title[0])
      snprintf(vc_display_title, sizeof(vc_display_title), "%s", rom_name[0] ? rom_name : "GBA Game");
}

static void vc_set_toast(const char *msg, int ok)
{
   snprintf(vc_toast_msg, sizeof(vc_toast_msg), "%s", msg ? msg : "");
   vc_toast_ok = ok;
   vc_toast_frames = msg && msg[0] ? 130 : 0;
}

static void vc_apply_controls_layout(bool comfort)
{
   vc_comfort_layout = comfort;
   /* key_bits order: 0:A, 1:B, 2:X, 3:Y, 4:L, 5:R, 6:ZL, 7:ZR, 8:START, 9:SELECT */
   keymap[4] = KT_L;
   keymap[5] = KT_R;
   keymap[6] = KT_NONE;
   keymap[7] = KT_FF;     /* New 3DS ZR -> Fast Forward */
   keymap[8] = KT_START;
   keymap[9] = KT_SELECT;
   if (comfort)
   {
      keymap[0] = KT_NONE;
      keymap[1] = KT_A;   /* 3DS B -> GBA A */
      keymap[2] = KT_FF;  /* 3DS X -> Fast Forward */
      keymap[3] = KT_B;   /* 3DS Y -> GBA B */
   }
   else
   {
      keymap[0] = KT_A;   /* 3DS A -> GBA A */
      keymap[1] = KT_B;   /* 3DS B -> GBA B */
      keymap[2] = KT_NONE;
      keymap[3] = KT_FF;  /* 3DS Y -> Fast Forward */
   }
   memcpy(keymap_global, keymap, sizeof(keymap));
}

static void vc_draw_minimal_hud(void)
{
   static const char *const speed_names[4] = { "Max", "2x", "3x", "4x" };
   const char *title = vc_display_title[0] ? vc_display_title : (rom_name[0] ? rom_name : "GBA Game");
   const uint16_t c_bg0    = UI_RGB(0x0D, 0x10, 0x1A);
   const uint16_t c_bg1    = UI_RGB(0x07, 0x09, 0x10);
   const uint16_t c_card   = UI_RGB(0x14, 0x1A, 0x28);
   const uint16_t c_press  = UI_RGB(0x21, 0x2C, 0x44);
   const uint16_t c_active = UI_RGB(0x10, 0x2D, 0x3E);
   const uint16_t c_panel  = UI_RGB(0x10, 0x14, 0x20);
   const uint16_t c_border = UI_RGB(0x26, 0x32, 0x4C);
   const uint16_t c_indigo = UI_RGB(0x63, 0x66, 0xF1);
   const uint16_t c_cyan   = UI_RGB(0x22, 0xD3, 0xEE);
   const uint16_t c_green  = UI_RGB(0x34, 0xD3, 0x99);
   const uint16_t c_amber  = UI_RGB(0xFB, 0xBF, 0x24);
   const uint16_t c_text   = UI_RGB(0xF1, 0xF5, 0xF9);
   const uint16_t c_dim    = UI_RGB(0x94, 0xA3, 0xB8);
   const uint16_t c_muted  = UI_RGB(0x64, 0x74, 0x8B);
   bool ff_active = ff_on || ((keys_held & keys_ff_mask()) != 0);
   bool has_state = state_exists(opt_slot);
   int slot_num = (opt_slot % 3) + 1;
   char sub_buf[32];

   ui_vgradient(0, 0, UI_W, UI_H, c_bg0, c_bg1);
   ui_fill(0, 0, UI_W, 2, ff_active ? c_cyan : c_indigo);
   ui_fill(0, 35, UI_W, 1, UI_RGB(0x1C, 0x24, 0x38));

   /* Clean Header: Game Title + Settings button */
   ui_text_vc(&ui_font_bold, 12, 2, 33, title, c_text, 220);
   ui_rrect(vc_live_boxes[5].x, vc_live_boxes[5].y, vc_live_boxes[5].w, vc_live_boxes[5].h, 11,
            vc_live_pressed == 5 ? c_press : UI_RGB(0x1B, 0x23, 0x36));
   ui_rrect_outline(vc_live_boxes[5].x, vc_live_boxes[5].y, vc_live_boxes[5].w, vc_live_boxes[5].h, 11, 1,
                    vc_live_pressed == 5 ? c_cyan : c_border);
   ui_text_center(&ui_font_small, vc_live_boxes[5].x + vc_live_boxes[5].w / 2, vc_live_boxes[5].y + 5,
                  "Settings", c_text);

   /* Row 1: Save | Load | Slot 1..3 */
   /* 0: Save State */
   ui_rrect(vc_live_boxes[0].x, vc_live_boxes[0].y, vc_live_boxes[0].w, vc_live_boxes[0].h, 9,
            vc_live_pressed == 0 ? c_press : c_card);
   ui_rrect_outline(vc_live_boxes[0].x, vc_live_boxes[0].y, vc_live_boxes[0].w, vc_live_boxes[0].h, 9, 1,
                    vc_live_pressed == 0 ? c_indigo : c_border);
   ui_rrect(vc_live_boxes[0].x + 8, vc_live_boxes[0].y + 11, 3, 28, 1, c_indigo);
   ui_text(&ui_font_bold, vc_live_boxes[0].x + 17, vc_live_boxes[0].y + 9, "Save", c_text, 82);
   snprintf(sub_buf, sizeof(sub_buf), "Slot %d", slot_num);
   ui_text(&ui_font_small, vc_live_boxes[0].x + 17, vc_live_boxes[0].y + 29, sub_buf, c_dim, 82);

   /* 1: Load State */
   ui_rrect(vc_live_boxes[1].x, vc_live_boxes[1].y, vc_live_boxes[1].w, vc_live_boxes[1].h, 9,
            vc_live_pressed == 1 ? c_press : c_card);
   ui_rrect_outline(vc_live_boxes[1].x, vc_live_boxes[1].y, vc_live_boxes[1].w, vc_live_boxes[1].h, 9, 1,
                    vc_live_pressed == 1 ? c_green : c_border);
   ui_rrect(vc_live_boxes[1].x + 8, vc_live_boxes[1].y + 11, 3, 28, 1,
            has_state ? c_green : UI_RGB(0x33, 0x3D, 0x52));
   ui_text(&ui_font_bold, vc_live_boxes[1].x + 17, vc_live_boxes[1].y + 9, "Load",
           has_state ? c_text : UI_RGB(0x55, 0x62, 0x7A), 82);
   ui_text(&ui_font_small, vc_live_boxes[1].x + 17, vc_live_boxes[1].y + 29,
           has_state ? "Ready" : "Empty",
           has_state ? c_green : UI_RGB(0x47, 0x55, 0x69), 82);

   /* 2: Slot switcher (1 / 2 / 3) */
   ui_rrect(vc_live_boxes[2].x, vc_live_boxes[2].y, vc_live_boxes[2].w, vc_live_boxes[2].h, 9,
            vc_live_pressed == 2 ? c_press : c_card);
   ui_rrect_outline(vc_live_boxes[2].x, vc_live_boxes[2].y, vc_live_boxes[2].w, vc_live_boxes[2].h, 9, 1,
                    vc_live_pressed == 2 ? c_cyan : c_border);
   snprintf(sub_buf, sizeof(sub_buf), "Slot %d", slot_num);
   ui_text_center(&ui_font_bold, vc_live_boxes[2].x + vc_live_boxes[2].w / 2, vc_live_boxes[2].y + 9,
                  sub_buf, c_cyan);
   ui_text_center(&ui_font_small, vc_live_boxes[2].x + vc_live_boxes[2].w / 2, vc_live_boxes[2].y + 29,
                  "Tap next", c_dim);

   /* Row 2: Fast Forward toggle | Screen Off */
   /* 3: Fast Forward */
   ui_rrect(vc_live_boxes[3].x, vc_live_boxes[3].y, vc_live_boxes[3].w, vc_live_boxes[3].h, 9,
            ff_active ? c_active : (vc_live_pressed == 3 ? c_press : c_card));
   ui_rrect_outline(vc_live_boxes[3].x, vc_live_boxes[3].y, vc_live_boxes[3].w, vc_live_boxes[3].h, 9, 1,
                    (ff_active || vc_live_pressed == 3) ? c_cyan : c_border);
   ui_rrect(vc_live_boxes[3].x + 8, vc_live_boxes[3].y + 9, 3, 24, 1, ff_active ? c_cyan : c_amber);
   if (ff_active)
   {
      snprintf(sub_buf, sizeof(sub_buf), "Fast ON >> %s", speed_names[opt_ff_speed & 3]);
      ui_text_vc(&ui_font_bold, vc_live_boxes[3].x + 17, vc_live_boxes[3].y, vc_live_boxes[3].h,
                 sub_buf, c_cyan, 142);
   }
   else
   {
      ui_text_vc(&ui_font_bold, vc_live_boxes[3].x + 17, vc_live_boxes[3].y, vc_live_boxes[3].h,
                 "Fast Forward", c_text, 142);
   }

   /* 4: Screen Off */
   ui_rrect(vc_live_boxes[4].x, vc_live_boxes[4].y, vc_live_boxes[4].w, vc_live_boxes[4].h, 9,
            vc_live_pressed == 4 ? c_press : c_card);
   ui_rrect_outline(vc_live_boxes[4].x, vc_live_boxes[4].y, vc_live_boxes[4].w, vc_live_boxes[4].h, 9, 1,
                    vc_live_pressed == 4 ? c_amber : c_border);
   ui_text_center(&ui_font_bold, vc_live_boxes[4].x + vc_live_boxes[4].w / 2, vc_live_boxes[4].y + 13,
                  "Screen Off", c_dim);

   /* Row 3: Clear Controls Reference Panel */
   ui_rrect(12, 150, 296, 62, 9, c_panel);
   ui_rrect_outline(12, 150, 296, 62, 9, 1, UI_RGB(0x1D, 0x26, 0x3A));
   ui_text(&ui_font_small, 22, 157, "CONTROLS", c_indigo, 100);
   ui_text_right(&ui_font_small, 298, 157,
                 vc_comfort_layout ? "Comfort (B/Y)" : "Standard (A/B)", c_muted);

   if (vc_comfort_layout)
   {
      ui_text(&ui_font_small, 22, 174, "B = GBA A    Y = GBA B    L/R = L/R", c_text, 276);
      ui_text(&ui_font_small, 22, 191, "X / ZR = Fast >>    D-Pad / Stick = Move", c_dim, 276);
   }
   else
   {
      ui_text(&ui_font_small, 22, 174, "A = GBA A    B = GBA B    L/R = L/R", c_text, 276);
      ui_text(&ui_font_small, 22, 191, "Y / ZR = Fast >>    D-Pad / Stick = Move", c_dim, 276);
   }

   /* Bottom Live Feedback Toast */
   if (vc_toast_frames > 0 && vc_toast_msg[0])
      ui_text_center(&ui_font_small, UI_W / 2, 220, vc_toast_msg, vc_toast_ok ? c_green : c_amber);
   else
      ui_text_center(&ui_font_small, UI_W / 2, 220, "Tap Screen Off to dim; tap anywhere to wake", c_muted);

   ui_present();
}

static int vc_hit_live_box(int px, int py)
{
   int i;
   for (i = 0; i < 6; i++)
   {
      if (px >= vc_live_boxes[i].x && px <= vc_live_boxes[i].x + vc_live_boxes[i].w &&
          py >= vc_live_boxes[i].y && py <= vc_live_boxes[i].y + vc_live_boxes[i].h)
         return i;
   }
   return -1;
}

/* Executes a live bottom-screen button on finger release without pausing emulation.
 * Returns true ONLY when the user taps Settings (box 5). */
static bool vc_trigger_live_button(int idx, bool *need_hud)
{
   static const char *const speed_names[4] = { "Max", "2x", "3x", "4x" };
   char msg[48];
   int slot_num = (opt_slot % 3) + 1;

   switch (idx)
   {
      case 0: /* Live Quick Save */
         if (state_save())
         {
            snprintf(msg, sizeof(msg), "Saved to Slot %d!", slot_num);
            vc_set_toast(msg, 1);
         }
         else
            vc_set_toast("Could not save state", 0);
         *need_hud = true;
         return false;

      case 1: /* Live Quick Load */
         if (!state_exists(opt_slot))
         {
            snprintf(msg, sizeof(msg), "Slot %d is empty", slot_num);
            vc_set_toast(msg, 0);
         }
         else if (state_load())
         {
            snprintf(msg, sizeof(msg), "Loaded Slot %d!", slot_num);
            vc_set_toast(msg, 1);
         }
         else
            vc_set_toast("Could not load state", 0);
         *need_hud = true;
         return false;

      case 2: /* Cycle Save Slot 1 -> 2 -> 3 */
         opt_slot = (opt_slot + 1) % 3;
         make_state_path();
         snprintf(msg, sizeof(msg), "Selected Slot %d", (opt_slot % 3) + 1);
         vc_set_toast(msg, 1);
         *need_hud = true;
         return false;

      case 3: /* Toggle Fast Forward live (NO PAUSE!) */
         ff_on = !ff_on;
         if (ff_on)
         {
            snprintf(msg, sizeof(msg), "Fast Forward ON (%s)", speed_names[opt_ff_speed & 3]);
            vc_set_toast(msg, 1);
         }
         else
            vc_set_toast("Fast Forward OFF (1x)", 1);
         *need_hud = true;
         return false;

      case 4: /* Arm manual Screen Off (turns off cleanly after finger release) */
         vc_sleep_pending = true;
         return false;

      case 5: /* Open Settings Overlay */
         return true;

      default:
         return false;
   }
}

/* Per-frame live touch handler for standalone mode. Handles:
 *  - Reliable wake-on-any-tap when Screen Off is active
 *  - Delayed backlight-off after finger lifts from Screen Off
 *  - Tactile press highlight & release trigger on live companion buttons
 */
static bool vc_process_live_touch(u32 down, u32 held, bool *need_hud)
{
   bool touching = ((held | down) & KEY_TOUCH) != 0;

   /* 1. If screen is off, ANY touch wakes it 100% reliably and eats the wake tap */
   if (bottom_asleep || bottom_lcd_off)
   {
      if (touching)
      {
         lcd_backlight(true);
         bottom_lcd_off = false;
         bottom_asleep = false;
         vc_sleep_pending = false;
         vc_live_pressed = -1;
         vc_wake_wait_release = true;
         *need_hud = true;
      }
      return false;
   }

   /* 2. Wait for finger lift after waking so the wake tap never clicks a button */
   if (vc_wake_wait_release)
   {
      if (!touching)
         vc_wake_wait_release = false;
      return false;
   }

   /* 3. Turn off bottom LCD cleanly once finger releases after tapping Screen Off */
   if (vc_sleep_pending)
   {
      if (!touching)
      {
         vc_sleep_pending = false;
         vc_live_pressed = -1;
         bottom_asleep = true;
         bottom_lcd_off = true;
         lcd_backlight(false);
      }
      return false;
   }

   /* 4. Standard press-and-release interaction for live companion buttons */
   if (touching)
   {
      touchPosition tp;
      int hit;
      hidTouchRead(&tp);
      hit = vc_hit_live_box(tp.px, tp.py);
      if (down & KEY_TOUCH)
      {
         if (hit >= 0)
         {
            vc_live_pressed = hit;
            *need_hud = true;
         }
      }
      else if (vc_live_pressed >= 0 && hit != vc_live_pressed)
      {
         /* Finger slid off the button -> cancel highlight cleanly */
         vc_live_pressed = -1;
         *need_hud = true;
      }
      return false;
   }
   else if (vc_live_pressed >= 0)
   {
      int activated = vc_live_pressed;
      vc_live_pressed = -1;
      *need_hud = true;
      return vc_trigger_live_button(activated, need_hud);
   }

   return false;
}
"""

VC_MENU_IMPL = r"""
/* Clean Single-Purpose Settings Overlay (only opened when user taps Settings) */
static bool vc_standalone_menu(void)
{
   static const char *const size_labels[3] = { "Original 1:1", "Fit 3:2", "Full Screen" };
   static const char *const speed_labels[4] = { "Max", "2x", "3x", "4x" };
   static const struct { int x, y, w, h; } boxes[6] = {
      {  14,  52, 141, 58 }, /* 0: Screen Size */
      { 165,  52, 141, 58 }, /* 1: Fast Speed */
      {  14, 118, 141, 58 }, /* 2: Controls Layout (A/B vs B/Y) */
      { 165, 118, 141, 58 }, /* 3: Audio Sync (Smooth vs Crisp) */
      {  14, 186, 141, 30 }, /* 4: Reset Game (2-tap) */
      { 165, 186, 141, 30 }, /* 5: Exit to HOME (2-tap) */
   };
   char toast[64] = "";
   int toast_ok = 1;
   int sel = 0;
   int confirm_btn = -1;
   bool redraw = true;
   bool touch_was_down = true;
   int pressed_idx = -1;

   gpu_guard_clear();
   if (audio_ok)
      ndspChnSetPaused(0, true);
   sram_flush(false);

   while (aptMainLoop())
   {
      u32 down, held;
      int trigger = -1;

      hidScanInput();
      down = hidKeysDown();
      held = hidKeysHeld();

      if (down & KEY_B)
      {
         opt_bottom = 0;
         config_save();
         if (audio_ok)
            ndspChnSetPaused(0, false);
         vc_live_pressed = -1;
         vc_wake_wait_release = true;
         vc_draw_minimal_hud();
         return true;
      }
      if (down & KEY_RIGHT) { sel = (sel + 1) % 6; confirm_btn = -1; redraw = true; }
      if (down & KEY_LEFT)  { sel = (sel + 5) % 6; confirm_btn = -1; redraw = true; }
      if (down & KEY_DOWN)  { if (sel < 4) sel += 2; confirm_btn = -1; redraw = true; }
      if (down & KEY_UP)    { if (sel >= 2) sel -= 2; confirm_btn = -1; redraw = true; }
      if (down & KEY_A)
         trigger = sel;

      if (held & KEY_TOUCH)
      {
         touchPosition tp;
         hidTouchRead(&tp);
         if (!touch_was_down)
         {
            int i;
            touch_was_down = true;
            pressed_idx = -1;
            for (i = 0; i < 6; i++)
            {
               if (tp.px >= boxes[i].x && tp.px <= boxes[i].x + boxes[i].w &&
                   tp.py >= boxes[i].y && tp.py <= boxes[i].y + boxes[i].h)
               {
                  pressed_idx = i;
                  sel = i;
                  redraw = true;
                  break;
               }
            }
            /* Tap top-right Resume pill */
            if (tp.py < 42 && tp.px > UI_W - 100)
            {
               opt_bottom = 0;
               config_save();
               if (audio_ok)
                  ndspChnSetPaused(0, false);
               vc_live_pressed = -1;
               vc_wake_wait_release = true;
               vc_draw_minimal_hud();
               return true;
            }
         }
      }
      else
      {
         if (touch_was_down && pressed_idx >= 0)
            trigger = pressed_idx;
         touch_was_down = false;
         pressed_idx = -1;
      }

      if (trigger >= 0)
      {
         redraw = true;
         toast[0] = '\0';
         toast_ok = 1;
         if (trigger != confirm_btn)
            confirm_btn = -1;

         switch (trigger)
         {
            case 0: /* Screen Size */
               opt_display = (opt_display + 1) % 3;
               preview_refresh();
               snprintf(toast, sizeof(toast), "Display: %s", size_labels[opt_display]);
               break;
            case 1: /* Fast Forward Speed */
               opt_ff_speed = (opt_ff_speed + 1) % 4;
               snprintf(toast, sizeof(toast), "Fast Forward speed: %s", speed_labels[opt_ff_speed]);
               break;
            case 2: /* Controls Layout */
               vc_apply_controls_layout(!vc_comfort_layout);
               snprintf(toast, sizeof(toast), "Controls: %s",
                        vc_comfort_layout ? "Comfort (B=A, Y=B)" : "Standard (A/B)");
               break;
            case 3: /* Audio Sync (Smooth stretch vs Crisp native rate) */
               opt_audio_stretch = opt_audio_stretch ? 0 : 1;
               if (!opt_audio_stretch && audio_ok)
                  ndspChnSetRate(0, AUDIO_RATE);
               snprintf(toast, sizeof(toast), "Audio: %s",
                        opt_audio_stretch ? "Smooth (anti-crackle)" : "Crisp (fixed 32kHz)");
               break;
            case 4: /* Reset Game */
               if (confirm_btn != 4)
               {
                  confirm_btn = 4;
                  snprintf(toast, sizeof(toast), "Tap Reset again to restart");
                  toast_ok = 0;
               }
               else
               {
                  retro_reset();
                  opt_bottom = 0;
                  config_save();
                  if (audio_ok)
                     ndspChnSetPaused(0, false);
                  vc_live_pressed = -1;
                  vc_wake_wait_release = true;
                  vc_draw_minimal_hud();
                  return true;
               }
               break;
            case 5: /* Exit to HOME */
               if (confirm_btn != 5)
               {
                  confirm_btn = 5;
                  snprintf(toast, sizeof(toast), "Tap Exit again to close game");
                  toast_ok = 0;
               }
               else
               {
                  opt_bottom = 0;
                  config_save();
                  sram_flush(false);
                  quit_app = true;
                  if (audio_ok)
                     ndspChnSetPaused(0, false);
                  return false;
               }
               break;
         }
      }

      if (redraw)
      {
         int i;
         const uint16_t c_bg0    = UI_RGB(0x0D, 0x10, 0x1A);
         const uint16_t c_bg1    = UI_RGB(0x07, 0x09, 0x10);
         const uint16_t c_card   = UI_RGB(0x14, 0x1A, 0x28);
         const uint16_t c_sel    = UI_RGB(0x1C, 0x25, 0x3A);
         const uint16_t c_border = UI_RGB(0x27, 0x33, 0x4D);
         const uint16_t c_indigo = UI_RGB(0x63, 0x66, 0xF1);
         const uint16_t c_cyan   = UI_RGB(0x22, 0xD3, 0xEE);
         const uint16_t c_green  = UI_RGB(0x34, 0xD3, 0x99);
         const uint16_t c_amber  = UI_RGB(0xFB, 0xBF, 0x24);
         const uint16_t c_coral  = UI_RGB(0xFB, 0x71, 0x85);
         const uint16_t c_text   = UI_RGB(0xF1, 0xF5, 0xF9);
         const uint16_t c_dim    = UI_RGB(0x94, 0xA3, 0xB8);

         ui_vgradient(0, 0, UI_W, UI_H, c_bg0, c_bg1);
         ui_fill(0, 42, UI_W, 1, UI_RGB(0x1E, 0x27, 0x3B));

         ui_text_vc(&ui_font_bold, 14, 0, 42, "Settings", c_text, 180);
         ui_rrect(UI_W - 88, 10, 74, 22, 11, UI_RGB(0x1B, 0x22, 0x36));
         ui_text_center(&ui_font_small, UI_W - 51, 14, "B  Resume", c_cyan);

         /* 2x2 Pure Settings Cards */
         {
            const char *titles[4] = { "Screen Size", "Fast Speed", "Controls", "Audio" };
            const char *subs[4];
            uint16_t accents[4] = { c_green, c_amber, c_indigo, c_cyan };
            subs[0] = size_labels[opt_display % 3];
            subs[1] = speed_labels[opt_ff_speed & 3];
            subs[2] = vc_comfort_layout ? "Comfort (B/Y)" : "Standard (A/B)";
            subs[3] = opt_audio_stretch ? "Smooth" : "Crisp 32kHz";

            for (i = 0; i < 4; i++)
            {
               bool active = (sel == i);
               ui_rrect(boxes[i].x, boxes[i].y, boxes[i].w, boxes[i].h, 10, active ? c_sel : c_card);
               ui_rrect_outline(boxes[i].x, boxes[i].y, boxes[i].w, boxes[i].h, 10, 1,
                                active ? accents[i] : c_border);
               ui_rrect(boxes[i].x + 10, boxes[i].y + 13, 3, boxes[i].h - 26, 1, accents[i]);
               ui_text(&ui_font_bold, boxes[i].x + 21, boxes[i].y + 11, titles[i], c_text, boxes[i].w - 28);
               ui_text(&ui_font_small, boxes[i].x + 21, boxes[i].y + 33, subs[i], c_dim, boxes[i].w - 28);
            }
         }

         /* 2 Bottom System Buttons */
         {
            const char *plabels[2] = {
               confirm_btn == 4 ? "Confirm Reset?" : "Reset Game",
               confirm_btn == 5 ? "Confirm Exit?"  : "Exit to HOME"
            };
            uint16_t pcols[2] = { c_amber, c_coral };
            for (i = 0; i < 2; i++)
            {
               int idx = 4 + i;
               bool active = (sel == idx || confirm_btn == idx);
               ui_rrect(boxes[idx].x, boxes[idx].y, boxes[idx].w, boxes[idx].h, 9, active ? c_sel : c_card);
               ui_rrect_outline(boxes[idx].x, boxes[idx].y, boxes[idx].w, boxes[idx].h, 9, 1,
                                active ? pcols[i] : c_border);
               ui_text_center(&ui_font_small, boxes[idx].x + boxes[idx].w / 2, boxes[idx].y + 8,
                              plabels[i], active ? pcols[i] : c_text);
            }
         }

         if (toast[0])
            ui_text_center(&ui_font_small, UI_W / 2, 222, toast, toast_ok ? c_green : c_amber);
         else
            ui_text_center(&ui_font_small, UI_W / 2, 222, "Tap an option or press B to resume", UI_RGB(0x64, 0x74, 0x8B));

         ui_present();
         redraw = false;
      }
      gspWaitForVBlank();
   }
   opt_bottom = 0;
   config_save();
   sram_flush(false);
   quit_app = true;
   if (audio_ok)
      ndspChnSetPaused(0, false);
   return false;
}
"""


def replace_once(src: str, anchor: str, replacement: str, label: str) -> str:
    if anchor not in src:
        raise RuntimeError(f"Could not find anchor [{label}] in main.c")
    return src.replace(anchor, replacement, 1)


def main() -> None:
    if len(sys.argv) != 2:
        print("Usage: patch-gpsp-romfs.py <path/to/gpsp3ds/source/main.c>", file=sys.stderr)
        sys.exit(1)

    target = pathlib.Path(sys.argv[1])
    src = target.read_text(encoding="utf-8")

    if "vc_process_live_touch" in src:
        print("Already patched with 3DS Y GBA companion VC UI.")
        return

    # 1. Disable startup GitHub update prompt & debug profiler overhead for cleaner audio
    if "static int opt_update = 1;" in src:
        src = src.replace("static int opt_update = 1;", "static int opt_update = 0;", 1)
    if "static int opt_profiler = 1;" in src:
        src = src.replace("static int opt_profiler = 1;", "static int opt_profiler = 0;", 1)

    # 2. Map ZR (New 3DS) in addition to Y to Fast Forward by default
    src = replace_once(
        src,
        "static const u8 keymap_default[NKEYS] = { KT_A, KT_B, KT_NONE, KT_FF, KT_L, KT_R, KT_NONE, KT_NONE, KT_START, KT_SELECT };",
        "static const u8 keymap_default[NKEYS] = { KT_A, KT_B, KT_NONE, KT_FF, KT_L, KT_R, KT_NONE, KT_FF, KT_START, KT_SELECT };",
        "keymap_default",
    )

    # 3. Inject minimalist companion HUD + live touch state machine right before hud_show()
    src = replace_once(
        src,
        "static void hud_show(void)\n{",
        VC_HUD_AND_MENU_HELPERS
        + "\nstatic void hud_show(void)\n{\n"
        + "   if (vc_standalone_mode)\n"
        + "   {\n"
        + "      if (!guide_shown && !bottom_lcd_off && !bottom_asleep)\n"
        + "         vc_draw_minimal_hud();\n"
        + "      return;\n"
        + "   }",
        "hud_show",
    )

    # 4. Fix bottom_wake() so it ALWAYS wakes even if only bottom_lcd_off was set,
    #    and disable 10-second auto-sleep in standalone mode.
    src = replace_once(
        src,
        "   if (!bottom_asleep)\n      return;",
        "   if (!bottom_asleep && !bottom_lcd_off)\n      return;",
        "bottom_wake",
    )
    src = replace_once(
        src,
        "static void bottom_check_idle(void)\n{",
        "static void bottom_check_idle(void)\n{\n"
        "   if (vc_standalone_mode)\n"
        "      return;",
        "bottom_check_idle",
    )

    # 5. Route saves to writable SDMC and load clean display title in make_paths()
    make_paths_anchor = '   snprintf(rom_dir, sizeof(rom_dir), "%.*s", (int)dl, rom_path);'
    make_paths_patch = (
        make_paths_anchor
        + """

   /* 3DS Y GBA: embedded romfs:/game.gba keeps persistent saves on SDMC */
   if (!strncmp(rom_path, "romfs:", 6))
   {
      FILE *sf = fopen("romfs:/save_id.txt", "r");
      if (sf)
      {
         if (fgets(rom_name, sizeof(rom_name), sf))
            rom_name[strcspn(rom_name, "\\r\\n")] = '\\0';
         fclose(sf);
      }
      if (!rom_name[0])
         snprintf(rom_name, sizeof(rom_name), "gba_game");
      vc_load_title();
      snprintf(old_save_dir, sizeof(old_save_dir), "%s/saves", APP_DIR);
      mkdir_path(old_save_dir);
      snprintf(save_dir, sizeof(save_dir), "%s", opt_save_dir[0] ? opt_save_dir : old_save_dir);
      mkdir_path(save_dir);
      snprintf(state_dir, sizeof(state_dir), "%s", opt_state_dir[0] ? opt_state_dir : save_dir);
      mkdir_path(state_dir);
      snprintf(save_path, sizeof(save_path), "%s/%s.%s", save_dir, rom_name, save_ext());
      memset(state_known, 0, sizeof(state_known));
      make_state_path();
      return;
   }"""
    )
    src = replace_once(src, make_paths_anchor, make_paths_patch, "make_paths")

    # 6. Inject clean Settings overlay right before game_menu() and dispatch in standalone mode
    src = replace_once(
        src,
        "static bool game_menu(void)\n{",
        VC_MENU_IMPL
        + "\nstatic bool game_menu(void)\n{\n"
        + "   if (vc_standalone_mode)\n"
        + "      return vc_standalone_menu();",
        "game_menu",
    )

    # 7. Draw live companion HUD immediately on game startup (never flash "gpSP 3D" HUD)
    src = replace_once(
        src,
        "      else\n         scr_hud(&h);\n      ui_present();",
        "      else if (vc_standalone_mode)\n"
        "         vc_draw_minimal_hud();\n"
        "      else\n"
        "      {\n"
        "         scr_hud(&h);\n"
        "         ui_present();\n"
        "      }",
        "run_game startup hud",
    )

    # 8. Replace touch block in run_game() with clean standalone companion state machine
    run_touch_anchor = """      open_menu = (hidKeysDown() & KEY_TOUCH) != 0;
      if (keys_held & KEY_TOUCH)
      {
         if (bottom_asleep)
         {
            bottom_wake();
            eat_touch = true;   /* the tap only wakes the bottom screen */
         }
         bottom_idle_t0 = svcGetSystemTick();
      }
      else
         eat_touch = false;
      if (eat_touch)
         open_menu = false;
      else if (guide_shown)"""
    run_touch_patch = """      if (vc_toast_frames > 0)
      {
         vc_toast_frames--;
         if (vc_toast_frames == 0)
            hud_now = true;
      }
      if (vc_standalone_mode && !guide_shown)
      {
         open_menu = vc_process_live_touch(hidKeysDown(), keys_held, &hud_now);
         eat_touch = false;
      }
      else
      {
         open_menu = (hidKeysDown() & KEY_TOUCH) != 0;
         if (keys_held & KEY_TOUCH)
         {
            if (bottom_asleep)
            {
               bottom_wake();
               eat_touch = true;   /* the tap only wakes the bottom screen */
            }
            bottom_idle_t0 = svcGetSystemTick();
         }
         else
            eat_touch = false;
         if (eat_touch)
            open_menu = false;
      }
      if (!eat_touch && guide_shown)"""
    src = replace_once(src, run_touch_anchor, run_touch_patch, "run_game touch machine")

    # 9. Ensure BOTH live on-screen Fast Forward toggle (`ff_on`) AND holding Y/ZR work
    src = replace_once(
        src,
        "         else\n            ff = (keys_held & keys_ff_mask()) != 0;",
        "         else\n            ff = ff_on || ((keys_held & keys_ff_mask()) != 0);",
        "run_game fast forward",
    )

    # 10. Explicitly enable New 3DS 804 MHz + L2 Cache speedup at startup
    src = replace_once(
        src,
        "   audio_init();",
        "   osSetSpeedupEnable(true);\n   audio_init();",
        "New 3DS speedup",
    )

    # 11. Auto-boot romfs:/game.gba directly in direct_launch_init()
    direct_anchor = """static void direct_launch_init(int argc, char **argv)
{
   const char *a = argc > 1 && argv ? argv[1] : NULL;
   static char from_file[512];"""
    direct_patch = (
        direct_anchor
        + """
   /* 3DS Y GBA: auto-boot embedded romfs:/game.gba with clean VC companion UI */
   if (R_SUCCEEDED(romfsInit()) && file_exists("romfs:/game.gba"))
   {
      snprintf(rom_path, sizeof(rom_path), "romfs:/game.gba");
      vc_standalone_mode = true;
      opt_bottom = 0;
      opt_profiler = 0;
      if (opt_slot < 0 || opt_slot > 2)
         opt_slot = 0;
      vc_comfort_layout = (keymap[1] == KT_A && keymap[3] == KT_B);
      vc_load_title();
      direct_launch = direct_pending = true;
      return;
   }"""
    )
    src = replace_once(src, direct_anchor, direct_patch, "direct_launch_init")

    target.write_text(src, encoding="utf-8")
    print(f"Successfully patched {target} with unified VC companion UI, fixed Screen Off wake, and New 3DS speedup.")


if __name__ == "__main__":
    main()
