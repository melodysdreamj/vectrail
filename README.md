# VECTRAIL

Drift through a rainy Seoul, jump between islands and race along a tilted orbital track. VECTRAIL is a three-lap arcade racer for one to four drivers. Play solo in a browser or host a room on [Leafen](https://github.com/leafen-org/leafen).

[Download the game](https://github.com/melodysdreamj/vectrail/releases/latest) · [한국어 가이드](GUIDE.ko.md)

![Neon Drift under the holographic koi in Seoul](screenshots/desktop-1.jpg)

## Start a race

- **Solo** — Download [VECTRAIL.html](https://github.com/melodysdreamj/vectrail/releases/download/v1.0.1/VECTRAIL.html) and open it in a browser. You can also open `ui/index.html` from a checkout.
- **Multiplayer** — A server administrator installs [vectrail-1.0.1.zip](https://github.com/melodysdreamj/vectrail/releases/download/v1.0.1/vectrail-1.0.1.zip) from the Apps section in Leafen. Open VECTRAIL, select a track and choose **Multiplayer → Create room**. Other members can join with the eight-character code.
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
| Menu | Esc | Pause button |

Use two fingers to steer and drift or boost together. Opening the menu pauses solo play. Online races continue.

## Circuits

| Track | Lap length | Driving tip |
| --- | ---: | --- |
| Neon Drift | 3.36 km | Charge through wet bends and boost on the exit. |
| Sky Jump | 3.60 km | Aim right after the jump to reach the elevated boost pads. |
| Orbit Shift | 4.08 km | Watch the cyan chevrons as the track banks against the Earth. |

![Sky Jump over the island course](screenshots/desktop-2.jpg)
![Orbit Shift on the magnetic track](screenshots/desktop-3.jpg)

## Garage and times

VX 07 gains more speed in a slipstream. RS 07 handles tight turns and builds charge quickly. GT 07 has the highest top speed and longer boosts. Customize the paint, wheel lighting and boost trails in the garage.

Choose the trophy to see the top 20 times for each circuit. Leafen stores each member’s fastest finish per track, account ID, display name and car setup in the app database. Members see names, setups and times. Solo browser and guest records stay local where storage is available. The leaderboard is for casual play. The server checks the range of submitted times and trusts the client’s simulation.

<p align="center">
  <img src="screenshots/mobile-1.jpg" alt="Mobile course selection" width="32%">
  <img src="screenshots/mobile-2.jpg" alt="Portrait racing controls" width="32%">
</p>

## Build a Leafen package

With the Leafen CLI and Go 1.27.5 on your path, run this command at the repository root.

```sh
leafen app build . -o ../vectrail-unsigned.zip
```

The CLI compiles the Go worker to WebAssembly and bundles the browser files from `ui/`. A local build is unsigned. The game renders projected road geometry, layered scenery and vehicle sprites in Canvas 2D. The app uses fullscreen and clipboard write for player actions. See the [asset and SDK notices](ui/notice.txt) for included components.

To refresh the offline data after editing `ui/cars.png`, `tools/languages.json` or the locale files, run `node tools/pack-data.cjs` before building. This script only embeds the PNG and JSON data. A checkout already includes these two generated files.

## License and support

The original contributions are available under the [MIT License](LICENSE). The [notices](ui/notice.txt) identify the Leafen SDK, Go runtime and Aervoltis components. [Report a problem](https://github.com/melodysdreamj/vectrail/issues) with the device, browser and steps to reproduce it. Keep room links private.
