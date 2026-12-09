# CyborgOS and the Pi - the link protocol and its services

What a client sees on the Pi - game assets, storage, dumb devices and the shell - is in model.md.
This document is the link and the services under that.

Started 2026-10-27. The Pi as the CPC's (and the Next's) coprocessor: one link, many channels,
each to a service on the Pi. The Pi side is Cyborg Pi, this project (cosd.js, Node, no npm packages; cplink-bridge.c
for the CPLink's GPIO). The CPC side - C0 owning the link, a slot's channels through BDOS 131 ops -
is the next step.

## 1. The links

The protocol runs over any byte stream:

| Link | The CPC / Next side | The Pi side (cosd.js --link=) |
|---|---|---|
| CPC-CPLink (Julian has two: a Pi 3B, a Pi 4B) | &FD80 data, &FD81 status (bit 0 a byte waiting, bit 1 room to write), 16 byte FIFOs | `cplink:7001` - cplink-bridge on the GPIO |
| CPLink2 (github.com/rabs664/Amstrad-CPC-CPLink2) | the same ports, 1K FIFOs; status bits 2 / 3 are ROR1 / ROR2 (new data in Pi ROM 1 / 2, cleared when the CPC deselects that ROM), bits 4-7 the version (1); **the Pi ROM**: ROM 32 / 33 (&DFxx) read at &C000, 32K the Pi writes - bulk data at LDIR speed | `cplink2:7001` - big answers through the Pi ROM |
| USIfAC II, any serial line | &FBD0 / &FBD1 | `serial:/dev/ttyUSB0:115200` |
| the Next's Pi Zero | the Next's UART to the accelerator | `serial:/dev/ttyAMA0:115200` (the Zero's side) |
| tests, emulators | cosctl.js; 1984's USIfAC in TCP mode | `tcp:7000`, `tcp-connect:127.0.0.1:4001` |

The link layer is the only part that knows the card: the CPLink2's DMA successor (shown on the
CPC forum, not out yet) will be one more link, the protocol above it the same.

## 2. Frames

```
A5  chan  type  id  len-lo  len-hi  payload ...  check
```

- **chan**: 0 the control channel (always open), 1-254 the ones OPEN gave.
- **type**: 1 HELLO, 2 REQ, 3 RSP, 4 DATA, 5 EVT, 6 CLOSE, 7 CREDIT; + #80 **MORE** (more parts
  of this request or answer follow).
- **id**: a request's number, its answer carries it back (0 none) - several requests out at once.
- **check**: the low byte of the sum of chan ... the payload's last byte. A receiver hunts for A5,
  takes a frame whose length is in range and whose check is right, drops anything else (a serial
  line's noise) and looks for the next A5.
- **A payload** (REQ, RSP, EVT): text, then a 0 and binary data when there is any. Text is what an
  NTC BASIC program handles easily ("PUT scores.dat", "OK 15", "ERR notag x").
- **Parts**: a request or answer longer than the other side's frames goes in parts - each part
  the same text, a 0, the next piece of the data; MORE on every part but the last. Each part
  stands on its own (a CPC can save each piece as it comes).
- **Sizes**: HELLO says the longest payload each side takes (the CPC: max=256, say; the Pi 1024).

## 3. Flow control: credit

A CPC can't take everything at once: a slot reads its channel when it runs. So the Pi sends on a
channel only what the CPC said it has room for: OPEN's `credit=n` (1024 if not given), and each
CREDIT frame (2 bytes, little end first) adds to it - sent once the CPC has moved what came on.
A channel out of credit waits; the others go on (no channel holds up another). The CPC needs no
credit from the Pi: the Pi is quick.

## 4. The control channel (0)

| Request | Answer |
|---|---|
| (HELLO) `COS1 machine=cpc name=NAME max=256 cols=80 rows=24` | HELLO `COS1 cosd 0.1 max=1024 host=... link=... services=...` - name: the folder STORE keeps this machine's tags in |
| `PING` | `OK PONG` |
| `TIME` | `OK yyyy-mm-dd hh:mm:ss +zz:zz unix weekday` - the Pi's clock (NTP-set): a TIME source for CyborgOS |
| `INFO` | `OK cosd ... uptime= temp=` + the Pi's model |
| `LIST` | `OK n` + a line a service: `name ready|notyet about` |
| `OPEN service args` | `OK chan` / `ERR noservice` / `ERR notyet` |
| `CLOSE chan`, `CHANS` | `OK` / the open channels |

## 5. The services

| Service | What | Requests / data |
|---|---|---|
| **store** | tagged data kept on the Pi between boots - the CPC's own small file system there (a tag: 64 characters, `/` a folder; each machine its own) | `PUT tag`+data, `APPEND tag`+data, `GET tag [from [n]]`, `DEL tag`, `SIZE tag`, `LIST [prefix]`, `LIST folder/ fmt=cpc` (a CAT: `OK n`, then n 16-byte records for the folder's own entries - 11 characters the name as 8 + 3, 4 bytes the size low byte first, a flag byte, #10 a folder; `/` alone is the root) |
| **run** | a command run on the Pi, its output back - you type ls, the directory comes back | `RUN command` → parts `OUT`+output (MORE), then `OK exit=n`; `STOP` |
| **float** | the coprocessor behind NTC's Float class: IEEE single (and half), Fixed's scaled integers, whole arrays and matrix products in one request - the same answers as the class's Z80 engine (`pi/svc/float.js`) | `OP n` + A, B, C; `ARR eop es bk n` + scale, k, A, B; `MAT eop es r k c` + scale, A, B - answers `OK` + the result's bytes and an overflow byte |
| **term** | a shell on the Pi on a pseudo terminal the CPC's size - the CPC a dumb or VT52 terminal, in a slot, while the other channels go on | `OPEN term cols=80 rows=24 type=vt52`; DATA both ways; `EVT EXIT n` |
| **math** | a coprocessor | `EVAL expr` (floating point, functions), `BIG expr` (whole numbers of any size), `XFORM`+data (3D points through a 3 x 4 matrix, projected: the CPC draws, the Pi does the arithmetic) |
| **vdu** | the Pi's HDMI as a full HD virtual display; a web page in a full screen browser there (served on 127.0.0.1; another machine's browser only with cosd `--lan`) | `OPEN vdu` - RVDU's commands (CyborgOS's tools/vdu; the renderer is web/vdu.js here), drawn by vdu.js; `OPEN vdu mode=hd` - 1920 x 1080 itself: CLS, COLOR, FONT, TEXT, RECT, FILL, LINE, CIRCLE, IMG tag (a STORE tag: an image sent once, shown any time); EVT back: `TOUCH x y`, `KEY n` |
| **vdp** | the Pi's HDMI as a video display processor: a profile a target (v9938, v9990, zxn, md, pi720 / pi1080 / pi2160), a sprite table with movers, bounds, animation and collisions on the Pi, a tile layer and a bitmap (Layer 2) with the Next's cell flags and scroll, one command stream for every front - docs/cyborgos-vdp.md | `OPEN vdp profile=v9990 [vsync=1]`; REQ INFO, PATTERNS, PALETTE, CLEAR, STATE; DATA the commands; EVT V, HIT, EDGE, DIED |
| **audio** | music played on the Pi, by type: a tag under MUSIC/<type>/ (MP3, 8BIT, SID, VGM, FM, MOD, MIDI, GME, AY38912) plays with the Pi's player for it (mpg123, aplay, sidplayfp, vgmplay, adplay, xmp, fluidsynth, mpv - a process, invoked not linked); a new type is a folder and a player, no code change. PLAY tag [s], LOOP tag [s] (the track over and over until STOP or a PLAY), STOP, PAUSE/RESUME, SKIP, SEEK, LIST/NEXT/PREV, STATUS, VOL; EVT ENDED, POS | PLAY, LOOP, controls as the row says |
| **clock** | the time and date kept on the Pi, one clock for every machine. The time comes from a machine that knows it (SET) or from a clock chip on the Pi; never from the network unless cosd has `--ntp`. Until there is one of those the clock is not set (a Pi Zero has no clock chip) | `NOW` → `OK hh:mm:ss yyyy-mm-dd source` (source: set, rtc, ntp, held) or `ERR notset`; `SET hh:mm:ss yyyy-mm-dd` (either part alone keeps the other) → `OK hh:mm:ss yyyy-mm-dd set` |
| **net** | files carried over the Pi's network for a machine with none of its own: a file of the store sent to another machine or received from one, a ZOSCII MQ queue published to or fetched from. The Pi does the whole transfer; the bytes on the wire are those BASIC5 sends through an M4 (its docs/ZOSCII.md). OFF unless cosd has `--net` (README.md, "The network"): every request then answers `ERR The Pi's network is off` | `SEND kind address tag`, `RECV kind address tag`, `SWAP address mine peer`, `PUT address queue tag`, `GET address queue tag [after]` → `OK` (started); `STATE` → `OK busy`, `OK done [pointer]`, `ERR why`; `STOP`. One job a machine; it belongs to the machine, not the channel |
| disk | Pi volumes as CyborgOS drives with real random access (the Pi's file system, not AMSDOS: BDOS 33-36 work as on the RAM discs) - section 5a | `OPEN name [new]` → a handle, `READ h rec [n]` / `WRITE h rec`+128s, `SIZE h`, `CLOSE h`, `FIND pattern`, `ERA`, `REN`, `MKDIR`, `RMDIR`, `FREE` - 128-byte records, as the RAM disc driver; `VOLUMES`, `NEW`, `DROP`, `MOUNT`, `UNMOUNT` |
| plugin | not yet: code sent from the CPC / Next and loaded while its program runs (the Pi a real coprocessor - docs/cyborgos-hardware.md) | |
| rat, slot | not yet: RAT models, CyborgOS slots on the Pi, reached by the same names as the CPC's ports | |

Several at once: a terminal, the maths coprocessor, the display and STORE each on its channel,
over the one link.

## 5a. Pi volumes (Julian, 2026-10-27; the Pi side done: svc/disk.js - the CPC side, PIVOLUME and the drive driver, next)

- **On the Pi**: a volume is a folder, `/home/cyborgos/<volume>/` (cosd runs as the user
  `cyborgos`). `/home/cyborgos/volumes.json` keeps the list: each volume's name, mounted or not,
  its drive letter, read-only or not - so mounts persist across boots of both machines. Anything
  the Pi mounts (a USB stick, a NAS share) can be a volume: a link or a mount point in that folder.
- **On the CPC: PIVOLUME**, as RAMDISC sets up RAM discs:
  - `PIVOLUME` - the volumes, mounted ones with their letters
  - `PIVOLUME NEW name`, `PIVOLUME DROP name` (its files go: asked first)
  - `PIVOLUME MOUNT name X`, `PIVOLUME UNMOUNT X`
- **At the start** the Pi announces the mounted ones (after HELLO, an EVT `MOUNTED name X` each) and C0
  binds their letters: the drives are there with no command typed.
- **4 announced at the start** (a Pi): the limit is on the automatic mounts only, so the start
  doesn't fill the letters by itself; more can be mounted by hand (PIVOLUME MOUNT) while letters
  are free. CP/M programs see drives A-P (an FCB's drive is 1-16); CyborgOS's own letters go past
  that (Z:), so a Pi volume should take a letter in A-P for .COM programs to reach it. A letter a
  RAM disc or UniDOS has is refused (an announced one too: it stays unmounted, and is said so).
- Random access, long files, folders inside a volume (CD as on UniDOS), several CPCs (or the PC on
  the LAN, through a share) seeing the same files.
- The files: names 8.3 in capitals on the CPC's side; on the Pi found whatever their case, made in
  capitals; FIND lists only what a CP/M program can name (`a long name.text` is left out). READ
  pads a part record with ^Z (CP/M's text end); WRITE past the end grows the file (the gap 0s).
- From a PC: `node cosctl.js vol mount GAMES G`, `vol find G:*.*` ...

## 6. The CPLink2's Pi ROM: bulk data

On a `cplink2` link an answer whose data is more than two frames' worth (and 32K at most) goes
through the Pi ROM: cosd hands the data to cplink-bridge (its port + 1), which waits until the CPC
has read the last ROM data (RRD1 / RRD2), writes the new data (RNF high: to the ROM, from offset 0),
then the frame goes out with no data: `BULK n` then the answer's text (`BULK 3000 OK 3000`). The
CPC selects ROM 32 and then ROM 33 through &DFxx - both every time, whatever n is: the card marks
both as new after any write and the bridge waits for both to be read (RRD1, RRD2) before the next
one - and copies n bytes from &C000 - one LDIR,
instead of n FIFO reads.

## 7. The CPC side (next)

NTC's Float class already sends its work here when it can: its shim asks BDOS 131 op 40 (a
48-byte request block in the slot - the operation, A, B, C, and for arrays their addresses, sizes
and element operation). The vCPC answers op 40 on its host today. On a CPC, C0 owning the link
answers it by sending the float service an `OP` (the 12 bytes), an `ARR` or a `MAT` (the arrays
read out of the slot into the request's body, the answer's elements written back), so the
program never knows which machine did the sums. Until then C0 says 255 and the class uses its
Z80 engine.


- C0 owns the link (claimed CPLINK 0 / 1 by the system, or SERIAL n), sends HELLO at the start
  (its name: from a setting; max= the slot buffers' size), and moves frames between the link and
  the slots: BDOS 131 ops to OPEN a channel, send a REQ and wait for its answer (or poll), send
  DATA, read DATA / EVT, CLOSE. A slot's channels close when its program ends.
- A slot's buffer for each channel; CREDIT goes back as the slot reads.
- Commands to come: `PI` (PI TIME, PI LIST, PI RUN ls, PI GET / PUT tag file - STORE and the
  drives), `PITERM` (a slot as the Pi's terminal), RVDU and GUI writing to the Pi's display, the
  TIME command taking the Pi's time.
- The Next: the same over its UART to the Pi Zero.

## 7a. What the Pi needs (and what comes with it)

Node.js is vendored: 3p/nodejs/, beside cyborg-pi (22.23.4, the official arm64 and armv7l builds, MIT, with
SHA256SUMS); run.sh starts cosd with the one for the machine. Nothing is installed from the
network for the runtime. Still from the OS: a browser for the HDMI display (Chromium, on the
desktop image), aplay (in the OS) and mpg123 (apt) for MUSIC, gcc only if cplink-bridge is built
on the Pi rather than taken prebuilt. An install script and the boot-time services are to come.

## 8. Testing

`node test/run.js`: cosd started on a TCP link, every service asked through cosctl.js's
Client (standing in for the CPC), the answers checked - 30 tests: the parser in noise, HELLO,
TIME, LIST, STORE (parts both ways, paths kept in), RUN, MATH (EVAL, BIG, XFORM), TERM (a real
pty: its size, a command, its exit), VDU (the page, the lines to a viewer, a touch back), credit
(a channel held back until the CPC gives it room), and a cplink2 link (the test standing in for
the bridge: a big GET through the Pi ROM). cplink-bridge.c compiles here; it needs a Pi and the
card to run.
