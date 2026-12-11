# cyborgpi - a UniDOS node: devices as paths (it was called Streamer)

Part of Cyborg Pi (clients/unidos): the Pi's client for a CPC with UniDOS. It was in BASIC5, and in NTC
before that. The ROM it builds is build/cyborgpi.rom (it was streamer.rom). The source, the test and two
documents still carry the old name in their file names (src/streamer.asm, test/streamer_test.py,
docs/streamer.md, docs/streamer-rom.md), and the command line is still the device STRM:.
What a client sees on the Pi, and how the devices here fit it: ../../docs/model.md.

The node ROM that gives Locomotive BASIC (1.1 or BASIC5, and any CPC program) the Pi's services
as UniDOS devices, written to and read from like files: GFX: (the display's configuration),
STRM: (the VDP's commands and events), SPCH:, MUS: and ZSC: (live endpoints) and PI:
(the Pi's store as files).

- src/       the node's source (Z80, sjasmplus)
- build/     build.bat and the ROM output (cyborgpi.rom)
- docs/      streamer.md (how to use it), streamer-rom.md (what the ROM holds), pi-bridge.md,
             ANALYSIS.LOG, ref/ (UniDOS, UniDOS Albireo, UniDOS M4)
- examples/  VDPDEMO (a bouncing sprite), SPRITES (sprite files: USE, HITS, ANIMATE), SPEAK, MUSIC,
             ZOSCII (a message encoded and restored on the Pi)
- tools/     mkspr.js: a .SPR sprite file (the Pi VDP's form) from a PNG sheet
- test/      nopi.tst (the ROM fitted and no Pi: its top says how it is run);
             streamer_test.py (the node against a live cosd on a Z80 core); sprites/ (BASIC 1.1
             + UniDOS + the ROM in the Caprice32 core with a cosd: e2e.tst)
- _old/      the 2023 node as it was

## Test

    python3 test/streamer_test.py      (36 checks; needs node and the z80 Python module; it starts
                                        the cosd of this Cyborg Pi - COS_PI= names another)
    cd test/sprites && python3 <basic5>/tools/b5run.py e2e.tst out.txt --disc=e2e.dsk
        --rom=6:unidos.rom,5:../../build/cyborgpi.rom --cosd=../../../.. --png=e2e
    (b5run.py is BASIC5's test runner: basic5/tools; --cosd is this Cyborg Pi's folder)
