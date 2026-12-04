# cyborgpi / BASIC5 - to do

Things to add when they are needed. They come from the old Streamer (_old) and since,
reworked to suit the way the Pi and cyborgpi work now: a device is opened, written (a stream, or
request lines) and read (answers, events); a named file in a device's root picks a target; a
control byte at the start of a stream sets what can't be named.

## The design (Cyborg Pi's docs/model.md), still to do here

- The drives: PI:<path> reaching the Pi's disk service (its volumes) as well as the store, as one
  tree; CAT through FIND.
- Sound as a dumb device: copy an mp3 to it and it plays (`audio:mp3`, if that is its name).
  MUSIC: today takes request lines and has folders by type.
- A copy done on the Pi when source and destination are both on the Pi (today the bytes come down
  to the CPC and go back up).
- The Pi's shell (the term and run services) as a device.
- The Pi's drive names listed, so a game is not given one of them as its name.

## Devices

- SPEECH: named targets in its root - SSA1, DKTRONIC, VOTRAX - so `|COPY,"BYTES.DAT","SPEECH:SSA1"`
  works with no control bytes. CAT SPEECH: lists them. Plain SPEECH: stays as now (SSA-1, &85 n
  to change it). Check UniDOS's |COPY to a device opens it with the name and writes through OutWrite.
- AUDIO (local DACs, no link needed): AMDRUM, AY8912 (samples through the AY), DIGBLAST, MMACHINE,
  ASIC (the Plus's DMA). Named targets in the root, the same as SPEECH. The sample rate: a control
  byte at the stream's start (the old Streamer had a fixed DAC_DELAY). Possibly targets of MUSIC
  rather than a device of their own - MUSIC already has the Pi's players as folders.
- PRINT: 7BIT, 8BIT printer ports on the CPC; and the Pi as a printer target (to a file / PDF /
  its own printer) the same way.
- MATH / FPU: the Pi's MATH (EVAL, BIG, XFORM) and FLOAT (OP, ARR, MAT) services through a device:
  request lines written, answers read. Worth it for batch work (arrays, matrices, 3D points) and
  for what BASIC5 can't do (BIG); a single operation is slower over the link than on the Z80.
  BASIC5's reals are 5-byte Locomotive format, not IEEE single: FLOAT's binary ops need a
  conversion each way (EVAL's text doesn't).
- TEXT / VDU (the old TEST's TXT2SCRN): text out to the Pi's VDU (its full HD virtual display),
  if wanted.

## Fixes / checks

- Device names over 6 letters (GRAPHICS, STREAMER) print out of line in UniDOS's |DRIVE (it pads
  names to 6). UniDOS's display, not cyborgpi - shorter names (GFX, STREAM) would get round it,
  but change what programs type.
- LOAD "SPEECH:" and LOAD "DFA:" (a device, no file name) give no error and an empty program.
  Check what BASIC 1.1 does; LOAD of a device should most likely fail ("file not found").
- PI: a timeout when the CPLink is there but the Pi isn't answering.
- streamer_test.py: its files are still named GRAPHICS/V9990/PATTERNS and GAMES/TERRASTR/...
  (names only; the CAT checks pass since the store's `fmt=cpc` listing, Cyborg Pi 20261203-2).
  Rename them to a game's folder (BALLS/R/...) when the test is next worked on.
- The file names: src/streamer.asm, test/streamer_test.py, docs/streamer.md, docs/streamer-rom.md
  still carry the old name; the device STREAMER: too (programs and BASIC5 open it by that name).

## BASIC5

- GOTO / GOSUB: on first run, replace the line number after the token with the line's place
  packed in its 2 bytes (14 bits: offset in the block; 2 bits: block 0-3; a second token for
  block 4), as BASIC 1.1 puts the address there. Turned back into line numbers before LIST,
  SAVE, editing and block moves. Today each jump goes through the 32-entry line cache.
- LOAD: the pass clearing BASIC 1.1's variable offsets uses the general token skipper (about 25
  frames on a 12K program): a small walker looking only for variable tokens.
- Bug: an ASCII program whose line numbers aren't in order (e.g. 3000 after 4980) crashes LOAD
  (the old build too).

- SAVE of a program over 16K (in more than one block) and MERGE / CHAIN are still a byte at a
  time.
- BASIC5's own VDP (ROM C): a first USE takes about a second (the image read from R: a byte at
  a time through ROM A, its code compiled).
- **ROM C, still to try:**
  - About 2,400 NOPs of each stamp are overhead (v_want, the list) against about 700 drawing.
  - The flyback step and ANIMATE both draw every sprite that moved: with 8 software balls the
    BASIC loop gets 3 passes a second.
  - `INC L` instead of `INC HL` where a row can't cross a 256-byte page. That needs a second
    copy of the code, picked when the sprite is drawn.
  - Byte-aligned sprites (no shifted copies), as INVASION's.
  - Masked drawing with the background saved, instead of XOR, for double buffering.
- The gate: each far call between BASIC5's ROMs goes through the firmware's KL CURR SELECTION
  and KL ROM SELECT twice, about 450 NOPs. A SPRITE statement makes about 5 calls from ROM B to
  ROM A, just reading its numbers.
- The interpreter, still slower than BASIC 1.1 on array code: 6 sprites' bounce IFs take 261
  ms a pass against 1.1's 170. Measured cost:
  - every variable and array is found by name each time (get_var_ref, find_array,
    match_name: about 15%);
  - the value stack's copies (push_fac, pop_arg: about 12%).
- The Pi's bitmap layer isn't cleared when GRAPHICS opens the display again (stamps stay).
- examples/balls: rewrite with the SPRITE / ANIMATE / HIT keywords.
