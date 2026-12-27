# Organic Sounds

[Play the instrument](https://alex-zhilkin.github.io/organic-sounds/)

Organic Sounds turns a moving protein shape into a melody with a soft chord underneath it. It runs in the browser using Web Audio, WebGL and LAMMPS compiled to WebAssembly.

## Try it

Press **Play** and watch the highlighted bead. Click any bead to play it yourself. Drag the model to rotate it.

- **Spatial** follows nearby beads across folds. **Chain** plays them in sequence.
- **Flow** builds a four-bar rhythm from the shape. Choose a fixed note division to keep a steady pulse.
- **Unfold** pulls the ends apart. **Release** lets the chain move freely again. Listen for the filter opening as the chain stretches.
- **Motion** controls simulation speed independently of tempo. **Heat** adjusts random motion. Turn Motion down to zero to hold a shape.
- **Pad** mutes or restores the background chords. Its slider sets their volume.

## Loop a phrase

When you hear a phrase you like, tap **Loop 4 bars** or press **L**. The instrument finishes the current bar and repeats it with the three preceding bars in order. Tap before the fourth bar and it finishes the first four. You can also start with **Loop 4 bars** instead of Play.

The four marks fill in amber during capture and green during playback. Tap residues to improvise over the repeating melody and chords. Tempo, voice, effects, pad mix and camera controls stay live. Tap the loop button again to cancel capture or return to the simulation. Adjusting Heat, Motion or Unfold during replay also resumes live movement.

The loop lives in this tab. It keeps the generated notes and a short history of the protein’s movement in memory. At each repeat the shape eases back over an eighth note. Manual taps stay outside the loop. Rewinding or changing the protein, motion source, scale, order or rhythm clears it.

## Choose a view

Open **Beads** in the upper right to switch views while the same phrase plays. **Ribbon** follows the chain with a smooth, shaded band. **Backbone** traces the alpha carbons. **Ball & stick** shows individual atoms and their connections, and **Space fill** shows how the atoms pack together. Click the model in any view to play a residue.

In **Live LAMMPS**, the atom views are illustrative. Groups of atoms follow the moving beads and may overlap or stretch apart. Choose **NMR ensemble** or **PDB structure** under the protein name for the reference coordinates.

## What the model means

Live mode starts one bead at each alpha carbon. Neighboring beads are linked by springs, and a Langevin bath adds drag and random forces. The model uses reduced units and has no explicit water. It is a musical approximation and cannot predict protein folding.

Reference mode plays the deposited structures. Transitions between NMR models are interpolated for music and have no measured time order. Villin uses a single crystal structure.

| Structure | Residues | RCSB Protein Data Bank |
| --- | ---: | --- |
| Pin1 WW domain | 39 | [1I6C](https://www.rcsb.org/structure/1I6C) |
| Chignolin | 10 | [1UAO](https://www.rcsb.org/structure/1UAO) |
| Trp-cage | 20 | [1L2Y](https://www.rcsb.org/structure/1L2Y) |
| Villin HP35 | 35 | [1YRF](https://www.rcsb.org/structure/1YRF) |

## Run locally

The site is self-contained. Serve `docs/` over HTTP so the browser can load the simulation worker. For example, from the repository root with Python 3 installed, run

```sh
python -m http.server 8000 --directory docs
```

Open [localhost:8000](http://localhost:8000/). GitHub Pages publishes the same `docs/` directory on `main`.

## Development

The app source lives in `docs/`. The music and simulation checks use Node.js 22 or later. No dependency installation is needed.

```sh
node music.test.cjs
node looper.test.cjs
node render.test.cjs
node benchmark.mjs
```

Run `node prepare.cjs` to rebuild `docs/ensemble.js` from the PDB files in `data/`. Commit the rebuilt file along with any structure changes.

## Credits

- [LAMMPS](https://www.lammps.org/) runs in a Web Worker using the serial build of [lammps.js 1.6.2](https://www.npmjs.com/package/lammps.js/v/1.6.2). See the [upstream source and build scripts](https://github.com/andeplane/lammps.js/tree/c6e5499716c87ba688d60e9b90edbc49d5fb748c) and [bundled license](docs/engine/LICENSE).
- [Manrope](https://github.com/googlefonts/manrope) is distributed under the [SIL Open Font License](docs/LICENSE).
