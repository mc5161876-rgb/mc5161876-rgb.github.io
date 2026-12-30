# SlopHub

The arcade is a static site at [mc5161876-rgb.github.io/slophub/](https://mc5161876-rgb.github.io/slophub/). Serve the repository root to test the relative links to the existing portfolio games, media and clips. No build is needed.

Drip is the homepage. Old `drip.html` links redirect there with the query and fragment intact. The [Pixel preview](https://mc5161876-rgb.github.io/slophub/pixel.html) shares its catalog, controls and local saves. Drip’s wordmark, header drips, star, controller and smiley are original SVGs in `slophub/art/`. The [Mix design](https://mc5161876-rgb.github.io/slophub/mix.html) combines the same wordmark with the pixel landscape and mascot. All three pages accept shared lists from each other.

The first four titles run in local frames. The other four entries link to Mario's browser games and Breakline releases. Demo profiles and baseline star counts are samples. Browser storage holds individual saves, stars, settings, HTTPS game links and saved lists. A shared list includes the chosen nickname and catalog IDs. A review link includes a preset and plain text. Only built-in games can be opened from shared links. No server accepts uploads or makes changes to anyone else's account or code.

## Checks

The SlopHub workflow runs on relevant pull requests and pushes to main. Run the same suite locally from the repository root. Use a temporary directory for dependencies and keep the server running in a separate terminal.

```sh
python3 -m http.server 4387 --bind 127.0.0.1
```

```sh
deps=$(mktemp -d)
npm install --prefix "$deps" --no-save --no-package-lock --ignore-scripts --no-audit --no-fund \
  playwright@1.64.1 playwright-core@1.64.1 @axe-core/playwright@4.14.1
"$deps/node_modules/.bin/playwright" install chromium webkit firefox
export NODE_PATH="$deps/node_modules"
bash tools/slophub/check.sh
```

- `test.cjs` covers the catalog, accessibility, keyboard navigation, posts, clips and remixes. `links.cjs` exercises sharing between independent browser contexts. Both run twice per layout without retries.
- `node --test tools/slophub/player.cjs tools/slophub/library.cjs` checks rotation, fullscreen input, pause, two-tab saves, invalid records, storage errors and recovery after a missed game load.
- `fuzz.cjs` exercises randomized catalog actions and link inputs in Chromium, WebKit and Firefox. `gameplay.cjs` runs 100 seeded simulations for each game and speed in Chromium. Reproduce a failing sequence with `SEED=7 node tools/slophub/gameplay.cjs` or `ENGINE=webkit SEED=7 node tools/slophub/fuzz.cjs`.

Use `URL=https://mc5161876-rgb.github.io/slophub/` before an individual command to check the published arcade. Use the trailing slash for the full suite. Each run uses fresh browser profiles. Storage and network fault simulations stay in those profiles.

## Artwork

The built-in image generator made the banner and four covers with the prompts below. The originals were encoded as WebP for the site. The two SVG icons were drawn in code. Font licenses live alongside the bundled font files.

### slophub/art/arcade.webp

A single EXTREMELY WIDE panoramic website banner illustration. Aspect ratio 3.5:1 landscape. NO lettering, no text, no UI. Beautiful retro indie game 16 bit pixel art, visible crisp chunky stepped square pixels like a 480 x 140 pixel background, thoughtfully hand placed, vibrant limited palette, cohesive. Sunny pale sky blue to light aqua pastel sky, white puffy pixel clouds with lavender undersides, pink floating petals, distant violet blue jagged mountains and tiny floating islands, very low horizon. Composition is asymmetric. Leave the entire LEFT 53% as very light open sky with very little going on, only clouds at edges and very bottom for a future text overlay. On the RIGHT at x=74% the large main character, a super cute iconic original shiny lime green slime blob mascot with big black vertical oval eyes white glints, little wide open happy mouth and pink tongue, coral blush cheeks, wearing oversized purple and violet gamer headphones over its jelly head and clutching a chunky dark purple retro game controller with colored buttons with little slime hands. Slightly turned to left, dynamic, happy, bouncy and squishy. Bold dark indigo pixel outlines. Entire character visible centered at y=49%, height around 68% of picture. A few individual pixel gold four point stars sparkling around it, small suspended gold coins and little floating blobs. It sits on a vivid grassy platform in the bottom right corner edged with pixel daisies, clumps of grass and cute red cap mushrooms, violet rocks under the turf. Charming and premium professional pixel art. No gradients within shapes, no vector art, no typography, no border.

### slophub/art/sky.webp, drive.webp, crypt.webp and pond.webp

Produce a 2x2 contact sheet of FOUR distinct full bleed 16:9 indie video game cover illustrations, arranged edge to edge with no space between images, no borders, no frames, no text, no lettering, no UI. Overall aspect 16:9. Each quarter is its own gorgeous detailed, vibrant retro pixel art key art with bold shapes, high contrast, dynamic poses, and striking readable silhouettes at thumbnail size. Top LEFT quarter: closeup adorable orange tabby cat in pilot goggles flying a small red propeller plane towards viewer past golden cumulus clouds, brilliant peach pink sunset sky. Top RIGHT quarter: a shiny low angular purple sports car from behind speeding down a glowing neon magenta highway towards a very large striped orange setting sun, dark purple synthwave city flanking it, palm trees, hot pink reflections. Bottom LEFT quarter: a cute white skull headed tiny knight with a bright red scarf wielding a glinting silver sword on a stone platform in a shadowy teal dungeon, lime slimes, turquoise torchlight. Bottom RIGHT quarter: a green smiling frog leaping between lily pads above a vibrant blue pond, giant pink lotus flowers and green leaves, bright sunny blue sky. Beautiful energetic, game box art with no titles. Exact equal quadrants aligned at the center of the sheet.
