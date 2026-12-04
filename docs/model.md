# Cyborg Pi - what a client sees

2026-12-03. The design as Julian set it out, and where the code stands against it. This is the
document to read first; the protocol (cyborgos-pi.md), the VDP (cyborgos-vdp.md) and cyborgpi's
own documents (clients/unidos/docs) are the detail.

Names: **Cyborg Pi** is this project (cosd and its services on the Pi). **cyborgpi** is its client
for a CPC with UniDOS: the node ROM `cyborgpi.rom` in clients/unidos. It was called Streamer.


## 1. Four kinds of thing

A client sees four kinds of thing on the Pi. They are kept apart.

### 1.1 Game assets

- Files that belong to a game, kept on the Pi under the game's name: `pi:<gamename>/<filename>`.
- Sprite files have two folders of their own: `pi:<gamename>/R`, the library (what was installed),
  and `pi:<gamename>/S`, the use list (what the VDP is allowed to load). USE takes a file from R
  into S; UNUSE takes it out when no sprite uses it. Whether and how a VDP loads what is in S is
  that VDP's own affair.
- Put there once, as part of installing the game. Nothing is sent to the Pi again in play.

### 1.2 Storage

- A filesystem: `PI:<path>`, files and folders as on any disc. LOAD, SAVE, OPENIN, OPENOUT,
  |COPY and CAT work on it.
- Technically this is the same thing as 1.1. A game's assets are just the folder named after the
  game. The difference is only how it is thought of: an installed game, or somewhere to keep
  files.

### 1.3 Dumb devices

- Somewhere to send a stream, like PRN: on Windows. A device keeps nothing and knows nothing; what
  is written to it goes to what is behind it.
- `graphics:<vdp>` is one: a pointer to a video device. It can be configured through itself: a
  line written to it (or a .cfg file copied to it) opens the display, e.g.
  `vdp profile=v9990 vsync=1 game=balls`.
- Sound is the same idea: copy an mp3 to an audio device (`audio:mp3`, if that is the name it
  gets) and it plays. Nothing is stored.
- Because all three kinds look like files, they join up by copying:
  - `|COPY,"title.mp3","audio:mp3"` plays a file from the CPC's disc
  - `|COPY,"title.mp3","pi:terrastr/title.mp3"` installs it as a game's asset
  - `|COPY,"pi:terrastr/title.mp3","audio:mp3"` plays the installed asset
- The last of those sends the bytes down to the CPC and back up, though both ends are on the Pi.
  That is accepted for now. Later the client can see that both ends are the Pi and have the Pi do
  the copy itself.

### 1.4 The Pi's shell

- A different thing altogether: the Pi's own Linux shell, given to a client on the host (the
  `term` and `run` services).
- It is not part of the filesystem below and is not held inside it. `cosd --no-run` turns it off.


## 2. One command line

- Stateful commands do not go to the devices. They go to one command line, shared by every device,
  and events and answers are read back from it.
- So the VDP is chosen once, through `graphics:`. After that a program sends the same commands to
  the same place whichever VDP is behind it.
- On a CPC today the command line is opened as `STREAMER:` (the VDP's opcodes below #80, cyborgpi's
  own from #80 up; V, HITS, TOUCH, OK and ERR lines read back).


## 3. The filesystem is a virtual root

- `PI:` is not the Pi. It is a root folder on the Pi that a client's paths are held inside: a path
  cannot climb out of it (`..` is refused).
- Inside the root nothing is policed. A program can read, write, rename and delete anything there.
  It is the owner's Pi and the owner's files, and a file manager has to be able to do all of it.
- Names are not policed either. If the Pi has a drive called `balls` and a game is called `balls`,
  they are the same place. The Pi's drive names (letters, or whatever they become) are to be listed
  in this document, and a programmer picks a game name that is not one of them.


## 4. Where the code stands

Done:

- `pi:<gamename>/...` as files through cyborgpi: SAVE, LOAD, OPENOUT, OPENIN, |COPY, and CAT
  (since 20261203-2: the store answers `LIST folder/ fmt=cpc` with 16-byte records).
- `graphics:` as a dumb device that configures the display; `STREAMER:` as the command line.
- The sprite-file commands in cyborgpi (USE, UNUSE, SHOW, HIDE, MOVE, NEXT, FREEZE, HITRULE, UNHIT,
  HITS, ANIMATE, BACK, AUTO, TOUCH, SPEED, STAMP, AREA, HOME): clients/unidos/docs/streamer.md.
- The shell, from a PC (cosctl) and from NTC BASIC (the examples PI06RUN and PI07TERM).

Not done, or still as it was before this design:

- **svc/vdp.js in this archive is older than cyborgpi.** It has the first set of opcodes only
  (01-0F, 20, 21, 30, 40, 41, 7F), and loads a display's patterns, tiles, bitmap and palette from
  `GRAPHICS/<PROFILE>/...` in the store when the display opens. Under this design there is no such
  place: assets are a game's, in `pi:<gamename>/`. cyborgos-vdp.md describes this older vdp.js.
- **The drives.** cyborgpi reaches the store only. The Pi's disk service (volumes mounted to
  letters, with OPEN, READ, WRITE, FIND, ERA, REN, MKDIR, RMDIR and FREE) is there and not yet
  used by cyborgpi. On the Pi the store (`~/.cosd/store/<machine>/`, a folder for each machine) and
  the volumes (`/home/cyborgos/<volume>/`, shared by every machine) are two roots; a client is to
  see one tree.
- **Sound as a dumb device.** `MUSIC:` today takes request lines (PLAY tag, VOL, PAUSE, SEEK ...)
  and has folders by type under it. A device that plays what is copied to it is not there.
- **The copy done on the Pi** when both ends are on the Pi.
- **The shell from BASIC through cyborgpi:** no device for it.
- **Older names still in use:** clients/unidos/examples/VDPDEMO.BAS (the first set of opcodes, no
  game), clients/unidos/test/streamer_test.py (its files are named GRAPHICS/V9990/PATTERNS and
  GAMES/TERRASTR/...: only names, any path is a path), NTC's Pi.cls (PatternTag, TilesTag) and the
  NTC examples PI14VDP and PI15TILE (the first set, assets by tag).
- **File names:** the source is still src/streamer.asm, its test test/streamer_test.py and its
  documents streamer.md and streamer-rom.md. Only the ROM and the name in the text have changed.

(c) 2026 Cyborg Unicorn Pty Ltd - MIT License
