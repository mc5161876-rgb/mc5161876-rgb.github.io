# How the game's art was made

These scripts turned the public source material into the files in `assets/`. The game does not need them to run.
Paths inside point at `/home/claude/`, where the source repositories were cloned, so change `H` before running them.

- `aircraft/`: reads each FlightGear AC3D model, removes parts that cannot be seen in flight, adds nozzle interiors, works out
  ambient occlusion and packs it as `assets/jets/*.bin` and `*.webp`. Run `python run.py` in that folder.
- `terrain/`: `dem.py` downloads the height tiles, `land.py` lines them up with the satellite bands and writes `land.bin` and `land.webp`.
- `puffs.py`: simulates and lights the smoke puffs in `assets/puffs.webp`.
