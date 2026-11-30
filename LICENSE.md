# Licence

## 3D models and data

The files in `viewer/public/data/` (`*.glb`, `structures.json`, `landmarks.json`) are adapted from:

- **Z-Anatomy - The libre 3D atlas of anatomy** - CC BY-SA 4.0 - https://github.com/Z-Anatomy/Models-of-human-anatomy
- **BodyParts3D**, © The Database Center for Life Science, licensed under CC Attribution 4.0 International

Changes made: exported per body system to glTF, subdivision removed, vessel and nerve tubes coarsened, muscles and nervous system simplified, materials replaced by one colour per system, landmark positions extracted from the label leader lines and mirrored to the left side.

These adapted files are licensed under **Creative Commons Attribution-ShareAlike 4.0 International** (https://creativecommons.org/licenses/by-sa/4.0/). Latin names come from the Z-Anatomy `TA2.csv` table (`research/z-anatomy/TA2.csv`, same licence).

Z-Anatomy also lists two included reference models under non-commercial licences (inner ear, University of Dundee, CC BY-NC-SA 4.0; kidney, Lissie Cowley, CC BY-NC 4.0). Do not use this project commercially.

## Serbian names

The Serbian glossaries in `research/` and `viewer/public/data/names-sr.csv` are licensed under CC BY-SA 4.0. They are compiled from the sources listed per term and are not an official terminology.

## Code

The viewer and converter code in this repository is also shared under CC BY-SA 4.0, following the Z-Anatomy authors' reading of share-alike for applications built around the model.

## Third-party software

`viewer/public/vendor/` contains three.js, MIT licence (see `viewer/public/vendor/LICENSE`), including the Draco decoder (Apache License 2.0).

## Disclaimer

For study only. Not medical advice.
