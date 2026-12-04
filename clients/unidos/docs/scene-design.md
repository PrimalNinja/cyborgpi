# Sprites on cyborgpi's VDPs (design, 2026-12-01)

Sprites for every VDP cyborgpi drives - the Pi's emulated VDPs, the CPC's own screen and the
6128 Plus. This is cyborgpi's level: UniDOS and BASIC 1.1 can drive it with PRINT #9 (the Pi's
VDPs only: the CPC's and the Plus's need BASIC5's R: and S:). BASIC5 adds statements for it.
Nothing here is built yet.

## 0. cyborgpi's devices

```
   GRAPHICS:   the display's configuration, as a graphics card's: which VDP and how it's set
               up (the Pi's profile and resolution, vsync; the CPC's mode, one screen or two).
               A .cfg copied there sets it: |COPY,"pi1080.cfg","graphics:"
   STREAMER:   where the stateful logic is: the commands (section 5), the scene files, the
               hits read back. The commands go to whichever display GRAPHICS: last set up.
   SPEECH:     a live endpoint: what's written is spoken at once (|COPY,"intro.txt","speech:")
   MUSIC:      a live endpoint: what's written is played at once (|COPY,"tune.mp3","music:")
   PI:         the Pi's storage as a drive (what STORE: is now): PI:/GAMETITLE/R and S, any
               folders. Made the current drive with LOAD "pi:/..." like any UniDOS device.
```

GRAPHICS:'s profile folders (V9990, V9938, ZXNEXT, MD, PINATIVE) and its CMD go: GRAPHICS:
only configures the display, and the sprite files are in R and S. SPEECH: and MUSIC: are plain
redirection - no setup, no state, an ordinary copy works - and stay so; a controlled music
engine like the VDP could come later through STREAMER:. UniDOS holds a file's output until it's
closed, so a live endpoint acts at CLOSEOUT (or at the end of a copy).

## 1. The idea

- **Every target is a VDP.** The program never draws: it tells the VDP what it wants, and the
  VDP draws. The same commands work on every VDP; only the sprite files differ.
- **R holds the files, S is what the VDP uses.** A VDP only ever takes from S. S holds one copy
  of each graphic in use and an entry for each sprite ID - nothing else.
- **Names only when a sprite is set up.** After USE, everything is sprite IDs and rule numbers.
- **Status, then output.** Most commands only change a sprite's status; nothing is drawn until
  ANIMATE.
- **No main RAM.** HIMEM isn't lowered.

## 2. Where things are

```
              R: the files                     S: what the VDP uses
   the Pi     PI:/GAMETITLE/R                  PI:/GAMETITLE/S
   the CPC    R: - BASIC5's data memory         S: - BASIC5's S: drive
```

- **The Pi:** each game has its own folder, so its files stay installed. Installing is a copy:
  B: made PI:/GAMETITLE/R (`LOAD "pi:/gametitle/r"` makes it the current drive, as UniDOS does
  for any device), then the game's files copied from A: to B:. Done once.
- **The CPC:** nothing is installed. The game's files are put in R: for the session. The CPC's
  and the Plus's VDPs need BASIC5 (under BASIC 1.1 there's no R: or S:).
- **S is filled by the VDP, not the program:** USE copies a graphic from R into S (on the Pi at
  the Pi's end - nothing crosses the link).

## 3. Sprite files

A sprite is one file, `NAME.SPR`, holding everything about it: its graphic, its size, its frames,
its frame sequence (a frame number per step; 0 stops it, -n goes back to step n), how long each
step lasts, its hit box. Each VDP takes its own form of the graphic: the CPC compiled sprites,
the Plus those and the ASIC's pixels, the Pi what its emulated VDP draws.

**The Plus has hardware and software sprites:** the ASIC's 16 hardware sprites and the CPC's
compiled sprites drawn into the screen. The VDP gives a hardware sprite to a sprite that can have
one while one is free, and draws the rest as software. The CPC's VDP is the Plus's without the
hardware sprites.

## 4. Choosing the VDP

GRAPHICS: is configured once with a .cfg (V9990, V9938, ZXN, MD, the Pi's own, CPC, ASIC, and
how each is set up). A game ships a .cfg per display. The commands are written to STREAMER:
whatever the display, so the program never names one.

## 5. The commands

`ids` is one sprite ID or a range (`2-21`). IDs are the program's own: as many as it wants.

```
   USE ids,name           sprites ids show that sprite file. Its graphic is copied into S the
                          first time it's used; every ID using it shares the one copy. USE on an
                          ID already in use replaces what it was.
   UNUSE [ids]            those IDs freed (none given: all). A graphic no ID uses leaves S.
   SHOW ids[,x,y]         visible (at x, y if given)
   HIDE ids               not visible
   MOVE ids,dx,dy         moved by dx, dy
   NEXT ids,frame         the next frame is step 'frame' of its sequence; it animates from there
   FREEZE ids[,frame]     its sequence stopped, held on 'frame' if given, else where it is
   HIT n,from,to,BB|HB    rule n: sprites 'from' tested against sprites 'to' (IDs or ranges:
                          one to one, one to many, many to many). BB: the whole sprite's box.
                          HB: each sprite's hit box. HIT on a number already in use replaces it.
   UNHIT [n]              rule n off (none given: all)
   HIT                    the live rules tested now; what they find written to the hits
   ANIMATE                the output: every animating sprite one step on its sequence, then
                          every visible sprite drawn
```

**The hits** are read back as lines of `rule,a,b`: rule n found sprite a touching sprite b. None
found: no lines.

## 6. A game

**Setup**

```
   USE 1,MAN.SPR              sprite 1 is the man (his graphic into S)
   USE 2-21,GHOST.SPR         sprites 2-21 are ghosts (one ghost graphic in S)
   SHOW 1,100,150
   SHOW 2-21
   NEXT 2-21,1                the ghosts' sequences running from step 1
```

**Each frame**

```
   MOVE 1,dx,dy               the man moved
   HIT 5,1,5,HB               rule 5 live: the man against ghost 5 (ghost 5 came near)
   UNHIT 9                    rule 9 off (ghost 9 went far away)
   HIT                        the live rules tested
   (the game reads the hits: rule 5, the man touched ghost 5)
   NEXT 5,9                   ghost 5's next frame is step 9: its death
   ANIMATE                    stepped and drawn - ghost 5 starts dying this frame
```

The game decides between HIT and ANIMATE what a hit means: die, bounce, score or nothing. Which
rules are live is the game's choice too: in a game full of robots, only the ones near the
player need a rule.

**Next level**

```
   UNHIT
   UNUSE 2-21                 the ghosts gone; their graphic out of S
   USE 2-31,ROBOT.SPR         30 robots, one robot graphic
   SHOW 2-31
   NEXT 2-31,1
```

## 7. On each VDP

- **The CPC:** a sprite's graphic is a compiled sprite that draws by XOR. ANIMATE draws on the
  screen not being shown and switches the screens itself (double buffered), so the player never
  sees a sprite taken off and put back; a sprite that hasn't moved or changed isn't touched.
  With one screen it's done in place.
- **The Plus:** hardware sprites set in the ASIC; the rest drawn as on the CPC.
- **The Pi:** the emulated VDP draws, as now.

## 8. To settle

- The `.SPR` file's layout, and each VDP's form of the graphic in it.
- What a .cfg holds for each display.
- How the commands are coded in the stream (kept short: numbers, not text, while the game runs).
- The hits' layout for reading back.
