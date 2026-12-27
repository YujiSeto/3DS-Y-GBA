#!/usr/bin/env python3
"""
Surgically patches bheppe/gpsp-3d (gpsp3ds/source/main.c) so the compiled
3DS ARM11 executable (`gpsp_standalone.elf`) automatically boots an embedded
`romfs:/game.gba` in NATIVE_FIRM and persists SRAM/save-states cleanly to
`sdmc:/3ds/gpsp3d/saves/<save_id>.srm`.
"""

import pathlib
import sys


def main() -> None:
    if len(sys.argv) != 2:
        print("Usage: patch-gpsp-romfs.py <path/to/gpsp3ds/source/main.c>", file=sys.stderr)
        sys.exit(1)

    target = pathlib.Path(sys.argv[1])
    src = target.read_text(encoding="utf-8")

    if "romfs:/game.gba" in src:
        print("Already patched for romfs:/game.gba standalone boot.")
        return

    # 1. Disable startup GitHub update prompt inside standalone game CIAs
    update_anchor = "static int opt_update = 1;"
    if update_anchor in src:
        src = src.replace(update_anchor, "static int opt_update = 0;", 1)

    # 2. Ensure make_paths() routes saves to writable SDMC when ROM lives on read-only romfs:/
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

    # 3. Auto-boot romfs:/game.gba directly in direct_launch_init()
    direct_anchor = """static void direct_launch_init(int argc, char **argv)
{
   const char *a = argc > 1 && argv ? argv[1] : NULL;
   static char from_file[512];"""
    if direct_anchor not in src:
        raise RuntimeError(f"Could not find direct_launch_init anchor in {target}")

    direct_patch = (
        direct_anchor
        + """
   /* 3DS Y GBA: auto-boot embedded romfs:/game.gba in NATIVE_FIRM */
   if (R_SUCCEEDED(romfsInit()) && file_exists("romfs:/game.gba"))
   {
      snprintf(rom_path, sizeof(rom_path), "romfs:/game.gba");
      direct_launch = direct_pending = true;
      return;
   }"""
    )
    src = src.replace(direct_anchor, direct_patch, 1)

    target.write_text(src, encoding="utf-8")
    print(f"Successfully patched {target} for self-contained romfs:/game.gba boot.")


if __name__ == "__main__":
    main()
