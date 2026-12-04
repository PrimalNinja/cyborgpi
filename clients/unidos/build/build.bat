@echo off
rem Streamer - the UniDOS node ROM (build\cyborgpi.rom): sjasmplus on the PATH (NTC has one in its sjasmplus folder)
cd ..\src
sjasmplus streamer.asm
cd ..\build
dir cyborgpi.rom
