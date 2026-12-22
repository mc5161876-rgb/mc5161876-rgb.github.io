import sys; from conv import build; from jets_cfg import CFG
for k in (sys.argv[1:] or CFG): build(k,CFG[k],'/home/claude/out/jets')
