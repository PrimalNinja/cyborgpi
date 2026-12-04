10 ' VDPDEMO - the Pi's VDP from Locomotive BASIC through cyborgpi (UniDOS): a sprite that
20 ' bounces, driven by the Pi; this program only sets it up and reads the events
30 ' needs: UniDOS, the cyborgpi ROM, a CPC-CPLink to a Pi with Cyborg Pi
40 MODE 2
50 ' the display: a line written to GRAPHICS: opens the Pi's VDP (a .cfg copied there does the same)
60 OPENOUT "GRAPHICS:DEMO": PRINT #9,"vdp profile=v9990 vsync=1": CLOSEOUT
65 ' pattern 0: this example is the first set of commands (patterns by number). Sprite files from a game's library (pi:<game>/r) are in SPRITES.BAS
80 ' the commands: SPR 1 pattern 0 at 10,10 visible, VEL 1 (3 px a frame right, 2 down), BOUNDS 1 = 4 (EDGE events)
90 OPENOUT "STREAMER:CMD"
100 a$=""
110 a$=a$+CHR$(1)+CHR$(1)+CHR$(0)+CHR$(0)+CHR$(0)+CHR$(10)+CHR$(0)+CHR$(10)+CHR$(0)+CHR$(1)   ' SPR id16 pat16 x16 y16 flags8
120 a$=a$+CHR$(5)+CHR$(1)+CHR$(0)+CHR$(48)+CHR$(0)+CHR$(32)+CHR$(0)                          ' VEL id16 vx16 vy16 (12.4: 48 = 3 px)
130 a$=a$+CHR$(6)+CHR$(1)+CHR$(0)+CHR$(4)                                                     ' BOUNDS id16 4 = EDGE events
140 a$=a$+CHR$(&7F)                                                                            ' COMMIT
150 PRINT #9,a$;: CLOSEOUT
155 vx=48: vy=32
160 ' the events: a line each (V n every frame, EDGE 1 s at an edge); an OPENIN waits for one,
165 ' the reads after it take what has come, then the end of the file
170 WHILE INKEY$=""
180 OPENIN "STREAMER:EVENTS"
185 WHILE NOT EOF: LINE INPUT #9,e$: IF LEFT$(e$,4)="EDGE" THEN GOSUB 300
190 WEND: CLOSEIN
195 WEND
200 OPENOUT "STREAMER:CMD": PRINT #9,CHR$(&81);: CLOSEOUT: END     ' &81: the channel closed on the Pi
300 ' at an edge: the velocity reversed (side 0 left 1 right 2 top 3 bottom) - one PRINT #9, the Pi does the rest
310 s=VAL(MID$(e$,8)): PRINT "edge";s
320 IF s<2 THEN vx=-vx ELSE vy=-vy
340 b$=CHR$(5)+CHR$(1)+CHR$(0)+CHR$(vx AND 255)+CHR$((vx\256) AND 255)+CHR$(vy AND 255)+CHR$((vy\256) AND 255)+CHR$(&7F)
350 OPENOUT "STREAMER:CMD": PRINT #9,b$;: CLOSEOUT
360 RETURN
