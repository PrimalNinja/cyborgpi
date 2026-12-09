# Cyborg Pi - a Raspberry Pi as a coprocessor (cosd)

Cyborg Pi is a project of its own: it was CyborgOS's `pi/` folder until 2026-12-03. It is not tied
to one machine or one system. Whatever has a byte stream to the Pi and speaks the protocol is a
client:

- an Amstrad CPC (a CPC-CPLink or CPLink2 card, or a serial line)
- a ZX Spectrum Next (its UART to the Pi Zero)
- the Pi itself (TCP on 127.0.0.1: cosctl.js, the tests); a PC on the network only if the
  network is turned on (see "The network")
- other machines as their links are proven: `platforms/`

The clients that come with it are in `clients/`: `clients/unidos` (cyborgpi, a UniDOS node ROM for
a CPC - `cyborgpi.rom`; it was called Streamer - that gives Locomotive BASIC and BASIC5 the services as devices) and
`clients/ntc/examples` (fifteen NTC BASIC test programs for a CPC). CyborgOS is one more client.

What a client sees - game assets, storage, dumb devices and the Pi's shell, kept apart - is in
[docs/model.md](docs/model.md). Read that first.

The services a client asks for over its link to the Pi: STORE (tagged
data kept on the Pi), DISK (Pi volumes as drives, with random access), RUN (a command, its output back), TERM (the CPC as the Pi's terminal), ZOSCII (a scheme over a file, the keys, Diffie-Hellman: docs/zoscii.md), MATH
(a coprocessor), MIND (the generative model, natively), FLOAT (the coprocessor behind NTC's Float class), VDU (a full HD virtual display on the Pi's HDMI), VDP (the HDMI as a video chip: sprites, tiles, a bitmap layer), AUDIO, CLOCK (the time and date, given by a machine or an RTC), NET (files carried over the Pi's network; off unless asked for). The protocol:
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
| `test/run.js`, `test/vdp.js` | the tests: `node test/run.js` (71), `node test/vdp.js` (29) |
| `test/audio.js`, `test/clock.js`, `test/zoscii.js`, `test/votrax.js` | a service each: audio (27, with stand-in players), clock (21), zoscii (36), votrax (3; needs 3p's Votrax) |
| `test/netsvc.js` | the net service (23): off without `--net`; with it, two Pis on one computer send, receive and swap, and a stand-in queue server |
| `test/net.js` | the network is off unless asked for (12): with the default options nothing listens off 127.0.0.1 and nothing connects out, read from the kernel's own tables |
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
the HDMI, e.g. `chromium-browser --kiosk http://localhost:8084/` (started at login). The page is
served on 127.0.0.1 only: a browser on the Pi sees it, a browser on another machine does not
(unless `--lan` is given: "The network").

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

## The network

Cyborg Pi does not need a network, and by default it uses none. Each use of the network is a
feature that is OFF until the person running the Pi turns it on with its option. Each one is a
security risk: read what it opens before giving it. With no option given:

- cosd listens on 127.0.0.1 only (the `tcp:` link, the virtual display's page on 8084);
- cosd connects to 127.0.0.1 only (cplink-bridge, a `tcp-connect:` link);
- no service fetches from or sends to the network (NET answers `ERR The Pi's network is off`);
- nothing fails for want of a network.

`node test/net.js` checks the first three from the kernel's tables.

| option | what it opens | the risk |
|---|---|---|
| `--lan` | Every listener of cosd on every address of the Pi and not 127.0.0.1 only: a `--link=tcp:PORT` link, and the virtual display's page (`--vdu`, 8084). Also lets a `--link=tcp-connect:HOST:PORT` link go to a host that is not the Pi itself. | Any machine that can reach the Pi can open the link and use every service: read, write and delete the store and the Pi volumes, and (unless `--no-run`) run commands and a shell as cosd's user. Nothing asks who it is and nothing is encrypted. The display's page shows what the machines draw and takes key and mouse events back from whoever opens it. |
| `--bind=ADDR` | A `--link=tcp:PORT` link's listener on that one address of the Pi (the display's page is not moved). | The same as `--lan` for the link, for whoever can reach that address. |
| `--net` | The NET service (`svc/net.js`): a machine on the link can have files of its store sent to another machine, received from one, or published to and fetched from a ZOSCII MQ queue, over the Pi's network. While a job runs cosd connects out to the address the machine named (TCP, port 6128 unless one is named; a queue's server on port 80 unless one is named), or listens on port 6128 (or the one named) on every address of the Pi until the named address calls. Nothing is open between jobs. `--net=a.b.c.d` names the one address of the Pi to call from and listen on. | The machine on the link chooses the address: whatever it names is connected to, and whatever file of its store it names is sent there as it is (encode it first: ZOSCII's `KEY CHAIN`). A listener takes a call only from the address the machine named, but an address can be forged on a network that allows it, and what arrives is written into the store under the name the machine gave. Nothing is encrypted by this service. |
| `--ntp` | CLOCK believes the Pi's own time once the Pi's system says a time server has set it. cosd itself asks no server and opens nothing: the Pi's system does (systemd-timesyncd), and only if the Pi has been given a network. With no network, or before the time has come, CLOCK is "not set" as without the option. | The time is then whatever the time server said, unchecked. Giving the Pi a network is the larger step: that is done in the Pi's own settings, not here. |

Not options of cosd, and to know about:

- `cosctl.js --host=NAME` is the person's own tool connecting to a cosd on another machine. It
  reaches one only if that cosd runs with `--lan` or `--bind`.
- `cplink-bridge` listens on 127.0.0.1 only and has no option to change that.
- `RUN` and `TERM` run what the machine on the link asks for, as cosd's user: a command typed
  there can use the network if the Pi has one. `--no-run` turns both off.

NET's wire format is BASIC5's (its `docs/ZOSCII.md`): what `DATA READ` / `DATA WRITE` and `KEY SWAP`
/ `KEY WRITE` / `KEY READ` send through an M4 board, so a machine on a Pi and a machine on an M4
talk to each other. BASIC5 chooses the Pi with `DATA READ USING 1`.

CLOCK without the network: the time comes from a machine that knows it (`SET hh:mm:ss
yyyy-mm-dd`: a clock card, a Next's RTC, the person at the keyboard) or from a clock chip on the
Pi (an RTC board; a Pi 5's own). A Pi Zero has no clock chip, so until a machine has set the
clock `NOW` answers `ERR notset`.

## From a PC (no CPC needed)

In the cyborg-pi folder, on the same computer (the link is on 127.0.0.1):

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
