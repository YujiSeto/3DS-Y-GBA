#!/usr/bin/env python3
"""
Surgically patches bheppe/gpsp-3d (`gpsp3ds/source/main.c`) for 3DS Y GBA
self-contained NATIVE_FIRM CIAs:
  1. Auto-boots embedded `romfs:/game.gba` directly without file browser.
  2. Persists SRAM and save states to writable `sdmc:/3ds/gpsp3d/saves/<save_id>.srm`.
  3. Reads the clean game title from `romfs:/title.txt`.
  4. Replaces the cluttered 6-tab developer menu & "gpSP 3D" HUD with a clean,
     minimalist Nintendo Virtual Console touch dock with live zero-pause shortcuts
     (Save, Load, Fast Forward toggle, Menu, LCD Off) and a 2x2 Pause Menu.
  5. Fixes Fast Forward so BOTH the live on-screen Fast Forward button AND the
     hardware Y button work smoothly without ever pausing emulation.
  6. Prevents the bottom touch screen from auto-shutting-off after 10 seconds
     unless the user explicitly taps `LCD Off`.
"""

import pathlib
import sys


VC_HUD_AND_MENU_HELPERS = r"""
/* ---- 3DS Y GBA: Minimalist Virtual Console Standalone UI ---- */
static bool state_exists(int slot);
static bool vc_standalone_mode = false;
static char vc_display_title[96] = "";
static char vc_toast_msg[48] = "";
static int  vc_toast_ok = 1;
static int  vc_toast_frames = 0;

static const struct { int x, y, w, h; } vc_live_boxes[5] = {
   {  16,  58, 138, 58 }, /* 0: Quick Save (live, no pause) */
   { 166,  58, 138, 58 }, /* 1: Quick Load (live, no pause) */
   {  16, 126, 138, 58 }, /* 2: Fast Forward toggle (live, no pause) */
   { 166, 126, 138, 58 }, /* 3: Pause Menu */
   { 234, 198,  70, 26 }, /* 4: LCD Off (manual sleep) */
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
   vc_toast_frames = msg && msg[0] ? 120 : 0;
}

static void vc_draw_minimal_hud(void)
{
   static const char *const speed_names[4] = { "Max", "2x", "3x", "4x" };
   const char *title = vc_display_title[0] ? vc_display_title : (rom_name[0] ? rom_name : "GBA Game");
   const uint16_t c_bg0    = UI_RGB(0x0D, 0x10, 0x1A);
   const uint16_t c_bg1    = UI_RGB(0x07, 0x09, 0x10);
   const uint16_t c_card   = UI_RGB(0x14, 0x1A, 0x28);
   const uint16_t c_active = UI_RGB(0x10, 0x2B, 0x3B);
   const uint16_t c_border = UI_RGB(0x26, 0x32, 0x4C);
   const uint16_t c_indigo = UI_RGB(0x63, 0x66, 0xF1);
   const uint16_t c_cyan   = UI_RGB(0x22, 0xD3, 0xEE);
   const uint16_t c_green  = UI_RGB(0x34, 0xD3, 0x99);
   const uint16_t c_amber  = UI_RGB(0xFB, 0xBF, 0x24);
   const uint16_t c_text   = UI_RGB(0xF1, 0xF5, 0xF9);
   const uint16_t c_dim    = UI_RGB(0x94, 0xA3, 0xB8);
   bool ff_active = ff_on || ((keys_held & keys_ff_mask()) != 0);
   bool has_state = state_exists(opt_slot);
   int i;

   ui_vgradient(0, 0, UI_W, UI_H, c_bg0, c_bg1);
   ui_fill(0, 0, UI_W, 2, ff_active ? c_cyan : c_indigo);

   /* Clean centered Game Title header */
   if (ui_text_w(&ui_font_bold, title) <= UI_W - 28)
      ui_text_center(&ui_font_bold, UI_W / 2, 18, title, c_text);
   else
      ui_text(&ui_font_bold, 14, 18, title, c_text, UI_W - 28);
   ui_fill(16, 44, UI_W - 32, 1, UI_RGB(0x1C, 0x24, 0x38));

   /* 2x2 Live Zero-Pause Shortcut Cards */
   {
      const char *titles[4] = {
         "Save State",
         "Load State",
         ff_active ? "Fast ON  >>" : "Fast Forward",
         "Menu"
      };
      char subs[4][24];
      uint16_t accents[4] = { c_indigo, c_green, c_cyan, c_amber };

      snprintf(subs[0], sizeof(subs[0]), "Quick save");
      snprintf(subs[1], sizeof(subs[1]), "%s", has_state ? "Quick load" : "Empty slot");
      snprintf(subs[2], sizeof(subs[2]), "%s", ff_active ? speed_names[opt_ff_speed & 3] : "Tap or hold Y");
      snprintf(subs[3], sizeof(subs[3]), "Display & options");

      for (i = 0; i < 4; i++)
      {
         bool is_ff_lit = (i == 2 && ff_active);
         bool disabled = (i == 1 && !has_state);
         ui_rrect(vc_live_boxes[i].x, vc_live_boxes[i].y,
                  vc_live_boxes[i].w, vc_live_boxes[i].h,
                  10, is_ff_lit ? c_active : c_card);
         ui_rrect_outline(vc_live_boxes[i].x, vc_live_boxes[i].y,
                          vc_live_boxes[i].w, vc_live_boxes[i].h,
                          10, 1, is_ff_lit ? c_cyan : c_border);
         ui_rrect(vc_live_boxes[i].x + 10, vc_live_boxes[i].y + 13, 3, vc_live_boxes[i].h - 26, 1,
                  disabled ? UI_RGB(0x33, 0x3D, 0x52) : accents[i]);
         ui_text(&ui_font_bold, vc_live_boxes[i].x + 20, vc_live_boxes[i].y + 12, titles[i],
                 is_ff_lit ? c_cyan : (disabled ? UI_RGB(0x55, 0x62, 0x7A) : c_text),
                 vc_live_boxes[i].w - 26);
         ui_text(&ui_font_small, vc_live_boxes[i].x + 20, vc_live_boxes[i].y + 33, subs[i],
                 disabled ? UI_RGB(0x47, 0x55, 0x69) : c_dim,
                 vc_live_boxes[i].w - 26);
      }
   }

   /* Bottom status toast / hint + manual LCD Off pill */
   if (vc_toast_frames > 0 && vc_toast_msg[0])
      ui_text(&ui_font_small, 18, 204, vc_toast_msg, vc_toast_ok ? c_green : c_amber, 208);
   else
      ui_text(&ui_font_small, 18, 204, "Shortcuts work live without pausing", UI_RGB(0x64, 0x74, 0x8B), 208);

   ui_rrect(vc_live_boxes[4].x, vc_live_boxes[4].y, vc_live_boxes[4].w, vc_live_boxes[4].h, 8, c_card);
   ui_rrect_outline(vc_live_boxes[4].x, vc_live_boxes[4].y, vc_live_boxes[4].w, vc_live_boxes[4].h, 8, 1, c_border);
   ui_text_center(&ui_font_small, vc_live_boxes[4].x + vc_live_boxes[4].w / 2, vc_live_boxes[4].y + 6, "LCD Off", c_dim);

   ui_present();
}

/* Handles bottom-screen touches during live gameplay without pausing emulation.
 * Returns true ONLY when the user taps the "Menu" button. */
static bool vc_handle_live_touch(bool *need_hud)
{
   touchPosition tp;
   int i, hit = -1;

   hidTouchRead(&tp);
   for (i = 0; i < 5; i++)
   {
      if (tp.px >= vc_live_boxes[i].x && tp.px <= vc_live_boxes[i].x + vc_live_boxes[i].w &&
          tp.py >= vc_live_boxes[i].y && tp.py <= vc_live_boxes[i].y + vc_live_boxes[i].h)
      {
         hit = i;
         break;
      }
   }

   switch (hit)
   {
      case 0: /* Live Quick Save */
         if (state_save())
            vc_set_toast("State saved!", 1);
         else
            vc_set_toast("Could not save state", 0);
         *need_hud = true;
         return false;

      case 1: /* Live Quick Load */
         if (!state_exists(opt_slot))
            vc_set_toast("No saved state yet", 0);
         else if (state_load())
            vc_set_toast("State loaded!", 1);
         else
            vc_set_toast("Could not load state", 0);
         *need_hud = true;
         return false;

      case 2: /* Live Fast Forward toggle (NO PAUSE!) */
      {
         static const char *const speed_names[4] = { "Max", "2x", "3x", "4x" };
         ff_on = !ff_on;
         if (ff_on)
         {
            char buf[32];
            snprintf(buf, sizeof(buf), "Fast Forward: %s", speed_names[opt_ff_speed & 3]);
            vc_set_toast(buf, 1);
         }
         else
            vc_set_toast("Normal speed (1x)", 1);
         *need_hud = true;
         return false;
      }

      case 3: /* Pause Menu */
         return true;

      case 4: /* Manual LCD Off (sleeps until next tap; never auto-sleeps) */
         bottom_asleep = true;
         if (lcd_backlight(false))
            bottom_lcd_off = true;
         return false;

      default:
         return false;
   }
}
"""

VC_MENU_IMPL = r"""
/* Minimalist 2x2 Card Pause Menu for 3DS Y GBA Standalone Games */
static bool vc_standalone_menu(void)
{
   static const char *const size_labels[3] = { "Original 1:1", "Fit 3:2", "Full Screen" };
   static const char *const speed_labels[4] = { "Max", "2x", "3x", "4x" };
   static const struct { int x, y, w, h; } boxes[7] = {
      {  14,  52, 141, 56 }, /* 0: Save State */
      { 165,  52, 141, 56 }, /* 1: Load State */
      {  14, 116, 141, 56 }, /* 2: Display Size */
      { 165, 116, 141, 56 }, /* 3: FF Speed */
      {  14, 182,  92, 30 }, /* 4: Reset */
      { 114, 182,  92, 30 }, /* 5: LCD Off */
      { 214, 182,  92, 30 }, /* 6: Exit */
   };
   const char *title = vc_display_title[0] ? vc_display_title : (rom_name[0] ? rom_name : "GBA Game");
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
         vc_draw_minimal_hud();
         return true;
      }
      if (down & KEY_RIGHT) { sel = (sel + 1) % 7; confirm_btn = -1; redraw = true; }
      if (down & KEY_LEFT)  { sel = (sel + 6) % 7; confirm_btn = -1; redraw = true; }
      if (down & KEY_DOWN)
      {
         if (sel < 2) sel += 2;
         else if (sel < 4) sel = (sel == 2) ? 4 : 6;
         confirm_btn = -1; redraw = true;
      }
      if (down & KEY_UP)
      {
         if (sel >= 4) sel = (sel == 4) ? 2 : 3;
         else if (sel >= 2) sel -= 2;
         confirm_btn = -1; redraw = true;
      }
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
            for (i = 0; i < 7; i++)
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
            /* Tap top header Resume area */
            if (tp.py < 42 && tp.px > UI_W - 92)
            {
               opt_bottom = 0;
               config_save();
               if (audio_ok)
                  ndspChnSetPaused(0, false);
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
            case 0: /* Save State */
               if (state_save())
                  snprintf(toast, sizeof(toast), "Saved game state");
               else
               {
                  snprintf(toast, sizeof(toast), "Could not save state");
                  toast_ok = 0;
               }
               break;
            case 1: /* Load State */
               if (!state_exists(opt_slot))
               {
                  snprintf(toast, sizeof(toast), "No saved state yet");
                  toast_ok = 0;
               }
               else if (state_load())
               {
                  opt_bottom = 0;
                  config_save();
                  if (audio_ok)
                     ndspChnSetPaused(0, false);
                  vc_draw_minimal_hud();
                  return true;
               }
               else
               {
                  snprintf(toast, sizeof(toast), "Could not load state");
                  toast_ok = 0;
               }
               break;
            case 2: /* Screen Size */
               opt_display = (opt_display + 1) % 3;
               preview_refresh();
               snprintf(toast, sizeof(toast), "Display: %s", size_labels[opt_display]);
               break;
            case 3: /* Cycle Fast Forward Speed (2x -> 3x -> 4x -> Max) */
               opt_ff_speed = (opt_ff_speed + 1) % 4;
               snprintf(toast, sizeof(toast), "Fast Forward speed: %s", speed_labels[opt_ff_speed]);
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
                  vc_draw_minimal_hud();
                  return true;
               }
               break;
            case 5: /* Manual Sleep Bottom LCD (does NOT save auto-sleep!) */
               opt_bottom = 0;
               config_save();
               bottom_asleep = true;
               if (lcd_backlight(false))
                  bottom_lcd_off = true;
               if (audio_ok)
                  ndspChnSetPaused(0, false);
               return true;
            case 6: /* Exit to HOME */
               if (confirm_btn != 6)
               {
                  confirm_btn = 6;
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

         ui_text_vc(&ui_font_bold, 14, 0, 42, title, c_text, UI_W - 106);
         ui_rrect(UI_W - 84, 10, 70, 22, 11, UI_RGB(0x1B, 0x22, 0x36));
         ui_text_center(&ui_font_small, UI_W - 49, 14, "B  Resume", c_cyan);

         /* 2x2 Primary Cards */
         {
            const char *titles[4] = { "Save State", "Load State", "Display", "FF Speed" };
            char subs[4][24];
            uint16_t accents[4] = { c_indigo, c_cyan, c_green, c_amber };
            bool has_state = state_exists(opt_slot);
            snprintf(subs[0], sizeof(subs[0]), "Quick save");
            snprintf(subs[1], sizeof(subs[1]), "%s", has_state ? "Resume saved" : "Empty");
            snprintf(subs[2], sizeof(subs[2]), "%s", size_labels[opt_display]);
            snprintf(subs[3], sizeof(subs[3]), "%s", speed_labels[opt_ff_speed & 3]);

            for (i = 0; i < 4; i++)
            {
               bool disabled = (i == 1 && !has_state);
               bool active = (sel == i);
               ui_rrect(boxes[i].x, boxes[i].y, boxes[i].w, boxes[i].h, 10, active ? c_sel : c_card);
               ui_rrect_outline(boxes[i].x, boxes[i].y, boxes[i].w, boxes[i].h, 10, 1,
                                active ? accents[i] : c_border);
               ui_rrect(boxes[i].x + 10, boxes[i].y + 13, 3, boxes[i].h - 26, 1,
                        disabled ? UI_RGB(0x33, 0x3D, 0x52) : accents[i]);
               ui_text(&ui_font_bold, boxes[i].x + 21, boxes[i].y + 11, titles[i],
                       disabled ? UI_RGB(0x55, 0x62, 0x7A) : c_text, boxes[i].w - 28);
               ui_text(&ui_font_small, boxes[i].x + 21, boxes[i].y + 32, subs[i],
                       disabled ? UI_RGB(0x47, 0x55, 0x69) : c_dim, boxes[i].w - 28);
            }
         }

         /* 3 Bottom Utility Pills */
         {
            const char *plabels[3] = {
               confirm_btn == 4 ? "Confirm?" : "Reset",
               "LCD Off",
               confirm_btn == 6 ? "Confirm?" : "Exit"
            };
            uint16_t pcols[3] = { c_amber, c_dim, c_coral };
            for (i = 0; i < 3; i++)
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
            ui_text_center(&ui_font_small, UI_W / 2, 221, toast, toast_ok ? c_green : c_amber);
         else
            ui_text_center(&ui_font_small, UI_W / 2, 221, "Tap a card or press B to resume", UI_RGB(0x64, 0x74, 0x8B));

         ui_present();
         redraw = false;
      }
      gspWaitForVBlank();
   }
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

    if "vc_handle_live_touch" in src:
        print("Already patched with 3DS Y GBA live touch VC UI.")
        return

    # 1. Disable startup GitHub update prompt inside standalone game CIAs
    if "static int opt_update = 1;" in src:
        src = src.replace("static int opt_update = 1;", "static int opt_update = 0;", 1)

    # 2. Inject minimalist HUD + live touch helpers right before hud_show()
    src = replace_once(
        src,
        "static void hud_show(void)\n{",
        VC_HUD_AND_MENU_HELPERS
        + "\nstatic void hud_show(void)\n{\n"
        + "   if (vc_standalone_mode)\n"
        + "   {\n"
        + "      if (!guide_shown && !bottom_lcd_off)\n"
        + "         vc_draw_minimal_hud();\n"
        + "      return;\n"
        + "   }",
        "hud_show",
    )

    # 3. Disable 10-second automatic bottom screen sleep in standalone mode
    #    (bottom screen stays responsive until user explicitly taps `LCD Off`)
    src = replace_once(
        src,
        "static void bottom_check_idle(void)\n{",
        "static void bottom_check_idle(void)\n{\n"
        "   if (vc_standalone_mode)\n"
        "      return;",
        "bottom_check_idle",
    )

    # 4. Route saves to writable SDMC and load clean display title in make_paths()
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

    # 5. Inject vc_standalone_menu() right before game_menu() and dispatch to it in standalone mode
    src = replace_once(
        src,
        "static bool game_menu(void)\n{",
        VC_MENU_IMPL
        + "\nstatic bool game_menu(void)\n{\n"
        + "   if (vc_standalone_mode)\n"
        + "      return vc_standalone_menu();",
        "game_menu",
    )

    # 6. Show minimalist live touch dock immediately at game startup (no "gpSP 3D" flash!)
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

    # 7. Route live bottom-screen touches to zero-pause virtual shortcuts in standalone mode
    #    and only wake a manually slept bottom LCD on a fresh tap (not the tail of the LCD Off tap!)
    wake_anchor = """      if (keys_held & KEY_TOUCH)
      {
         if (bottom_asleep)
         {
            bottom_wake();
            eat_touch = true;   /* the tap only wakes the bottom screen */
         }"""
    wake_patch = """      if (keys_held & KEY_TOUCH)
      {
         if (bottom_asleep && (hidKeysDown() & KEY_TOUCH))
         {
            bottom_wake();
            eat_touch = true;   /* the tap only wakes the bottom screen */
         }"""
    src = replace_once(src, wake_anchor, wake_patch, "run_game wake guard")

    touch_anchor = """      if (eat_touch)
         open_menu = false;"""
    touch_patch = """      if (vc_toast_frames > 0)
      {
         vc_toast_frames--;
         if (vc_toast_frames == 0)
            hud_now = true;
      }
      if (eat_touch || bottom_asleep)
         open_menu = false;
      else if (vc_standalone_mode && open_menu && !guide_shown)
         open_menu = vc_handle_live_touch(&hud_now);"""
    src = replace_once(src, touch_anchor, touch_patch, "run_game live touch")

    # 8. Ensure BOTH live on-screen Fast Forward toggle (`ff_on`) AND holding physical Y work!
    ff_anchor = """         else
            ff = (keys_held & keys_ff_mask()) != 0;"""
    ff_patch = """         else
            ff = ff_on || ((keys_held & keys_ff_mask()) != 0);"""
    src = replace_once(src, ff_anchor, ff_patch, "run_game fast forward")

    # 9. Auto-boot romfs:/game.gba directly in direct_launch_init()
    direct_anchor = """static void direct_launch_init(int argc, char **argv)
{
   const char *a = argc > 1 && argv ? argv[1] : NULL;
   static char from_file[512];"""
    direct_patch = (
        direct_anchor
        + """
   /* 3DS Y GBA: auto-boot embedded romfs:/game.gba with minimalist VC UI */
   if (R_SUCCEEDED(romfsInit()) && file_exists("romfs:/game.gba"))
   {
      snprintf(rom_path, sizeof(rom_path), "romfs:/game.gba");
      vc_standalone_mode = true;
      opt_bottom = 0;
      vc_load_title();
      direct_launch = direct_pending = true;
      return;
   }"""
    )
    src = replace_once(src, direct_anchor, direct_patch, "direct_launch_init")

    target.write_text(src, encoding="utf-8")
    print(f"Successfully patched {target} with live VC touch shortcuts + fixed Fast Forward.")


if __name__ == "__main__":
    main()
