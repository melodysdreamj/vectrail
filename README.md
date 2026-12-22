# VECTRAIL

Drift through a rainy Seoul, jump between islands and race along a tilted orbital track. VECTRAIL is an arcade racer with a career of 42 events, a garage full of parts to combine, and online races for up to four drivers. Play solo in a browser or host a room on [Leafen](https://github.com/leafen-org/leafen).

[Download the game](https://github.com/melodysdreamj/vectrail/releases/latest) · [한국어 가이드](GUIDE.ko.md)

![Overtaking in the neon streets of Seoul on Neon Drift](screenshots/desktop-1.jpg)

## Start a race

- **Career** — Press **Start race**. The next event starts at once and every win opens another one.
- **Solo** — Download [VECTRAIL.html](https://github.com/melodysdreamj/vectrail/releases/download/v2.0.0/VECTRAIL.html) and open it in a browser. You can also open `ui/index.html` from a checkout.
- **Multiplayer** — A server administrator installs [vectrail-2.0.0.zip](https://github.com/melodysdreamj/vectrail/releases/download/v2.0.0/vectrail-2.0.0.zip) from the Apps section in Leafen. Open VECTRAIL, select a track and choose **Multiplayer → Create room**. Other members can join with the eight-character code.
- **Guests** — If the server allows guest links, the host can invite up to three guests for two hours. Everyone needs access to the server. The host runs the simulation and must keep the game open. Computer drivers take empty seats.

The globe menu offers 58 languages. The standalone game starts in Korean. The Leafen edition uses the account language when available. Some translations are machine-assisted.

## Controls

The car accelerates automatically. Steer and hold drift to charge the boost meter. Tuck in behind a rival to gain speed, then pull out and boost past.

| Action | Keyboard | Touch |
| --- | --- | --- |
| Steer | A / D or ← / → | Left and right arrows |
| Drift | Shift or Z | Curved tracks |
| Boost | Space or X | Lightning bolt |
| Brake | S or ↓ | Double down arrow |
| Start again (career and solo) | R | Pause button → Race again |
| Menu | Esc | Pause button |

Use two fingers to steer and drift or boost together. Opening the menu pauses solo play. Online races continue.

## Career

Six leagues of six events lead to six rivals, each with a car and a driving style of their own. A seventh league brings all of them back. An event takes about a minute and has three stars.

- **Race**, **rival duel** and **elimination**, where the last car drops out after every lap.
- **Time attack** and **checkpoint run** against the clock.
- **Drift** for points. Long slides close to the wall count most.

Coloured gates on the road offer a choice while driving: free boost, a shield, better handling and more. From the second league on you pick one of three strategy cards before the start. After two lost tries the game offers help, and more of it after every further loss. A win with help still opens the next event.

The home screen always shows the next event, the next unlock and what is missing for it. Cars, courses, parts, paints, lights, rims, finishes and trails come one at a time from events, stars, effects and feats. Nothing is sold and nothing depends on luck.

## Tuning

Nine cars and forty parts. A part belongs to one of five slots (engine, battery, tires, frame, wing) and to one of eight families (slip, drift, air, burst, guard, flow, pulse, rush).

- The slots form a ring. Two neighbours always switch on a **link**. There are 36 of them, one for every pair of families.
- Three or five parts of one family switch on a **set**.
- Every car has a favourite family and answers to two of its parts.

That makes 61 effects such as “After a drift: free boost for 0.9 s”. The tuning book keeps the ones you found and gives hints for the others. From the third league on every course favours one family, so different events ask for different cars. **Test drive** in the garage tries a change at once.

## Circuits

Every circuit has a leaderboard and online races. The first three are open from the start, the others open during the career.

| Track | Lap length | Driving tip |
| --- | ---: | --- |
| Neon Drift | 3.36 km | Charge through wet bends and boost on the exit. |
| Sky Jump | 3.60 km | Aim right after the jump to reach the elevated boost pads. |
| Orbit Shift | 4.08 km | Watch the cyan chevrons as the track banks against the Earth. |
| Dawn Rush | 2.80 km | Wide and quick through Seoul at sunrise. |
| Back Alley | 2.52 km | Tight bends one after another. Keep the slide going. |
| Midnight Mile | 3.92 km | Two ramps on the way through the night. Land straight. |
| Sunset Bay | 3.60 km | One jump and wide bends over the evening sea. |
| Triple Leap | 3.60 km | Three jumps in every lap. |
| Coral Coast | 3.00 km | Short, with two jumps and boost pads on the upper road. |
| Red Giant | 4.08 km | Heavy banking in front of a red planet. |
| Zero Line | 3.06 km | Orange ramps throw you into the air. |
| Halo Run | 3.74 km | One long bend after another along the ring station. |

![A jump through the ring above the sea on Sky Jump](screenshots/desktop-2.jpg)
![Orbit Shift on the magnetic track](screenshots/desktop-3.jpg)

## Rankings, online races and saved progress

Leaderboards and online races use three standard cars without parts, so everybody drives under the same rules. VX 07 gains more speed in a slipstream. RS 07 handles tight turns and builds charge quickly. GT 07 has the highest top speed and longer boosts. These cars drive exactly as in version 1.0.1.

Career progress of a signed-in member is stored in the app database, one row per member, and follows them to other devices. The row holds the account ID and, for each event, the stars, the best result, whether the author time was beaten, the tries and the losses in a row. It also holds the tuning effects found, totals such as jumps and drift points, the unlocks already viewed, the chosen car with its parts and look, the number of finished events and the settings. Only that member sees it in the game. A save that can no longer be read stays as a damaged copy. Two devices that played at the same time are joined, not overwritten. In a plain browser the progress stays in that browser. A guest keeps it until the window closes.

**Updating from 1.0.1:** course records stay and still count. Everybody starts the career at its first event. The three earlier circuits, the standard cars and multiplayer are open at once.

A room runs in a loop on the server that Leafen renews now and then. Between two races the start button waits for about five seconds. When the server answers a second late, every screen drives on by itself. Should the loop ever stop during a race, the race stands still for everybody with “One moment…” and goes on from the same place.

Choose the trophy to see the top 20 times for each circuit. Leafen stores each member’s fastest finish per track, account ID, display name and car setup in the app database. Members see names, setups and times. Solo browser and guest records stay local where storage is available. The leaderboard is for casual play. The server checks the range of submitted times and trusts the client’s simulation.

<p align="center">
  <img src="screenshots/mobile-1.jpg" alt="Home screen on a phone with the next event and the next unlock" width="32%">
  <img src="screenshots/mobile-2.jpg" alt="Racing in portrait with touch controls" width="32%">
</p>

## Build a Leafen package

With the Leafen CLI and Go 1.27.5 on your path, run this command at the repository root.

```sh
leafen app build . -o ../vectrail-unsigned.zip
```

The CLI compiles the Go worker to WebAssembly and bundles the browser files from `ui/`. A local build is unsigned. The game draws a 3D world with vehicle sprites in WebGL2. Without WebGL2 it falls back to a Canvas 2D view with projected road geometry and layered scenery. The app uses fullscreen and clipboard write for player actions. See the [asset and SDK notices](ui/notice.txt) for included components.

Pictures are WebP files in `ui/art` and are loaded only when a screen needs them. Their prompts are in `tools/art/prompts.json`. Node.js runs the tools:

| Command | Purpose |
| --- | --- |
| `node tools/pack-data.cjs` | Joins the locale files into `ui/locales.js`. Run it after editing one of them. |
| `node tools/pack-art.cjs` | Turns a drawn PNG into a WebP file. |
| `node tools/one-file.cjs` | Builds the one-file edition `VECTRAIL.html` next to the repository. |
| `node --test tools/check.cjs` | Tests rules, effects, unlocks, saves, database and texts. |
| `node tools/bots.cjs` | Lets a new, an average and a skilled driver play every event. |
| `node tools/builds.cjs` | Searches the best car for the events and counts how often each one wins. |

Opened straight from a folder, `ui/index.html` shows the Canvas 2D view, because browsers keep local pictures away from WebGL. Use `VECTRAIL.html` or a local web server for the 3D world.

### Release

Put the version and `changes` in `leafen-service-app.json` on `main`, then push its tag, such as `v1.2.3`. GitHub Actions ([release.yml](.github/workflows/release.yml)) checks and builds the tag, waits for a person to approve the signing, signs the package and publishes the release with its SHA-256, the one-page game and the pictures in `screenshots/`. The key is a secret of the `release` environment, which only the approved job can read. Run by hand, the workflow is a trial: it does all but the signing with the real key and the release.

## License and support

The original contributions are available under the [MIT License](LICENSE). The [notices](ui/notice.txt) identify the Leafen SDK, Go runtime and Aervoltis components. [Report a problem](https://github.com/melodysdreamj/vectrail/issues) with the device, browser and steps to reproduce it. Keep room links private.
