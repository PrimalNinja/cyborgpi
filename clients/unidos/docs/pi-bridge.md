# cyborgpi and the Pi - how a Locomotive BASIC program uses Cyborg Pi

The Pi's services as UniDOS devices. A BASIC program writes commands into a device and reads
answers back from it, like a file. BASIC's OPENOUT / OPENIN / CLOSEOUT / CLOSEIN only choose
the stream; what opens or closes on the Pi is an opcode in the stream. docs/streamer.md has the
devices and every opcode.

## 1. The devices

```
   GRAPHICS:any      write   a line opens the Pi's VDP: "vdp profile=v9990 vsync=1 game=TITLE";
                             a .cfg copied there does the same
   STREAMER:any      write   the VDP's command bytes (below #80) and the node's opcodes (#80 up)
                     read    a line each: V n, HIT a b, EDGE id side, DIED id, DONE id,
                             HITS k r a b ..., OK n, ERR ...
   SPEECH:any        write   85 TARGET n, then allophones (0 SSA-1, 1 dk'tronics) or SC-01
                             phonemes (2: the Pi's votrax, after 80 OPEN votrax)
                     read    the Pi's answers (STATUS: ready / norom / off)
   MUSIC:any         write   80 OPEN audio, then a line a request
                     read    the answers; ENDED tag; POS s
   MUSIC:MP3/ 8BIT/ 4BIT/ SID/ AY38912/ VGM/ FM/ MOD/ MIDI/ GME/   music installed by type;
                             PLAY MUSIC/SID/X.SID plays it on the Pi. A player the Pi lacks:
                             ERR noplayer
   PI:path           both    the Pi's tagged store as files: SAVE, LOAD, OPENOUT / OPENIN, CAT,
                             |COPY; a folder is a tag's /; LOAD"pi:" makes it the current drive
```

## 2. The VDP from BASIC

```
   |COPY,"balls.cfg","graphics:balls.cfg"     the display (balls.cfg: vdp profile=v9990 game=BALLS)
   OPENOUT "STREAMER:CMD"
   PRINT #9,a$;                               a$ the command bytes, words low byte first:
                                              the first set (SPR, VEL, BOUNDS, ANIM, SEQ, PLAY ...:
                                              the Pi moves and animates them by itself) or the
                                              sprite-file set (USE, SHOW, MOVE, NEXT, HITRULE,
                                              HITS, ANIMATE ...: nothing happens until told)
   CLOSEOUT
   OPENIN "STREAMER:EVENTS"                   waits for one line; the reads after it take what
   LINE INPUT #9,e$                           has come, then the end of the file
   CLOSEIN
```

examples/VDPDEMO.BAS (the first set) and SPRITES.BAS (the sprite-file set) are whole ones.

## 3. Sprite files

A game's sprite files live on the Pi: its library PI:TITLE/R, its use list PI:TITLE/S. Install
once from a disc: `|COPY,"ball.spr","pi:balls/r/ball.spr"`, or LOAD"pi:balls/r" and copy drive
A: to it. USE copies a file from R to S the first time an ID uses it; UNUSE takes it out of S
when no ID uses it. tools/mkspr.js makes a .SPR from a PNG sheet.

## 4. Music, speech

```
   MUSIC:CMD    one line a PRINT #9: PLAY tag [seconds], LOOP tag [seconds], STOP, PAUSE, RESUME, SKIP n, SEEK s,
                LIST tags, NEXT, PREV, STATUS, VOL n (after CHR$(&80)+CHR$(5)+"audio")
   SPEECH:SAY   PRINT #9 CHR$(&85)+CHR$(0) then a string of allophone codes (CHR$(27)+CHR$(7)...)
                for the SSA-1 (CHR$(1): the dk'tronics card); CHR$(2) and SC-01 phoneme bytes for
                the Pi (after CHR$(&80)+CHR$(6)+"votrax"; the Pi needs SYS/SC01A.BIN in its store)
```

examples/MUSIC.BAS, SPEAK.BAS.

## 5. Not there yet

The Pi's drives under PI:, sound as a device that plays what is copied to it, a copy done on the
Pi, the shell as a device (Cyborg Pi's docs/model.md). A VCPC: device; the Pi's own SP0256 and the human-like voice; the CPLink2's bulk path.
