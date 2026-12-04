10 ' Streamer's sprite-file opcodes from Locomotive BASIC 1.1: USE, SHOW, a HIT rule, HITS, ANIMATE
20 MODE 2:DEF FNw$(v)=CHR$(v AND 255)+CHR$(((v AND &FF00)\256) AND 255)
30 a$=CHR$(&11)+FNw$(5)+FNw$(8)+CHR$(4)+"BALL"
40 a$=a$+CHR$(&11)+FNw$(1)+FNw$(1)+CHR$(3)+"MAN"
50 a$=a$+CHR$(&13)+FNw$(5)+FNw$(8)+CHR$(1)+FNw$(100)+FNw$(100)
60 a$=a$+CHR$(&13)+FNw$(1)+FNw$(1)+CHR$(1)+FNw$(95)+FNw$(95)
70 a$=a$+CHR$(&18)+CHR$(3)+FNw$(1)+FNw$(1)+FNw$(5)+FNw$(8)+CHR$(2)
80 a$=a$+CHR$(&1A)
90 OPENOUT "streamer:x":PRINT #9,a$;:CLOSEOUT
100 OPENIN "streamer:x"
110 LINE INPUT #9,e$:IF LEFT$(e$,4)<>"HITS" THEN PRINT "event: ";e$:GOTO 110
120 CLOSEIN:PRINT e$
130 b$=CHR$(&15)+FNw$(5)+FNw$(5)+FNw$(40)+FNw$(0)+CHR$(&1B)
140 OPENOUT "streamer:x":PRINT #9,b$;:CLOSEOUT
150 PRINT "animated"
