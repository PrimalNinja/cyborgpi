# cyborgpi.rom fitted and no Pi: the machine must start and stay usable.
# Run with BASIC5's runner, once for each value the empty link's ports may read:
#   python3 <basic5>/tools/b5run.py nopi.tst out.txt --disc=sprites/e2e.dsk
#       --rom=6:unidos.rom,5:../build/cyborgpi.rom --linkfloat=ff      (then 7f, 00, 03, 02, 01)
# (with BASIC5's ROMs in 0-3 as well, PRINT TIME$ is the firmware's clock when the port reads
# ff, 7f, 00, 03 or 01, and "Pi not found" after a moment when it reads 02)
# The last screen must show 81 and Ready.
wait 700
type print time$|
wait 500
type print 8*8|
wait 100
type \|dir,"pi:"|
wait 300
type print 9*9|
wait 100
text2
