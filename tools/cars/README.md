# The cars: shapes, relief, pictures

Everything is modelled in code, no downloads. Units of the shapes: the car is 2.40 wide over the rear tyres,
x to the right of the driver, y up, z to the REAR, origin on the road midway between the axles.
`build.cjs` turns one unit into 1.125 m.

## Commands

    node tools/cars/build.cjs a|b|c                 model into cars-work/models, relief into ui/art (about a minute)
    node tools/cars/build.cjs b out.bin --quick     coarse, without relief, for looking at the shape
    node tools/cars/build.cjs b out.bin             complete, relief picture beside out.bin
    node tools/cars/tread.cjs                       ui/art/car-wheel.webp (tread, side wall lettering)
    node tools/cars/ship.cjs                        packs new models into ui/art/car-<n>-m.webp
    node tools/cars/view.cjs car.bin out.png --cam three --sheet a     studio picture beside the sheet
    node tools/cars/zebra.cjs car.bin b out.png --rows true,0,1        how true the reflections in the paint are, in degrees
    node tools/cars/drive.cjs out- "day:car=3.0.0.0.0.0,r=none" --cam three     the same car in the real game

Always build straight into the models folder for the game; a model built elsewhere names its relief picture by an
absolute path. In `drive.cjs` the first number of `car=` is the rig, not the shape: 0 = a, 3 = b, 4 = c.
Useful in `view.cjs`: `--lod 0|1|2`, `--plain` (without relief), `--eye x,y,z --to x,y,z --fov n`, `--no wing`.
Look at `--lod 1` as well: it is what most players see of their own car.

## Files

| File | What it does |
| --- | --- |
| shape-a, shape-b, shape-c | the three cars: distance functions, openings, shut lines, hand-made parts, places for lamps, flame, wing |
| wheel | tyre, rim (one for each car), drilled disc, calliper |
| solid | distance function to mesh, thinning, directions of the corners |
| kit | curves, polygons, `Mesh` with plate, skin, sweep, lathe, grille |
| marks | shut lines, honeycomb, folds, bolts for the relief |
| bake | relief picture: pieces, layout, painting, shade |
| rays | rays against triangles, for shade and studio |
| pack | the .bin file; rounds numbers so that the packed file stays small |
| tread | picture of the tyre |
| view | studio |
| zebra | stripes in the paint and a map of wrong directions, measured against the solid |
| ship, drive | packing and the real game (written by the wheels part of the team) |

## How a shape file works

- `solids`: functions f(x, y, z), less than 0 inside, that leave the material of the nearest wall in `f.m`
  (0 paint, 1 stripe, 2 trim, 3 glass, 4 tail lamp, 5 brake lamp, 6 metal, 7 rubber, 8 underside, 9 head lamp, 10 pipe, 11 race number, 99 leave out).
- `splits`: lines where the material changes; triangles are cut along them.
- `plan`: which solid, cell size h, and `goal`: triangles of the right half for the three steps of detail.
  `hard`: rounds up to this radius are not modelled but painted (see below).
- `marks(x, y, z, material, normal)`: `[height, light]` of fine things on the skin, or null.
- `hidden(x, y, z)`: places nobody sees; they get almost no room in the relief picture.
- `hand(lod)`: parts made by hand (fins, lamps, blades, cabin, wing), whole car.
- `shade(...)`: optional, last word on the baked shade of hand-made corners (light edges in dark places need it).

## Things worth knowing

- Relief: red and green are slopes along the tangent, blue is light. The picture is painted against the directions of
  step 0 and is used by step 1 as well, so both must have the same directions everywhere. That is what `hard` is for:
  the mesh of both steps is made of the solid WITHOUT its narrow rounds (`body!0.0255` in solid.cjs, `hard` in kit.cjs),
  flat faces with hard edges, and only the picture carries the rounds. A round of a centimetre in a light mesh gives
  long needles whose directions are wrong by many degrees: the paint looks crumpled.
- For new rounds use `bend`, `rmax`, `rmin`, `smax`, `smin` and `rise` of kit.cjs; only those know `hard`.
- `crisp()` puts the corners on the hard edges, `thin()` keeps them there, `agree()` gives corners a hair beside an edge
  the direction of their own side, and `charts()` in bake.cjs cuts the picture along the edges.
- A line of `splits` must not end on a wall: `rubber` of shape b once did, and a third of all triangles went into crumbs
  inside of the cabin. What `hidden` names gets few triangles.
- `fit()` turns the corner directions so that the surface between them is as true as possible. Without it large flat
  panels with soft edges look crumpled in the paint.
- Wheel arches: cut only up to a little below the skin, and put a liner plate beside every wheel. Look from the side
  and from behind near the ground for light that shines through.
- Lamps (materials 4 and 5) need `soft: -1`: the game makes far lamps thicker along their normals, and corners with
  two normals would open into holes. They have to stand in front of their housing to be whole rings from the side. Check them with `drive.cjs ... --size phone`.
- The order of the points of `Mesh.grille` decides which side it faces: counter-clockwise seen from its front.
- The race number of shape a is always 07 and is laid on the paint as thin geometry; b and c have none.
  It has material 11: the game melts it into the paint before its strokes get thinner than a dot.
- Fins under a tail or a bow never hang free: the road shines through between them and they read as claws. Behind them
  lies a dark skin across the car (`pocket` in a and b, the belly in c, material 7) that ends in ONE straight lip near
  y 0.09. The fins stand only about 0.025 out of it, lean forward at the bottom and have a light narrow rear edge.
- `Mesh.tone(material, value)` sets the brightness of metal and trim (0..255) and makes those light edges. Call it after
  the parts it is meant for. A corner with tone 0 is black: if half of the trim is black, look there first.
- Metal that faces straight back mirrors the dark road. The edges of the turbine blades of c have normals that look up a little.
- An opening cut into a solid runs on until something stops it: the rear window of b is limited in z, or it cuts holes
  into the raised ends of the wing. A thin glass shell needs a larger `lip` (how far the mesher looks), or it gets holes.
- The panel that reaches over the rear wheel of c is made by hand (`cover`), the gap around it is real.
