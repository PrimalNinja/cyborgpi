# BASIC 1.1 + UniDOS + Streamer + cosd: a game's sprite files installed into PI:BALLS/R, the VDP
# opened with game=balls, then T.BAS's opcodes: USE, SHOW, HITRULE, HITS (the answer read back),
# MOVE, ANIMATE. Run (from this folder): see README.md's test section
wait 220
type \|copy,"ball.spr","pi:balls/r/ball.spr"|
wait 200
type \|copy,"man.spr","pi:balls/r/man.spr"|
wait 200
type \|copy,"balls.cfg","graphics:balls.cfg"|
wait 200
type run"t"|
wait 600
text2
png cpc
pistate
wait 50
pipng moved
