# The ZOSCII service

The Pi runs a scheme over a file, holds the keys, and does the Diffie-Hellman powers. It sends
nothing anywhere: the files stay in the machine's own store (PI: on a CPC), and the machine's own
network (an M4 on a CPC, the Next's own WiFi) carries what it chooses to send. The service knows
nothing about which machine is asking.

(c) 2026 Cyborg Unicorn Pty Ltd

## A scheme

A string of letters, one a step, applied left to right. RESTORE undoes them right to left.

| Letter | Step | Its ROM |
|---|---|---|
| H | rolling hash: 4 bytes in front of the data | none |
| Z | ZOSCII | the key's first 64K |
| z | microZOSCII | the key's first 256 nibbles |
| U | UNSIGNAL | the key's first 128K |
| u | microUNSIGNAL | the key's first 512 nibbles |
| B | BRICS | the key's first 128K |
| b | microBRICS | the key's first 512 nibbles |
| T | BRICS2 | 128K of the key at a position drawn for the message (10 to 90) |
| t | microBRICS2 | up to 32K of the key (65,536 nibbles) at a position drawn for the message (10 to 90); spec version 4.0: the position header is two 1-byte addresses into the key's first 256 nibbles, and each block starts at its own 16-bit offset into that 32K |

- Every letter but H takes the next key named. With fewer keys than letters the last is used again.
- "HtT" is jsconnect's chain: the hash, then microBRICS2, then BRICS2 on the outside.
- A full step roughly doubles the data, and so does a micro step: "HtT" is about four times.
- A key must hold every value the data has in the part a step reads, or the step is refused.

## Requests

A line each, no data with it: the files are store tags. A key's name with no / is in `KEYS/`.

| Request | Answer | |
|---|---|---|
| `CHAIN scheme in out key [key ...]` | `OK size` | the encoded file written to `out` |
| `RESTORE scheme in out key [key ...]` | `OK size` | the original written to `out` |
| `KEYS` | `OK n`, then a line each: `name size` | the keys in `KEYS/` |
| `WIPE key` | `OK` | overwritten (random bytes, then zeros), then removed |
| `SIZE tag` | `OK size` | a file's length (a CPC's disc ROM pads a file with no header to a whole 128-byte record when it reads one: the reader asks this first, and reads that many) |
| `PEER SET address key` | `OK` | `key` noted as that address's swap key (in `PEERS/address`): the key the Diffie-Hellman with it made |
| `PEER GET address` | `OK key` | the address's swap key |
| `PEER SEAL address key tag` | `OK size` | `KEYS/key` encoded (microBRICS2) under the address's swap key, into `tag`: a key ready to send |
| `PEER OPEN address tag key` | `OK size` | `tag` (a key received) restored under the address's swap key, into `KEYS/key` |
| `DH NEW n tag` | `OK n` | n private values made and kept in this session (never sent, never written); their public values, 256 bytes each with the big end first, written to `tag` |
| `DH DONE key tag` | `OK first16 last16` | `tag` holds the other end's public values; the n shared secrets are XORed into `KEYS/key` (256 bytes). The answer is the key's first and last 16 bytes in hex, to compare by voice |

An error is `ERR` and why: `rolling hash does not match`, `not BRICS2 under that key`, `no key X`,
`bad name X`, `BRICS: the key lacks a value the data needs`, `DH NEW first`, `no swap key for X`.

## Diffie-Hellman

RFC 3526's 2048-bit MODP group 14, g = 2, 256-bit private values, n exchanges (1 to 8, jsconnect
uses 4) XORed into one 256-byte key: jsconnect's handshake. Each end does `DH NEW`, sends the file
of public values to the other by its own network, puts what it gets in a tag, and does `DH DONE`.
A public value of 0, 1, p-1 or more is refused. The private values are gone after `DH DONE`, or
when the channel closes.

The exchange does not prove who is at the other end. The 32 hex digits `DH DONE` answers with are
there so the two ends can be compared.

## Where the code is

- `svc/zoscii.js`: the service; ZOSCII, microZOSCII, UNSIGNAL and microUNSIGNAL (to the
  specifications, with the ROM rules of the file below).
- `svc/lib/zoscii.js`: jsconnect's `zoscii.js`: BRICS, microBRICS, BRICS2, microBRICS2, the rolling hash.
  microBRICS2 is jsconnect's code for spec version 4.0 (a 16-bit block offset: a file header of 8
  addresses, a block header of 6; a decode never refuses), so what one encodes the other decodes.
  The rest of the file is as it was: jsconnect's newer hash tail and its never-refusing BRICS and
  BRICS2 decoders are not in it.
- `test/zoscii.js`: 36 checks (`node test/zoscii.js`).

## From BASIC on a CPC (cyborgpi)

cyborgpi has a device for it, `ZOSCII:` (so `MUSIC:` keeps its own channel): the device's channel
opened to `zoscii`, then a line a request, the answer read back.

- **BASIC5** has commands that do this (its ROM D): `KEY CHAIN`, `KEY RESTORE`, `KEY LIST`,
  `KEY LOAD`, `KEY SAVE`, `KEY DELETE`, and, with an M4 for the network, `KEY SWAP`, `KEY WRITE`,
  `KEY READ`, `DATA WRITE`, `DATA READ`. They are in BASIC5's docs/ZOSCII.md.
- **Any BASIC** (BASIC 1.1 too) can drive it as `clients/unidos/examples/ZOSCII.BAS` does:

```
OPENOUT "ZOSCII:CMD": o$="zoscii": PRINT #9,CHR$(&80)+CHR$(LEN(o$))+o$;: CLOSEOUT
OPENOUT "ZOSCII:CMD": PRINT #9,"CHAIN HtT MSG.TXT MSG.ZSC SMALL.KEY BIG.KEY": CLOSEOUT
OPENIN "ZOSCII:A": LINE INPUT #9,a$: CLOSEIN
```
