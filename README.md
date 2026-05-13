# Three.js Palette Material Test

A small Three.js implementation of a palette material workflow inspired by Imphenzia's PixPal material-map tutorial.

The demo uses one palette atlas plus companion maps to drive multiple material properties from UV placement:

- `BaseColor` provides the visible palette colors.
- `Emission` marks glowing areas, with adjustable emissive intensity and bloom.
- `Attributes` controls material response, such as reflective and matte regions.

It includes two scenes:

- `/` shows procedural test objects: wrapped spheres, cubes, stacked swatch blocks, animated UV sampling, scene AO, HDRI/background controls, and base-color grading.
- `/model.html` loads `Model/Imphenzia-PixPal.glb` and applies the same palette material technique to the GLB model.

## Run

```bash
pnpm install
pnpm dev
```

Then open the local URL printed by Vite.

## Build

```bash
pnpm build
pnpm preview
```

## Credit

Material workflow and sample art direction inspired by Imphenzia's PixPal tutorial: [Imphenzia on YouTube](https://www.youtube.com/watch?v=9ljoYSVRWy4).
