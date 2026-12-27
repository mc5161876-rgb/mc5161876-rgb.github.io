# How the game's art was made

These scripts turned the public source material into the files in `assets/`. The game does not need them to run.
Paths inside point at `/home/claude/`, where the source repositories were cloned, so change `H` before running them.

- `aircraft/`: reads each FlightGear AC3D model, removes parts that cannot be seen in flight, adds nozzle interiors, works out
  ambient occlusion and packs it as `assets/jets/*.bin` and `*.webp`. Run `python run.py` in that folder.
  Then run `python lod.py --repack` with NumPy, meshoptimizer 0.2.30a0 and zopfli 0.4.3 to generate distant models and losslessly compress the five full airframes.
- `terrain/`: `dem.py` downloads the height tiles, `land.py` lines them up with the satellite bands and writes the full and approach maps to `assets/`. Use NumPy, rasterio, SciPy, Pillow and zopfli. The current WebPs were repacked from the existing game texture. Starting with source imagery avoids another lossy encode.
- `menu/art.cjs`: draws the jet pictures on the start screen and the still behind the loading bar, using the running game.
- `puffs.py`: simulates and lights the smoke puffs in `assets/puffs.webp`.

## Run the game and checks

Serve the `fox-two` directory over HTTP. Use Node 24 for the checks. The browser test uses an installed desktop Chrome and serves the checked-out files locally. The game has no npm runtime or build step.

```sh
cd fox-two
tmp=$(mktemp -d)
npm install --prefix "$tmp" --no-save --no-package-lock --no-audit --no-fund --ignore-scripts three@0.187.0 esbuild@0.28.2 playwright-core@1.64.0
node tools/build-three.mjs "$tmp" --check
FOX_SEED=42 node --test tests/*.test.mjs
NODE_PATH="$tmp/node_modules" node tests/browser.cjs
python3 -m http.server 8123 --bind 127.0.0.1
```

The Three.js build includes the exports used in the game and the artwork tool. After adding or removing a `THREE.*` reference, rerun the build command without `--check`. The module list in `index.html` generates the import map and matching preload URLs. Keep its version in sync with the worker URL in `menu.js` and the world import in `survey.js`.

For a quick manual check, open [the local game](http://127.0.0.1:8123/), choose a jet and fly. Solo pauses with Esc or P. A friends room keeps flying while its menu is open. Multiplayer waits for the 16 m collision grid before placing any pilot into the match. A solo launch can use the smaller survey until the full grid can safely take over.

## Compare cold loads

From `fox-two` in the same shell, compare with the last release before the performance changes. The optional arguments are the game directory, number of runs, download megabits per second and latency in milliseconds. Use 0 as the download rate for an unthrottled run.

```sh
git archive cbe9ad4:fox-two | tar -xf - -C "$tmp"
NODE_PATH="$tmp/node_modules" node tools/benchmark.cjs "$tmp" 7 10 60
NODE_PATH="$tmp/node_modules" node tools/benchmark.cjs . 7 10 60
```

Each sample uses a fresh browser profile at 1280 × 720, a loopback server with gzip for JavaScript and HTML, automatic graphics and the same seeded solo launch. Remote font requests are blocked in both builds. The menu time records when the Play alone button becomes usable. Flight time includes navigation, launch, simulation, rendering and a blocking GPU read. System shader caches may be warm. It does not measure time spent choosing a jet, loading optional detail or waiting for a multiplayer room.
