# cyborgpi - the ROM as it is (2026-12-01)

What build/cyborgpi.rom holds, device by device. src/streamer.asm is about 3.2K of the 16K ROM.
test/streamer_test.py (36 checks against a live cosd: the devices end to end, on a Z80 core
with the node's entries called as UniDOS calls them) and test/sprites (BASIC 1.1, UniDOS and the
ROM in the Caprice32 core with a cosd: the sprite files end to end) are the proof of each line
marked "tested".

## The devices (|DRIVE lists these)

```
   device     what                                                          tested
   GRAPHICS:  each line written opens the Pi's VDP (the channel before         yes
              closed); a .cfg copied there: |COPY,"x.cfg","graphics:x.cfg"
   STREAMER:  written: the VDP's commands (below #80) and the node's            yes
              opcodes (#80 up) on GRAPHICS:'s channel; read: events and
              answers, a line each
   SPEECH:    85 TARGET n, then allophones to the SSA-1 (&FBEE) or              yes (ports simulated;
              dk'tronics (&FBFE) card, or SC-01 phonemes to the Pi's votrax     the Pi live)
   MUSIC:     80 OPEN audio, then a line a request; read: the answers           yes
   ZOSCII:    80 OPEN zoscii, then a line a request; read: the answers          yes (BASIC5's tests)
   PI:path    the Pi's store as files: SAVE, LOAD, CAT, OPENOUT, OPENIN,        yes
              |COPY; LOAD"pi:" makes it the current drive
```

- **Any name on GRAPHICS:, STREAMER:, SPEECH: or MUSIC:** is the device itself. A SAVE's or
  copy's AMSDOS header written to a device is passed over (bytes 67-68 the sum of 1-66: a
  UniDOS copy marks byte 0). Into PI: a file is written as it comes, header and all.
- **STREAMER: commands:** each VDP command goes as one DATA frame; the node knows each one's
  length: 01-0F the first set (SEQ by its count), 10-1E the sprite-file set (USE by its len8),
  20 TILE, 21 TILEROW (its count), 30 TEXT (its len8), 40 / 41 SCROLL, 7F COMMIT; anything
  else a byte at a time (the Pi joins them). A command cut by a PRINT's end goes on with the next.
- **Reading back:** an OPENIN waits for one line; the reads after it take what has come, then
  give the end of the file (so a LINE INPUT never waits on the link for a line that may not
  come). Each line read goes back as credit.
- **No link:** Init clears the node's scratch and reads the link's status port; if it reads #FF
  (no CPC-CPLink, or an emulator without one) only SPEECH: is offered, so nothing waits on a link
  that isn't there. Init answers carry and A = 0 (no NVRAM, no RTC).
- **The node's opcodes** (any device's stream): 80 OPEN len text, 81 CLOSE, 82 RESET, 83 LIST,
  84 END, 85 TARGET n.

## The UniDOS entries

```
   Init, CheckDrive (by name, any case), GetStatus, GetName, GetDesc, GetFreeSpace (0),
   Examine / ExamineNext, InOpen / InRead / InClose, OutOpen / OutWrite / OutClose; the rest
   "not supported" (seek, rename, delete, dirs, format, dates, RTC, NVRAM)
```

## The link

&FD80 data, &FD81 status (bit 0 a byte waiting, bit 1 room) - the CPC-CPLink and CPLink2's FIFO
ports. The frames of cyborg-os/pi/proto.js, written and read a byte at a time; no RAM buffer;
the node's state is 96 bytes (the variables, then the tag being built), kept in the memory the ROM
reserves at boot as a background ROM (97 bytes below HIMEM: the state and a mark byte). UniDOS's
node private data holds where it is. For each node call the state is swapped into &B180 (UniDOS's
temp store) and back out on return, so nothing is kept at &BE80 (UniDOS's own buffer, and the
stack during UniTools' startup-device scan). GetFreeSpace keeps HL: UniDOS holds its buffer there.

## Not there

- The Pi's drives (its volumes) under PI:; a sound device that plays what is copied to it; a copy
  done on the Pi when both ends are on the Pi; the Pi's shell as a device (Cyborg Pi's
  docs/model.md).
- The CPC's own VDP (compiled sprites in BASIC5's S:, stamps and hardware sprites from R:) - the
  next step.
- The CPLink2's Pi ROM bulk path (a big answer read from &C000 with one LDIR).
- A VCPC: device (the vCPC on the Pi's slots as paths).
