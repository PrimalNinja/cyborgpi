# Cyborg Pi - a Raspberry Pi as a coprocessor (cosd)

Cyborg Pi is a project of its own: it was CyborgOS's `pi/` folder until 2026-12-03. It is not tied
to one machine or one system. Whatever has a byte stream to the Pi and speaks the protocol is a
client:

- an Amstrad CPC (a CPC-CPLink or CPLink2 card, or a serial line)
- a ZX Spectrum Next (its UART to the Pi Zero)
- the Pi itself, or a PC on the LAN (TCP: cosctl.js, the tests)
- other machines as their links are proven: `platforms/`

The clients that come with it are in `clients/`: `clients/unidos` (cyborgpi, a UniDOS node ROM for
a CPC - `cyborgpi.rom`; it was called Streamer - that gives Locomotive BASIC and BASIC5 the services as devices) and
`clients/ntc/examples` (fifteen NTC BASIC test programs for a CPC). CyborgOS is one more client.

What a client sees - game assets, storage, dumb devices and the Pi's shell, kept apart - is in
[docs/model.md](docs/model.md). Read that first.

The services a client asks for over its link to the Pi: STORE (tagged
data kept on the Pi), DISK (Pi volumes as drives, with random access), RUN (a command, its output back), TERM (the CPC as the Pi's terminal), ZOSCII (a scheme over a file, the keys, Diffie-Hellman: docs/zoscii.md), MATH
(a coprocessor), MIND (the generative model, natively), FLOAT (the coprocessor behind NTC's Float class), VDU (a full HD virtual display on the Pi's HDMI), VDP (the HDMI as a video chip: sprites, tiles, a bitmap layer), AUDIO. The protocol:
[docs/cyborgos-pi.md](docs/cyborgos-pi.md); the VDP: [docs/cyborgos-vdp.md](docs/cyborgos-vdp.md).

| File | What |
|---|---|
| `cosd.js` | the daemon: the link, the channels, the control channel |
| `proto.js` | the frames (shared with cosctl.js) |
| `svc/*.js` | the services |
| `svc/mind.js`, `ntck/` | MIND: the generative model (GEN.MDL, the Z80's k-trit GRU) run natively in C, byte-identical to the CPC; `ntck/` is the C runtime + Node binding (`cd ntck && sh build.sh`) |
| `web/vdu.html` | the virtual display's page: `mode=hd` displays and VDP displays are drawn by the page itself |
| `web/vdu.js`, `web/vdu.css` | RVDU's renderer, for `mode=cpc` displays. Copies of CyborgOS's `tools/vdu/vdu.js` and `vdu.css` (the master: nothing but CyborgOS feeds a `mode=cpc` display). Copy them again when CyborgOS changes them |
| `cplink-bridge.c` | the CPC-CPLink / CPLink2 card's GPIO to a TCP socket (C: Node is too slow a byte) |
| `cosctl.js` | a stand-in for the CPC: the protocol from any computer; a module for the tests |
| `test/run.js`, `test/vdp.js` | the tests: `node test/run.js` (66), `node test/vdp.js` (29) |
| `clients/` | the clients that come with Cyborg Pi: `unidos` (cyborgpi: `cyborgpi.rom`), `ntc/examples` (the NTC PI DEMOS) |
| `platforms/` | other machines' links, each with the smallest client |
| `docs/` | what a client sees (model.md), the protocol (cyborgos-pi.md), the VDP (cyborgos-vdp.md), build-info.txt, ANALYSIS.LOG |
| `INSTRUCTIONS.md` | setting a Pi up, step by step |

## On the Pi (Raspberry Pi OS)

```
sudo apt install nodejs mpg123 alsa-utils          # Node 14 or later; the players for AUDIO
cd cyborg-pi
cc -O2 -o cplink-bridge cplink-bridge.c            # the CPLink's GPIO (no library needed)
./cplink-bridge 7001 &                              # the FIFO on 127.0.0.1:7001, the Pi ROM on 7002
node cosd.js --link=cplink:7001                     # a CPC-CPLink
node cosd.js --link=cplink2:7001                    # a CPLink2: big answers through its Pi ROM
node cosd.js --link=serial:/dev/ttyAMA0:115200      # a serial line (the Next's Pi Zero, USIfAC)
```

The user needs the gpio group for /dev/gpiomem (the default pi user has it). Two cards on one CPC
(two Pis): each Pi runs its own bridge and cosd. The virtual display: a browser full screen on
the HDMI, e.g. `chromium-browser --kiosk http://localhost:8084/` (started at login); any browser
on the LAN can watch the same page.

To start them at boot, two systemd units (as the pi user):

```
# /etc/systemd/system/cplink-bridge.service      # /etc/systemd/system/cosd.service
[Service]                                        [Service]
ExecStart=/home/pi/cyborg-pi/cplink-bridge 7001  ExecStart=/usr/bin/node /home/pi/cyborg-pi/cosd.js --link=cplink2:7001
User=pi                                          User=pi
Restart=always                                   Restart=always
[Install]                                        [Install]
WantedBy=multi-user.target                       WantedBy=multi-user.target
```

`--no-run` keeps RUN and TERM off (no shell from the link). STORE keeps its tags in
`~/.cosd/store/<machine>/` (`--store=DIR`). The Pi volumes (DISK) are `/home/cyborgos/<volume>/`,
their mounts in `/home/cyborgos/volumes.json` (`--volumes=DIR`): run cosd as a user `cyborgos`
(`sudo adduser cyborgos; sudo adduser cyborgos gpio`), or give /home/cyborgos to the user it runs as.

## From a PC (no CPC needed)

In the cyborg-pi folder:

```
node cosd.js --link=tcp:7000 &
node cosctl.js time
node cosctl.js run "ls -l"
node cosctl.js store put hello.txt README.md
node cosctl.js math "sqrt(2) * 10"
node cosctl.js mind GEN 80 "For i = 1 To 10"       # models in ~/.cosd/models (--models=DIR)
node cosctl.js vol new games; node cosctl.js vol mount GAMES G; node cosctl.js vol find G:*.*
node cosctl.js term                     # a shell on the Pi in this terminal: Ctrl+] ends it
node cosctl.js vdu hd < picture.txt     # then http://localhost:8084/
```

(c) 2026 Cyborg Unicorn Pty Ltd - MIT License
