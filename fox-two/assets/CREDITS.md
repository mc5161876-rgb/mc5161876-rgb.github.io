# Credits and licences

## Aircraft

The five jets are modified versions of models made by the FlightGear flight simulator community. The changes: parts that are
not visible in flight were removed, nozzle interiors were added, textures were reduced to surface detail, the F-14's
squadron badge was removed, and the files were repacked for the browser. The paint, lighting and effects are drawn by this game. The originals are the preferred
form for editing them, and the conversion scripts are in `../tools/aircraft/`.

| File | Original | Authors | Licence |
|---|---|---|---|
| `jets/raptor.*` | [F-22A Raptor](https://github.com/racerretrocoder/flightgear-f-22a-raptor), commit de96566 | racerretrocoder and contributors | GPL 2 |
| `jets/falcon.*` | [F-16](https://github.com/NikolaiVChr/f16), commit 7c320fd | Erik Hofman, Nikolai V. Chr., J Maverick 16 and the others listed in its authors.txt | GPL 2 |
| `jets/tomcat.*` | [F-14](https://github.com/Zaretto/f-14b), commit f4ad134 | Alexis Bory, Enrique Laso, Richard Harrison and contributors | GPL 2 (see note) |
| `jets/warthog.*` | [A-10](https://github.com/l0k1/a-10), commit a038d99 | Lee Elliott, Alexis Bory, JMaverick16, SammySkycrafts and the others listed in its README | GPL 2 |
| `jets/felon.*` | [Su-57](https://github.com/ShFsn/su-57), commit e7015f4 | ShFsn and contributors | GPL 3 |

`jets/lod.bin` contains simplified copies of the same five models for distant aircraft, made with `../tools/aircraft/lod.py`.
The converted files keep the licence of their original. Full texts: [GPL 2](licenses/GPL-2.0.txt), [GPL 3](licenses/GPL-3.0.txt).
Note on the F-14: that repository has no separate licence file. Its source files state GPL 2, which is also the licence of
FlightGear's own aircraft hangar, so it is treated as GPL 2 here.

## Terrain

- Shape of the land (`heights.bin` and the coarser `approach.bin`): Norway terrain data © Kartverket, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), from the
  [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) data set by Mapzen. Resampled to 16 m, made 1.32 times taller, and the sea floor simplified.
- Colour of the land (`land.webp` and the smaller `approach.webp`): contains modified Copernicus Sentinel data 2023, with the shading of the day it was taken removed.

## Smoke

`puffs.webp` was simulated and lit for this game with `../tools/puffs.py`.

## Software

[three.js](https://threejs.org) and [PeerJS](https://peerjs.com), both MIT licence. Their licence texts are in `../vendor/`.

## Type

Latin web fonts from Google Fonts. [B612](licenses/b612-OFL.txt) and [Saira Condensed](licenses/sairacondensed-OFL.txt) are distributed under the SIL Open Font License 1.1.
