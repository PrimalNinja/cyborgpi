10 ' SPRITES - sprite files on the Pi's VDP through cyborgpi: a game's library (PI:BALLS/R), the
20 ' VDP opened with game=BALLS, then USE (R to S), SHOW, a HIT rule, HITS, MOVE and ANIMATE as bytes
30 ' needs: UniDOS, the cyborgpi ROM, a CPC-CPLink to a Pi with Cyborg Pi; BALL.SPR,
35 ' MAN.SPR and BALLS.CFG on the disc (tools/mkspr.js made the .SPRs from ball.png and man.png)
40 MODE 2: DEF FNw$(v)=CHR$(v AND 255)+CHR$(((v AND &FF00)\256) AND 255)
50 ' once: the game's sprite files into its library, and the display
60 |COPY,"ball.spr","pi:balls/r/ball.spr": |COPY,"man.spr","pi:balls/r/man.spr"
70 |COPY,"balls.cfg","graphics:balls.cfg"
80 ' sprites 5-8 are balls (one ball image), sprite 1 the man; rule 3: the man against the balls by hit boxes
90 a$=CHR$(&11)+FNw$(5)+FNw$(8)+CHR$(4)+"BALL"+CHR$(&11)+FNw$(1)+FNw$(1)+CHR$(3)+"MAN"
100 a$=a$+CHR$(&13)+FNw$(5)+FNw$(8)+CHR$(1)+FNw$(100)+FNw$(100)+CHR$(&13)+FNw$(1)+FNw$(1)+CHR$(1)+FNw$(20)+FNw$(100)
110 a$=a$+CHR$(&18)+CHR$(3)+FNw$(1)+FNw$(1)+FNw$(5)+FNw$(8)+CHR$(2)+CHR$(&1B)
120 OPENOUT "STREAMER:CMD": PRINT #9,a$;: CLOSEOUT
130 ' the game loop: the man walks right (O / P); HITS, then ANIMATE; a hit freezes him on his frame 2
140 x=20
150 WHILE INKEY(66)=-1
160 dx=(INKEY(27)=0)*-4+(INKEY(34)=0)*4
170 OPENOUT "STREAMER:CMD": PRINT #9,CHR$(&15)+FNw$(1)+FNw$(1)+FNw$(dx)+FNw$(0)+CHR$(&1A);: CLOSEOUT
180 OPENIN "STREAMER:EVENTS"
190 LINE INPUT #9,e$: IF LEFT$(e$,4)<>"HITS" THEN 190
200 CLOSEIN
210 IF VAL(MID$(e$,6))>0 THEN b$=CHR$(&17)+FNw$(1)+FNw$(1)+CHR$(1)+FNw$(2): LOCATE 1,1: PRINT e$;"   " ELSE b$=""
220 OPENOUT "STREAMER:CMD": PRINT #9,b$+CHR$(&1B);: CLOSEOUT
230 WEND
240 OPENOUT "STREAMER:CMD": PRINT #9,CHR$(&12)+FNw$(0)+FNw$(65535)+CHR$(&81);: CLOSEOUT     ' every ID let go (S emptied), the channel closed
