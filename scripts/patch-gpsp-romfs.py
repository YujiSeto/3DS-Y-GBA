#!/usr/bin/env python3
"""
Surgically patches bheppe/gpsp-3d (`gpsp3ds/source/main.c`) for 3DS Y GBA
self-contained NATIVE_FIRM CIAs:
  1. Auto-boots embedded `romfs:/game.gba` directly without file browser.
  2. Persists SRAM and save states to writable `sdmc:/3ds/gpsp3d/saves/<save_id>.srm`.
  3. Reads the clean game title from `romfs:/title.txt`.
  4. Replaces the cluttered 6-tab developer menu & "gpSP 3D" HUD with a clean,
     minimalist Nintendo Virtual Console touch screen & 2x2 card pause menu.
"""

import pathlib
import sys


VC_HUD_AND_MENU_HELPERS = r"""
/* ---- 3DS Y GBA: Minimalist Virtual Console Standalone UI ---- */
static bool vc_standalone_mode = false;
static char vc_display_title[96] = "";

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

static void vc_draw_minimal_hud(void)
{
   const char *title = vc_display_title[0] ? vc_display_title : (rom_name[0] ? rom_name : "GBA Game");
   const uint16_t bg_top = UI_RGB(0x0D, 0x10, 0x1A);
   const uint16_t bg_bot = UI_RGB(0x07, 0x09, 0x10);
   const uint16_t accent = UI_RGB(0x63, 0x66, 0xF1);
   const uint16_t cyan   = UI_RGB(0x22, 0xD3, 0xEE);
   const uint16_t card   = UI_RGB(0x14, 0x19, 0x26);
   const uint16_t border = UI_RGB(0x26, 0x30, 0x48);

   ui_vgradient(0, 0, UI_W, UI_H, bg_top, bg_bot);
   ui_fill(0, 0, UI_W, 2, accent);

   if (ui_text_w(&ui_font_bold, title) <= UI_W - 36)
      ui_text_center(&ui_font_bold, UI_W / 2, 86, title, UI_RGB(0xF1, 0xF5, 0xF9));
   else
      ui_text(&ui_font_bold, 18, 86, title, UI_RGB(0xF1, 0xF5, 0xF9), UI_W - 36);

   if (ff_on)
   {
      ui_rrect(UI_W / 2 - 66, 122, 132, 28, 14, UI_RGB(0x0F, 0x2A, 0x38));
      ui_rrect_outline(UI_W / 2 - 66, 122, 132, 28, 14, 1, cyan);
      ui_text_center(&ui_font_small, UI_W / 2, 129, "Fast Forward  >>", cyan);
   }
   else
   {
      ui_rrect(UI_W / 2 - 70, 122, 140, 28, 14, card);
      ui_rrect_outline(UI_W / 2 - 70, 122, 140, 28, 14, 1, border);
      ui_text_center(&ui_font_small, UI_W / 2, 129, "Tap screen for menu", UI_RGB(0x94, 0xA3, 0xB8));
   }
   ui_present();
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
      { 165, 116, 141, 56 }, /* 3: Fast Forward */
      {  14, 182,  92, 30 }, /* 4: Reset */
      { 114, 182,  92, 30 }, /* 5: Screen Off */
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
         config_save();
         if (audio_ok)
            ndspChnSetPaused(0, false);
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
               config_save();
               if (audio_ok)
                  ndspChnSetPaused(0, false);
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
                  config_save();
                  if (audio_ok)
                     ndspChnSetPaused(0, false);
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
            case 3: /* Fast Forward */
               if (!ff_on)
               {
                  ff_on = true;
                  opt_ff_speed = 1; /* 2x */
               }
               else if (opt_ff_speed == 1)
                  opt_ff_speed = 2; /* 3x */
               else if (opt_ff_speed == 2)
                  opt_ff_speed = 0; /* Max */
               else
                  ff_on = false;
               snprintf(toast, sizeof(toast), "Speed: %s", ff_on ? speed_labels[opt_ff_speed] : "Normal 1x");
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
                  config_save();
                  if (audio_ok)
                     ndspChnSetPaused(0, false);
                  return true;
               }
               break;
            case 5: /* Sleep Bottom LCD */
               opt_bottom = 2;
               bottom_lcd_off = true;
               lcd_backlight(false);
               config_save();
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
            const char *titles[4] = { "Save State", "Load State", "Display", "Speed" };
            char subs[4][24];
            uint16_t accents[4] = { c_indigo, c_cyan, c_green, c_amber };
            bool has_state = state_exists(opt_slot);
            snprintf(subs[0], sizeof(subs[0]), "Quick save");
            snprintf(subs[1], sizeof(subs[1]), "%s", has_state ? "Resume saved" : "Empty");
            snprintf(subs[2], sizeof(subs[2]), "%s", size_labels[opt_display]);
            snprintf(subs[3], sizeof(subs[3]), "%s", ff_on ? speed_labels[opt_ff_speed] : "Normal 1x");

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


def main() -> None:
    if len(sys.argv) != 2:
        print("Usage: patch-gpsp-romfs.py <path/to/gpsp3ds/source/main.c>", file=sys.stderr)
        sys.exit(1)

    target = pathlib.Path(sys.argv[1])
    src = target.read_text(encoding="utf-8")

    if "vc_standalone_menu" in src:
        print("Already patched with 3DS Y GBA minimalist VC UI.")
        return

    # 1. Disable startup GitHub update prompt inside standalone game CIAs
    if "static int opt_update = 1;" in src:
        src = src.replace("static int opt_update = 1;", "static int opt_update = 0;", 1)

    # 2. Inject minimalist HUD helpers right before hud_show()
    hud_anchor = "static void hud_show(void)\n{"
    if hud_anchor not in src:
        raise RuntimeError(f"Could not find hud_show anchor in {target}")
    src = src.replace(
        hud_anchor,
        VC_HUD_AND_MENU_HELPERS
        + "\nstatic void hud_show(void)\n{\n"
        + "   if (vc_standalone_mode)\n"
        + "   {\n"
        + "      if (!guide_shown && !bottom_lcd_off)\n"
        + "         vc_draw_minimal_hud();\n"
        + "      return;\n"
        + "   }",
        1,
    )

    # 3. Route saves to writable SDMC and load clean display title in make_paths()
    make_paths_anchor = '   snprintf(rom_dir, sizeof(rom_dir), "%.*s", (int)dl, rom_path);'
    if make_paths_anchor not in src:
        raise RuntimeError(f"Could not find make_paths anchor in {target}")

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
    src = src.replace(make_paths_anchor, make_paths_patch, 1)

    # 4. Inject vc_standalone_menu() right before game_menu() and dispatch to it in standalone mode
    menu_anchor = "static bool game_menu(void)\n{"
    if menu_anchor not in src:
        raise RuntimeError(f"Could not find game_menu anchor in {target}")
    src = src.replace(
        menu_anchor,
        VC_MENU_IMPL
        + "\nstatic bool game_menu(void)\n{\n"
        + "   if (vc_standalone_mode)\n"
        + "      return vc_standalone_menu();",
        1,
    )

    # 5. Auto-boot romfs:/game.gba directly in direct_launch_init()
    direct_anchor = """static void direct_launch_init(int argc, char **argv)
{
   const char *a = argc > 1 && argv ? argv[1] : NULL;
   static char from_file[512];"""
    if direct_anchor not in src:
        raise RuntimeError(f"Could not find direct_launch_init anchor in {target}")

    direct_patch = (
        direct_anchor
        + """
   /* 3DS Y GBA: auto-boot embedded romfs:/game.gba with minimalist VC UI */
   if (R_SUCCEEDED(romfsInit()) && file_exists("romfs:/game.gba"))
   {
      snprintf(rom_path, sizeof(rom_path), "romfs:/game.gba");
      vc_standalone_mode = true;
      vc_load_title();
      direct_launch = direct_pending = true;
      return;
   }"""
    )
    src = src.replace(direct_anchor, direct_patch, 1)

    target.write_text(src, encoding="utf-8")
    print(f"Successfully patched {target} with minimalist VC menu + romfs:/game.gba auto-boot.")


if __name__ == "__main__":
    main()
