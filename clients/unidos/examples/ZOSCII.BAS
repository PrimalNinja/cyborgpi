10 ' ZOSCII - a message encoded and restored on the Pi (its zoscii service), driven from BASIC.
20 ' The files and the keys are in the Pi's store (PI:); the Pi sends nothing anywhere. A request is
30 ' a line written to ZOSCII: once that device's channel is opened to "zoscii" (line 50); the answer is a line
40 ' read back. Schemes: H hash, Z z ZOSCII, U u UNSIGNAL, B b BRICS, T t BRICS2 (small: micro).
50 OPENOUT "ZOSCII:CMD": o$="zoscii": PRINT #9,CHR$(&80)+CHR$(LEN(o$))+o$;: CLOSEOUT
70 ' two keys: a small one for the micro steps, a full one (here made up; a JPEG is better)
80 OPENOUT "PI:KEYS/SMALL.KEY": FOR i=1 TO 256: PRINT #9,CHR$(INT(RND*256));: NEXT: CLOSEOUT
90 OPENOUT "PI:KEYS/BIG.KEY": FOR i=1 TO 3000: PRINT #9,CHR$(INT(RND*256));: NEXT: CLOSEOUT
100 OPENOUT "PI:MSG.TXT": PRINT #9,"Meet at noon by the old bridge.": CLOSEOUT
110 r$="KEYS": GOSUB 500
120 r$="CHAIN HtT MSG.TXT MSG.ZSC SMALL.KEY BIG.KEY": GOSUB 500
130 r$="RESTORE HtT MSG.ZSC BACK.TXT SMALL.KEY BIG.KEY": GOSUB 500
140 OPENIN "PI:BACK.TXT": LINE INPUT #9,a$: CLOSEIN: PRINT "restored: ";a$
150 r$="RESTORE HtT MSG.ZSC BACK.TXT SMALL.KEY SMALL.KEY": GOSUB 500
160 r$="WIPE BIG.KEY": GOSUB 500
170 r$="KEYS": GOSUB 500
180 PRINT "DONE": END
500 OPENOUT "ZOSCII:CMD": PRINT #9,r$: CLOSEOUT
510 OPENIN "ZOSCII:A": LINE INPUT #9,a$: PRINT r$;" -> ";a$
520 WHILE NOT EOF: LINE INPUT #9,a$: PRINT "   ";a$: WEND: CLOSEIN: RETURN
