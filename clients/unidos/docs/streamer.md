# cyborgpi - a UniDOS node: devices as paths

(It was called Streamer. Cyborg Pi's docs/model.md has the design these devices follow.)

The Pi's services (Cyborg Pi: cosd - its vdp, audio, votrax and store services) as UniDOS
devices on a CPC with a CPC-CPLink (or CPLink2). A Locomotive BASIC program (1.1 or BASIC5)
writes and reads them like files.

## The devices

Any file name on GRAPHICS:, STREAMER:, SPEECH: or MUSIC: is the device itself, so a copy to it
works: `|COPY,"balls.cfg","graphics:balls.cfg"`. (UniDOS needs a name: a copy to the bare
`graphics:` is Bad command.)

```
   GRAPHICS:  the display's configuration. Each line written is the text that opens the Pi's
              VDP: "vdp profile=v9990 vsync=1 game=BALLS". A .cfg copied there sets the display
              (the channel open before is closed first).
   STREAMER:  the stateful side. Written: the VDP's command bytes (below #80) and the node's own
              (#80 up), on the channel GRAPHICS: opened. Read: its events and answers, a line each.
   SPEECH:    a live endpoint: 85 TARGET n first (0 SSA-1 card, 1 dk'tronics card, 2 VOTRAX on
              the Pi), then the bytes: allophones to a card, or SC-01 phonemes to the Pi.
   MUSIC:     a live endpoint: 80 OPEN "audio" first, then a line a request to the Pi's audio
              service (PLAY tag, STOP, VOL n, STATUS); read: the answers.
   ZOSCII:    the same for the Pi's zoscii service (80 OPEN "zoscii" first; Cyborg Pi's
              docs/zoscii.md): BASIC5's KEY commands use it, and MUSIC: keeps its own channel.
   PI:path    the Pi's tagged store as files (SAVE, LOAD, CAT, OPENOUT, OPENIN, |COPY); a folder
              is a tag's /. LOAD"pi:" makes it the current drive.
```

How they fit the design (Cyborg Pi's docs/model.md):

- **GRAPHICS:, SPEECH: and MUSIC: are dumb devices.** They keep nothing. GRAPHICS: only points at
  a video device, and is how that device is configured.
- **STREAMER: is the command line**, the one place stateful commands go, whichever video device
  GRAPHICS: set up.
- **PI: is the filesystem**, a root folder on the Pi. A game's assets are the folder named after
  the game (`pi:balls/...`, its sprite files in `pi:balls/r` and `pi:balls/s`); anything else kept
  there is just files. Nothing inside the root is policed and a path cannot leave it.
- **Not there yet:** the Pi's drives (its volumes) under PI:, a sound device that plays what is
  copied to it, a copy done on the Pi when both ends are on the Pi, and the Pi's shell as a device.
  MUSIC: is still a line-a-request device with folders by type.

BASIC's OPENOUT / OPENIN / CLOSEOUT / CLOSEIN only choose the stream; nothing opens or closes on
the Pi by them. A SAVE's or a copy's AMSDOS header written to a device itself is passed over;
one written into PI: is kept as part of the file.

## The node's opcodes

Written into STREAMER:, SPEECH: or MUSIC: like any command:

```
   80 OPEN len8 text   the device's channel to the service named; the answer OK n (or ERR) read
                       back; for the VDP the node sends the stream's version byte
   81 CLOSE            the channel closed on the Pi
   82 RESET            closed, HELLO said again at the next OPEN
   83 LIST             the Pi's services as lines to read back
   84 END              an asset's last part sent now
   85 TARGET n         SPEECH: 0 SSA-1, 1 dk'tronics, 2 VOTRAX
```

## The VDP's commands

Below #80 every byte written to STREAMER: is the VDP's (cyborgos-vdp.md section 4): each command
goes as one DATA frame (a command cut by a PRINT's end: its first part goes, the rest with the
next PRINT). Words are low byte first. The node knows each command's length:

```
   01 SPR ... 0F PLAY       the first set: SPR, POS, PAT, SHOW, VEL, BOUNDS, CLASS, KILL, ANIM, BOX,
                            FLAGS, SEQ (its count byte), PLAY
   10 HITBOX  id x8 y8 w8 h8                       a sprite's hit box
   11 USE     first last len8 name                 the IDs show sprite file name (.SPR added)
   12 UNUSE   first last
   13 SHOW    first last flags8 x y                visible (flags bit 0: at x, y)
   14 HIDE    first last
   15 MOVE    first last dx dy
   16 NEXT    first last step                      the sequence from step (1 up)
   17 FREEZE  first last flags8 frame              stopped (flags bit 0: on frame)
   18 HITRULE n8 fromfirst fromlast tofirst tolast method8
                                                   rule n: 0 own boxes, 1 whole, 2 hit boxes;
                                                   bit 7: does not pass
   19 UNHIT   n8                                   (0: every rule)
   1A HITS                                         the rules tested now: a HITS line to read back
   1B ANIMATE                                      the frame: explicit sprites step, all drawn
   1C BACK    first last                           back where they were at the last ANIMATE
   1D AUTO    first last on8                       1 autonomous, 0 explicit
   1E TOUCH   a b                                  a TOUCH a b 1 / 0 line to read back (they touch)
   1F SPEED   first last vx16 vy16 edge8           autonomous movement (16ths of a pixel a frame); edge
                                                   0 none, 1 wrap, 2 hide, 3 stop, 5 bounce
   0A STAMP   first last                           their frames drawn into the bitmap layer where they are
                                                   (used sprites, shown or not)
   0B AREA    x0 y0 x1 y1 (words, pixels)          where the edge rules keep USE sprites (x1, y1: the
                                                   first pixel outside; all 0: the screen)
   22 HOME    first last target16 speed8           they head for sprite target (0: no more) at speed
                                                   (16ths of a pixel a frame, each axis)
   20 TILE, 21 TILEROW (its count byte), 30 TEXT (its len8), 40 SCROLL, 41 SCROLLV, 7F COMMIT
```

The sprite files: a game's library is PI:TITLE/R and its use list PI:TITLE/S. Install once with
`|COPY,"ball.spr","pi:balls/r/ball.spr"` (or LOAD"pi:balls/r" and copy A: to B:), open the VDP
with `game=BALLS` in the .cfg, and USE copies a file from R to S the first time. tools/mkspr.js
makes a .SPR from a PNG sheet.

## Reading back

OPENIN on STREAMER:, SPEECH: or MUSIC:, then LINE INPUT #9: an event or an answer a line (V n,
HIT a b, EDGE id side, DIED id, DONE id, HITS k r a b ..., TOUCH a b t, OK ..., ERR ...).

- **The OPENIN waits** for one line.
- **The reads after it** take what has already come, then give the end of the file: a LINE INPUT
  never waits on the link for a line that may not come. To read on, CLOSEIN and OPENIN again.

```
   100 OPENIN "streamer:x"
   110 LINE INPUT #9,e$: IF LEFT$(e$,4)<>"HITS" THEN 110
   120 CLOSEIN
```

Each line read goes back to the Pi as credit, so the Pi's queue, not the link's 16-byte FIFO,
holds what arrives between reads.

## The link

&FD80 data, &FD81 status (bit 0 a byte waiting, bit 1 room to write). HELLO goes once, before
the first frame.

## Build and install

build/build.bat (sjasmplus) makes build/cyborgpi.rom, 16K. Put it in a ROM slot as any UniDOS
node; |DRIVE lists GRAPHICS, STREAMER, SPEECH, MUSIC, ZOSCII and PI.
