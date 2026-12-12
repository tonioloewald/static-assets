# CONTENT-MAP.md

A **living map** of what's in the asset library and — more importantly — how the
pieces are *intended to snap together*. Add to it as we figure things out. This is
tribal knowledge that isn't obvious from a file listing; keep it current.

Companion to `CLAUDE.md` (how the mirror/conversion pipeline works). This file is
about the *content*, not the tooling.

---

## Kenney library — top-level

`assets/kenney/` (the paid all-in-one bundle, CC0). Categories:

`2D assets/` · `3D assets/` · `Audio/` · `UI assets/` · `Icons/` · `Other/` ·
`Early access/` · `Goodies/` (+ `assets.json` index, `Overview.html`, `Readme.html`).

### 3D format convention (why coverage looked weird)

Each 3D model pack ships **parallel format folders** — `FBX format/`, `GLB format/`,
`OBJ format/`, `glTF format/` — plus shared textures. So a model's glb sits in a
*sibling* folder, not next to its fbx. ~4,846 distinct models are already web-ready
glb. The **only** models lacking a glb were the animated characters (fbx/blend
source only) → we generate those (see `CLAUDE.md`).

Two wrinkles worth knowing before you go looking for a model:

- A few packs ship **both** `GLB format/` and `GLTF format/`, and they hold largely
  DIFFERENT models — Retro Fantasy 105 and 55 with only 9 names in common, Space
  Station 97 and 80 with **none**. Neither folder is "the" set.
- Vintage shows in the export. Older packs (UniGLTF: Nature, Furniture, Racing,
  Space, Road, Weapon, Tower Defense Classic) carry **no textures at all** — flat
  named materials like `woodBirch`, `leafsDark`. Newer ones (UnityGLTF) are a single
  `colormap` material pointing at an **external** `Textures/colormap.png`, which
  means those glb are *not self-contained*: served on their own, they render
  untextured.

---

## ⭐ Kit libraries — what we actually serve

None of the above is what a consuming app talks to. Each kit is published as **one
glb** at `/kenney/libraries/<slug>.glb` (48 of them, 5,108 models, 101 MB); the raw
tree is not published at all. The external-texture wrinkle disappears in the
process — a library embeds the shared atlas once, so it IS self-contained.

**The shape is uniform, by construction.** The scene's children ARE the models, one
named root node each, always wrapped even when the source had a single root — so
`scene.children` maps 1:1 to the index no matter which vintage the kit is.

```js
const kit = gltf.scene
const tree = kit.getObjectByName('tree_pineDefaultA').clone()
const { count, categories, items } = kit.userData.library
// categories → { tree: 61, cliff: 56, rock: 30, stone: 30, ground: 29, ... }
const short = items.filter((i) => i.category === 'tree' && i.size[1] < 1)
```

Per-model, the index carries `{ name, category, tags[], size[], clips[]? }`, and the
same lands on each node's `userData`. `size` is the **world-space bounding box**,
which is the number you want for grid placement — and it is exact, not estimated
(computed from the POSITION min/max glTF already requires, through the node
transforms).

### Categories: derived, then corrected

Kenney names in tokens, so the first token is the category and the whole list is
the tags. This works better than it has any right to:

| Kit | Auto categories |
| --- | --- |
| Nature Kit | tree 61, cliff 56, rock 30, stone 30, ground 29, crops 17, bridge 16… |
| Tower Defense Kit | snow 50, tile 38, tower 38, enemy 10, detail 8, weapon 8… |
| Space Kit | pipe 18, corridor 14, terrain 14, platform 13, monorail 12, rocket 10… |

Where it fails it fails obviously, and the fix is a couple of `categories` rules in
the kit's `metadata.json`:

- **Brick Kit** — names are `<edge>-<quality>-<part>-<size>`, so the automatic
  answer was bevel/none/round/square ×74 each. True; useless. Two rules
  (`*-brick-*`, `*-plate-*`) give brick 184 / plate 112, with edge and quality
  still available as tags. **Done.**
- **Food Kit** — 108 categories over 200 models, because in a food kit almost every
  item IS its own type. Not wrong, just flat; tags carry the useful grouping. Left
  alone deliberately.
- **Racing Kit** — camelCase (`tentRoofDouble`), which tokenises correctly to
  `tent`. No rules needed.

Check a kit before deciding: `bun bin/library-glb.ts derived/kenney/libraries/<slug>.glb --list`.

### Curated subsets

A library is the whole kit; an app usually wants a slice. `subsets` cuts one from
the built library by name glob or `category:`, exactly as clip-subsetting cuts the
Quaternius megafiles (below) — same machinery, one level up.

`nature-kit-core` is the worked example: ground + trees + rocks + grass + stumps,
**131 of 329 models, 2.36 MB → 0.91 MB**. Enough to stand up an outdoor scene;
cliffs, crops, bridges and camp props stay in the full library because dressing a
scene is a different job from starting one.

---

## ⭐ Animated character system (the modular kit)

The clearest "designed to combine" content. **body × animation × skin × accessory**,
all on one shared rig.

> **⚠️ STATUS (2026-07-06): animated characters are SHELVED — accessories kept.**
> Kenney's `Animations/*.fbx` are **mesh-less clips** authored against a *different
> bind pose* than the `Model/` FBX, so merging them (model mesh + animation clips)
> yields rest-pose **retargeting garbage** — T-pose with only partial motion. Proper
> retargeting is real work for a low payoff (omnidude is cleaner, the skins are meh,
> equip is trivial to DIY). **Decision: use omnidude for animated characters.**
> - Character **MERGE** conversions are **off** (`scan-conversions.ts`
>   `GENERATE_MERGES = false`); the 3 pure-character packs are excluded from the
>   mirror, and the Bundle's `Models`/`Animations`/`Skins` too.
> - **Accessories ARE kept** — static props that convert cleanly (single mode) and
>   bone-attach to *any* character. The Bundle's `Accessories/` still convert + deploy.
> - Re-enable if Kenney fixes the source, or drive from the `.blend` files (Bundle
>   only). The reskin/equip/rig notes below stand as reference for whatever we do use.

### Packs

| Pack | Body models | Animations | Skins | Notes |
| --- | --- | --- | --- | --- |
| **Animated Characters Bundle** | 4 — `characterSmall`, `characterMedium`, `characterLargeMale`, `characterLargeFemale` | 17 — idle, run, walk, jump, attack, punch, kick, shoot, death, crouch(+Idle/Walk), interactGround/Standing, racingIdle/Left/Right | **51** — alien, astro, athlete (team colors), … | Master kit + Accessories. Also has `.blend` sources (redundant with the fbx). |
| **Animated Characters Protagonists** | 1 — `characterMedium` | 3 — idle, jump, run | 4 — criminal, cyborg, skater ×2 | Themed subset |
| **Animated Characters Retro** | 1 — `characterMedium` | 3 | 4 | Themed subset |
| **Animated Characters Survivors** | 1 — `characterMedium` | 3 | 4 | Themed subset |

### Shared rig (58-bone humanoid)

Standard, cleanly-named skeleton — the same across all animated-character packs:

```
Hips · Spine · Chest · UpperChest · Neck · Head
Left/Right: Shoulder → Arm → ForeArm → Hand (+ Index1-3, Thumb1-2)
Left/Right: UpLeg → Leg → Foot → Toes
IK/ctrl: HipsCtrl, FootIK, KneeCtrl, FootRollCtrl, Heel/ToeRoll
```

Because the rig is shared, **animations and skins are cross-compatible** — e.g. the
Bundle's 17 clips can drive the Protagonists/Retro/Survivors `characterMedium`, and
any skin fits any body. (Verify bone-name identity the first time you actually mix
Bundle anims onto a themed-pack model — almost certainly identical.)

### Reskin — HOW ✅ (obvious + clean)

- The converted glb ships **one mesh, one material named `skin`, and NO baked
  texture** (`images: []`).
- Skins live in `<pack>/Skins/*.png` (Bundle: 51; themed packs: 4), with editable
  `Skins/Source/*.svg`. All share one UV layout.
- **Reskin = assign the chosen png as the `skin` material's albedo at load time.**
  Babylon: load glb → `scene.getMaterialByName('skin')` → set `albedoTexture`.
- tosijs-3d: a `skin="…"` attribute on `b3dBiped` drops right out of this.

### Equip — HOW ✅ (standard bone attach)

- **Attach points** (bone nodes): `Head` (hats / ears / masks / mouths),
  `LeftHand` / `RightHand` (weapons / tools), `Hips`·`Spine` (tails).
- **Accessories**: `Animated Characters Bundle/Accessories/Animals/*.fbx` — ears,
  tails, mouths, etc. The pipeline *can* convert these one-to-one, but the pack is
  currently **shelved** (`"shelved": true`), so they are neither built nor shipped —
  nothing consumes them, and under the current model building something publishes it.
  Drop the flag and `bun run scan --write` if this workflow gets picked up again.
- **Equip = parent the accessory to the target bone node** (Babylon
  `attachToBone` / parent to the joint TransformNode).
- ⚠️ **OPEN:** confirm each accessory's authored *origin/orientation* sits correctly
  when parented to its bone (convert one, parent to `Head`/`RightHand`, eyeball).
  Kenney usually authors accessories at the character origin to drop onto the bone —
  verify, and note any per-accessory offset here when found.

---

---

## ⭐ Modular kit grids & scale (world-building)

Measured world-space footprints (glb, node transforms applied). **Two grid families:**

| Kit | Base footprint (X×Z) | Family |
| --- | --- | --- |
| **Nature Kit** | 1 × 1 | 1-unit ✅ |
| **City Kit** (Roads / Commercial / Suburban / Industrial) | 1 × 1 | 1-unit ✅ |
| **Road Pack** | 1 × 1 | 1-unit ✅ |
| **Mini Dungeon** (and Mini * kits) | 1 × 1 | 1-unit ✅ |
| **Hexagon Kit** | 1-unit hex (~1 × 1.15) | 1-unit (hex topology) |
| **Platformer Kit** | ~1 × 1 (beveled blocks) | 1-unit |
| **Building Kit** | 2 × 2 | its own unit |
| **Modular Space Kit** | 4 × 4 floor · walls 2w × ~4h | modular interior |
| **Modular Dungeon Kit** | 4×4 cell · walls 2w × ~4h · `template-*` | modular interior |
| Furniture Kit | real-scale props (table ≈ 0.84 m) | sits inside rooms |

- **1-unit family — Nature + City + Roads + Mini + Hexagon all share a 1×1 cell.** So
  you CAN assemble outdoor spaces from Nature and embed cities/roads/paths on the same
  grid. This is the headline: outdoor world-building is directly mixable.
- **Modular interior family — Modular Dungeon + Modular Space are the SAME system**
  (4×4 floors, 2-wide × ~4-tall walls, identical `template-floor/wall/*` names) at 4×
  the 1-unit cell. Mix within the family freely; **scale ×4** to bridge to 1-unit props.
- Always measure a base tile before mixing families — the 1-unit and 4-unit systems
  don't share a cell size.

## ⭐ Tile naming ↔ connectivity (auto-assembly from names)

Kenney names modular tiles by a **connectivity vocabulary** — words, but 1:1 mappable
to a binary open/closed edge model, so a map can be assembled knowing only the scale +
tile names. The SAME vocabulary repeats across sub-types and largely across kits:

| Connectivity | Nature (`ground_path*`/`ground_river*`) | City (`road-*`) | Edges open | Distinct rotations |
| --- | --- | --- | --- | --- |
| straight (2 opposite) | `Straight` | `road-straight` | N+S | 2 |
| turn 90° (2 adjacent) | `Bend` / `Corner` | `road-curve` / `road-bend` | N+E | 4 |
| T-junction (3) | `Split` | `road-intersection` | N+E+S | 4 |
| cross (4) | `Cross` | `road-crossroad` | N+E+S+W | 1 |
| dead-end (1) | `End` / `EndClosed` | `road-end` | N | 4 |
| filler / cap | `Tile` / `Open` / `Side` | — | 0 | — |

- Nature's `ground_path*` and `ground_river*` are **identical token sets** — one scheme,
  two skins. City roads use the same *concepts* with slightly different words → a small
  per-kit alias table (`bend/curve/corner`→turn, `split/intersection`→T,
  `cross/crossroad`→X, `end`→dead-end) unifies them.
- With `name → (edgeMask, symmetry)` + the 1-unit grid + 4 rotations, you can
  auto-assemble road/path/river networks from a binary open/closed map — the same
  workflow as our own tile naming.
- **Exceptions:** **Road Pack is numeric** (`tile000`–`tile293`) — NOT self-describing,
  needs a manual lookup (prefer City Kit - Roads, which is semantic). **Hexagon Kit**
  uses hex connectivity (`path-corner`, `-corner-sharp`, `-crossing`, `-intersectionA/B`,
  `-end`) → a 6-bit hex edge-mask, A/B disambiguating rotationally-distinct junctions.
- Cosmetic suffixes are **additive, same connectivity**: `-barrier`, `-sidewalk`,
  `-line`, `-pavement`, `-square`. Strip them to get the base connectivity token.

### Encoding it in metadata (so naming consistency doesn't matter)

Because `metadata.json` is overlaid down the tree and hand-editable, we encode the
grid + connectivity **there** — our metadata is the source of truth, not Kenney's
filenames. Consistent naming just lets us bulk-derive it via rules; inconsistent or
numeric kits get explicit entries. Proposed fields on a pack's `metadata.json`:

```json
{
  "grid": { "shape": "square", "unit": 1 },
  "tileRules": [
    { "match": "*Straight",        "edges": "NS" },
    { "match": "*Bend|*Corner",    "edges": "NE" },
    { "match": "*Split",           "edges": "NES" },
    { "match": "*Cross",           "edges": "NESW" },
    { "match": "*End",             "edges": "N" }
  ],
  "tiles": {
    "tile022": { "edges": "NS" },
    "tile047": { "edges": "NE", "rot": 90 }
  }
}
```

Resolution order for a tile's open edges: explicit `tiles[name]` → first matching
`tileRules` → (fallback) the name vocabulary above. So semantic kits (Nature, City)
need only a few `tileRules` — overlaid from a shared parent so path+river+roads reuse
one table — while the numeric **Road Pack** gets explicit `tiles` entries (authored
once, versioned), and any per-tile art quirk gets a `tiles` override with a `rot`.

Same principle as the `convert` specs: **metadata is the durable, shared source of
truth; the assets are just payload.** An assembler in tosijs-3d reads `grid` +
resolved edges and places rotated instances on the grid from a binary open/closed map.

---

## ⭐ Quaternius — Universal Animation Library (UAL)

**Every animation is already here.** Four megafiles under `assets/quaternius/`,
and nothing needs re-downloading or re-exporting to get a clip we are not using
yet — subset again with a longer list.

| file | clips | size | notes |
| --- | --- | --- | --- |
| `UAL1.glb` | **120** | 20.4 MB | library 1, in-place |
| `UAL1_RM.glb` | 120 | 20.4 MB | **root motion** — see below |
| `UAL2.glb` | **134** | 19.8 MB | library 2 |
| `UAL2_RM.glb` | 134 | 19.8 MB | root motion |

Each is **one mesh, zero images, and ~75% animation data** (15.4 MB of UAL1's
20.4 MB is animation accessors). That is why subsetting pays so well and why
texture optimisation would not: there are no textures.

### `_RM` is root motion, and is deliberately not used yet

Root motion means the CLIP translates the root node. A controller that also
moves that node — `tosijs-3d`'s `b3d-biped` moves it with `moveWithCollisions`
and writes `position.y` for its ground snap — will fight it: the animation
shoves one way, the controller the other. Symptoms are drift, stutter, or a
character travelling faster than its input says.

So the non-RM files are the ones to consume today. Keep the RM ones: they are
exactly what an intent-driven locomotion model wants, where the character's
movement comes FROM the animation rather than being painted over it (see
`tosijs-3d/MOBILITY-DESIGN.md`).

### Subsetting — a `convert` spec, no Blender

It is part of the normal pipeline: a third spec shape alongside `merge` and
`single`, so `bun run convert` (and therefore `bun run build`) produces it,
cached by input signature and spec like everything else.

```jsonc
// assets/quaternius/metadata.json
{ "convert": [
  { "output": "UAL1_core.glb", "input": "UAL1.glb",
    "clips": ["Idle_Loop", "Walk_Loop", "Jump_*"] }
] }
```

`bin/subset-glb.ts` is also a CLI, which is how you explore:

```sh
bun bin/subset-glb.ts assets/quaternius/UAL1.glb --list          # every clip name
bun bin/subset-glb.ts assets/quaternius/UAL1.glb \
  derived/quaternius/UAL1_core.glb  Idle_Loop Walk_Loop 'Jump_*'  # ad-hoc subset
```

A glTF is a JSON header over a binary blob, so dropping animations is surgery on
the header plus a rebuild of the blob — exact, fast, lossless for what it keeps,
and it does not round-trip through Blender's importer and exporter. It also does
not crash on packs this size, which a Blender re-export does.

Names may end in `*` to keep a family. A name that matches nothing is a **fatal
error**, not a warning: a silently-missing clip becomes a character frozen in one
state at runtime, and tracing that back to a typo is miserable.

Output goes to `derived/`, which is **gitignored** — subsets are build artifacts,
the megafiles are the source of truth. Originals are opened read-only.

### The current core subset

`derived/quaternius/UAL1_core.glb` — **39 of 123 clips, 20.4 MB → 6.28 MB (69%
smaller)**, structurally validated (accessors in bounds, skin and mesh intact):

- locomotion: `Idle_Loop`, `Walk_Loop`, `Jog_Fwd/Bwd/Left/Right_Loop`,
  `Sprint_Enter/Loop/Exit`, `Turn90_L/R`
- crouch: `Crouch_Idle/Fwd/Bwd/Left/Right_Loop`, `Crouch_Enter/Exit`
- jump: `Jump_Start`, `Jump_Loop`, `Jump_Land` — **split**, so a wind-up can hold,
  an airborne loop can last as long as the flight, and landings exist
- water: `Swim_Fwd_Loop`, `Swim_Idle_Loop`
- misc: `A_TPose`, `Interact`, `Dance_Loop`, `Driving_Loop`
- **gunplay**: `Pistol_Idle_Loop`, `Pistol_Aim_Up/Neutral/Down`, `Pistol_Shoot`,
  `Pistol_Reload` — the three aim poses are the shape a pitch-blended aim layer
  wants (tosijs-3d's `aimPoseWeights` takes exactly up/level/down), and
  `Pistol_Idle_Loop` is a whole ready STANCE rather than a torso pose, because a
  character holding a weapon stands differently. They cost 1.28 MB of the 6.28,
  which is the single biggest line in this subset and was added deliberately:
  without them an armed character aims with his walk cycle, which reads as a
  grafted-on weapon rather than a held one.

  UAL2 ships `Bow_Aim_Up/Neutral/Down`, `Bow_Notch`, `Bow_Shoot` and
  `Bow_RapidShoot_Loop` in the same shape, and UAL1 also has `Sword_Attack`,
  `Punch_Jab/Cross` and the `Spell_*` family — so a melee or archery set is a
  merge away when something needs one.

**If a consumer needs a clip that is not in there, add it to the list and
regenerate.** The whole library is sitting in `assets/`.

### Worth knowing

- The libraries carry a full action vocabulary beyond locomotion — combat
  (`Sword_*`, `Punch_*`, `Pistol_*`, `Spell_*`, `Hit_*`, `Death01/02`),
  climbing (`ClimbLedge`, `Climb_Up/Down/Left/Right_Loop`), `Crawl_*`, `Roll`,
  `Dodge_Left/Right`, sitting, counter/shop interactions. Run `--list` before
  assuming something needs authoring.
- **Not yet done: precision and keyframe-rate reduction.** Rotations are float
  quaternions at the exported sample rate; quantising and/or resampling would cut
  the remaining animation bytes again. Subsetting was the order-of-magnitude win,
  so this is the next lever rather than the first.
- **`scale` is not applied to subsets.** The input is already a built glb at the
  scale it was authored; silently resizing it on the way through would be a
  surprise. Blender specs still honour it.

## Settled questions (living log)

**The open ones moved to the board** — `virta list "project:static-assets"`, seeded
2026-10-01 as #2704–#2713: edge-mask metadata, rotation origin, Road Pack
connectivity, cross-family scale, accessory snap, cross-anim bone identity, 2D
assets, the kits whose names carry no semantics, audio, and UI icons. They are work,
and work drifts when it lives in two places.

What stays here is what was DECIDED, which is documentation rather than a task:

- [x] ~~**Quaternius `characters/` + `hairstyles/`**~~ — **done.** 148 files → 7
  libraries: `hairstyles` (38 models, 13.8 MB) and characters split by style+gender
  (~15 MB each, because 2K PBR maps put the whole folder at 67 MB, over the host's
  25 MiB per-file cap — see CLAUDE.md). The rig survives the merge intact: 65 joints,
  identical names and order, inverse-bind matrices bit-identical, and every node
  UAL1_core animates is present — so the UAL clips still drive these characters.

- [x] ~~**Animated Characters Bundle as a library**~~ — **shelved instead.** Nothing
  consumes it: tosijs-3d uses the Quaternius rig, and the Bundle's *characters* were
  never buildable anyway (retargeting, above), so all that was ever produced were 41
  static accessories. Marked `"shelved": true`, so it is not built and therefore not
  shipped. To revive: drop the flag, `bun run scan --write`, and consider giving it a
  `library` spec rather than 41 individual paths.

- [x] ~~**Category rules for the rest**~~ — swept all 48. Six needed rules and now
  have them: Coaster (141 of 183 under `coaster`; the useful facet is track type —
  steel/flume/monorail/…), City Commercial (`low-detail-building-*` LODs split
  `building` in two), Modular Dungeon + Modular Space (`template-` prefixes hiding
  wall/floor), Marble (`s-curve-*` → a one-letter `s` category), Minigolf
  (support/supports). Plus Brick Kit, done earlier.

## Quaternius nature library (`quaternius/libraries/nature.glb`)

A curated third of the Ultimate Nature Pack: 64 of 150 models, 3.3 MB. Base
trees (CommonTree, PineTree, BirchTree, Willow ×5, PalmTree ×4), dead trees,
bushes, cacti, grass, flowers, plants, a stump and a log.

**Left out on purpose:** every `_Snow`, `_Autumn` and `_Moss` variant, and the
rocks. tosijs-3d colours vegetation by climate and season in its biome shader
and makes rocks procedurally, so the variants add nothing there, and leaving
them out keeps this from being a mirror of a pack its author sells.

- Source: `assets/quaternius/nature/source/OBJ` (the pack as bought), list in
  `nature/keep.txt`, converted one by one with
  `Blender --background --factory-startup --python bin/blender-export.py -- single in.obj out.glb`
  into `nature/glb/`. The library spec reads that folder. Converted by hand
  rather than as `convert` specs because a spec's output is itself published,
  which would put all 64 individual files on the CDN as well.
- Scale: a tree is 2.5 to 5 units tall, so tosijs-3d's rules scale trees by
  about 3 to 4.5.
- **Material names are load-bearing.** Quaternius' own (`Wood`, `Green`,
  `DarkGreen`, `White`, `Black`, `Leaves`, …) survive into the glb, and
  tosijs-3d's decorator maps them to roles (leaf, evergreen, bark). Renaming
  them breaks the shading silently.

## The Base Mesh (`thebasemesh/<category>/`)

CC0 base meshes from thebasemesh.com's model library (about 1,250, in its
own 30 categories: kitchen, furniture, tools, …). Each asset downloads as a
zip of fbx, obj and glb at REAL-WORLD SCALE with UVs and no materials; only
the glb is kept, under the site's category. The meshes are quad models
(the glb is triangulated), modest in size: a sample of twelve ran from 370
to 10,400 triangles, 9 to 350 KB. They ship one glb per asset, PICKED, not
mirrored.

| File | Triangles | Size | Notes |
| --- | --- | --- | --- |
| `kitchen/teapot.glb` | ~4,800 | 19 cm tall | lid a separate node; tosijs-3d's material preview mesh |
| `decoration/globe.glb` | ~1,500 | 42 cm tall | `globe` (the ball) and `globe_base` (stand and meridian) separate |

## Blender Human Base Meshes (`blender/human-base-meshes/`)

CC0, Blender Studio and community contributions: the Human Base Meshes asset
bundle (v1.4.1), one .blend. Only the two realistic
bodies are exported (the stylized pair were judged not worth shipping), at the
base level, smooth-shaded, each at the origin with its eyes:

| File | Triangles | Height | Size |
| --- | --- | --- | --- |
| `body-female-realistic.glb` | ~23k | 1.65 m | 560 KB |
| `body-male-realistic.glb` | ~23k | 1.69 m | 560 KB |

A-pose, facing +Z, metres, no materials. Inputs for the universal character
builder (auto-rig any mesh). Male and female share one topology, vertex for
vertex.

## Tonio's library (`tonio/creatures/`, `tonio/bipeds/`, `tonio/props/`)

Tonio's generated assets, organised by what they are, not the part they play (a raven
can be a game's hero): one folder per subject, named by its slug, holding its reference
sheet(s) (`<slug>-reference*.jpeg`) and its meshes named by triangle count
(`<slug>-10k.glb`; `-full.glb` and `-2M.glb` are the originals, kept but too big for the
CDN).

- **`creatures/`**, the bestiary: everything alive that does not rig on the humanoid
  skeleton, by body plan (four-legged, birds, fish, serpents, floaters, riders and
  centaurs). The dog and cat have `rigged/` (Blender, blender-rigging skill: 41 joints,
  clips with speed and once in each glTF animation's extras); so does the snow pup.
- **`bipeds/`**: everything that rigs on the humanoid skeleton: people, humanoid monsters,
  anthropomorphic animals, bipedal mechs.
- **`props/`**: vehicles, weapons, scenery.

Each section's metadata.json holds the publish rules and `entries`, the catalogue's
hand-kept half (name, plan or kind, tags, license, made_for); `bun bin/library.ts`
writes each section's `catalogue.json` from that and the files (triangles, joints,
clips), which the tosijs-3d content library reads. CC BY 4.0 from the tonio namespace,
except where a subject's own metadata.json says otherwise: the set first released in
`tonio/ai` stays CC0 there and here (`tonio/ai` keeps its files and URLs: tosijs-3d and
Dramatis load them), and Prince of Destruction 3D's subjects (copied from
`pod-3d/assets`, which keeps its own) carry `x-made-for: Prince of Destruction 3D`.
PoD's manifest calls some of its meshes rigged: pod-3d rigs them at load, the files
are not skinned. `_meshy-rig/` (Meshy's rig on a Mixamo skeleton) is never published.
`local/inventory/` (untracked) has the inventory these were gathered from and a log of
every move and copy. `bin/meshy/` is the Meshy pipeline (image to textured mesh,
remeshed to 10k and 3k; the key from the environment).
