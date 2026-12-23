# World contract

Read `brief.md` first (product, Persian copy, palette). This file is what lets three people work at once.
Units: 1 = about 8 cm of toy. Y up. The camera looks from +Z. Light: warm key top-left, cool rim back-right.

## Who owns which file

| owner | files |
| --- | --- |
| scene (finished) | `src/stage/*`, `src/clock.js`, `src/data.js`, `tools/shot.mjs`, `tools/sheet.mjs` |
| models | `src/models/*`, `gallery.html` |
| interaction | `src/world.js`, `src/state.js`, `src/world/*`, `tests/state.test.mjs`, `tests/world.test.mjs` |
| interface | `index.html`, `src/main.js`, `src/ui/*`, `src/style.css`, `tests/ui.test.mjs` |

Do not edit another owner's file. If one blocks you, work around it and say so in your report.
Dev server: http://localhost:5190 (already running, hot reload; do not start or stop it).
Screenshots: `node tools/shot.mjs <name> "<query>" [w] [h] [waitMs] [js]` -> `shots/<name>.png`. Look at every one you take.

## Rules for everybody

- No model files, no texture files, no network. Geometry and canvas textures are made in code.
- All time goes through `src/clock.js` (`tween`, `after`). Never `setTimeout`, never CSS animation for anything that
  carries meaning: the video capture steps the clock frame by frame. Randomness through `rng(seed)`.
- Budget for a mid-range phone, whole frame with a full pizza: under 90 draw calls, under 160k triangles, no extra
  full-screen passes, no `transmission`. Draw only when something changed (`stage.invalidate()`).
- Short plain-English comments, only where the code cannot say it.

## Stage (`src/stage/stage.js`)

`createStage(canvas, opts)` ->
`food` (Group on the turntable; y = 0 is the board's top face), `turntable` (board + food; the user spins it),
`setPose(name|pose, dur)`, `POSES`, `setSharp(obj, bool)` (move a prop between blurred and sharp scene),
`setBlur(0..1)`, `setShadowArea(range, z)`, `props.oven` etc., `main`, `bg`, `env`, `invalidate(bg?)`, `refreshPropShadows()`.
`BOARD.face` = 2.02 is the usable radius.

## Models (`src/models/index.js`)

`createModels()` returns the object below. Every `Object3D` stands on y = 0 and casts/receives shadow.
Setters take 0..1, are cheap enough to call each frame, and allocate nothing.

```
ball                       Object3D  raw dough ball, radius ~0.85
dough.{classic,thin,stuffed} {
  object                   Object3D  pizza base, outer radius 1.8 (thin 1.88, stuffed 1.84)
  inner                    number    radius where sauce may go
  top                      number    y of the flat inside
  setGrow(k)               0 = compact lump, 1 = finished shape (with a little puff on the way)
  setBake(k)               raw cream -> golden, with toasted spots on the rim
}
sauce.{tomato,alfredo}     { object, setSpread(k) spiral from centre to edge, setBake(k), height }
                           built for inner radius 1 -> scaled by the user in x/z to dough.inner
cheese.{mozzarella,four}   { shred: { geometry, material, colors: [hex...] },   for an InstancedMesh, ~240 shreds
                             melt:  { object, setMelt(k) },                      built for radius 1, as sauce
                             height }
toppings.{pepperoni,mushroom,olive,pepper,basil}
                           { geometry, material, size (footprint radius), height, setBake(k) }   one mesh each
                           lies flat, ready for an InstancedMesh; multicolour through vertex colours or a canvas map
cuts                       { object, set(k) }  slice lines, for the baked pizza (8 slices)
oven                       { object, door, setDoor(k) 0 open 1 shut, setGlow(k), mouth: { width, height, y, z } }
                           full size: a pizza of radius 1.9 on the peel passes the mouth and fits inside, is hidden
                           when the door is shut. Origin: floor, centre of the front face.
peel                       { object, top }   blade under the pizza at the origin, handle towards +Z
cutter                     Object3D
box                        { object, setOpen(k), setName(text), setStamp(k) }  closed box about 2.6 wide; the name is
                           drawn on the lid with canvas 2D text (Persian must join and run right to left)
```

## State (`src/state.js`) - pure, no DOM, no three

```
createOrder() -> {
  step                     id from STEPS
  dough, sauce, cheese     id | null
  toppings                 string[]   in the order picked, no repeats
  name                     string
  pick(kind, id)           single choice; unknown ids and wrong-step picks are ignored; returns boolean
  toggle(id)               topping on/off; returns the new on/off state
  canNext, next(), back()  no step without its choice; bake -> name happens through baked()
  baked(), rename(text), stamp(), reset(), on(fn) -> off
}
cleanName(text)            trims, collapses spaces, strips control/bidi characters, max NAME_MAX graphemes, empty -> NAME_DEFAULT
parseDemo(search)          -> { step, order } | null
```

## World (`src/world.js`)

```
createWorld(canvas, { reduced, maxDpr, fixedDpr }) -> {
  set(kind, id|null)       'dough' | 'sauce' | 'cheese': animated, may be called again mid-motion (last call wins). Promise
  toggle(toppingId, on)    pieces drop in / hop off. Promise
  goto(step)               camera and staging for a step. Promise
  bake()                   the whole oven sequence, about 6 s. Promise     skipBake() jumps to its end
  setName(text)            live on the box lid                stamp()  the stamp lands. Promise
  reset()                  back to the dough ball. Promise
  apply(order, step)       jump straight to a state, nothing moving (for ?demo=)
  thumb(kind, id, size)    transparent PNG data URL for an option button
  resize(W, H, rect), bindDrag(el), tick(dt), render(), stats() -> { calls, triangles, pieces }, stage
}
```

## Addresses

`?demo=dough|sauce|cheese|toppings|bake|reveal|name|done` opens that state at once with a sensible order behind it.
Overrides: `&dough=thin&sauce=alfredo&cheese=four&toppings=pepperoni,basil&name=...`. `bake` starts the sequence;
`&t=2.5` freezes it at that second. `&still` stops idle motion.
