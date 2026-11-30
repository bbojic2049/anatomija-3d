# Anatomija 3D

A 3D anatomy study tool that runs in the browser on one computer, offline. Bones and bone landmarks are named in Serbian with Latin below; other body systems are layers that can be switched on and off. Interface in Serbian (Latin script). For personal study only.

## Use it online

https://bbojic2049.github.io/anatomija-3d/ (works on a laptop and on a phone).

## Run it on your own computer

Double-click `viewer\Pokreni.bat`. A small window opens (leave it open) and the tool opens in the browser at `http://localhost:8123/`. Close the window when done. Nothing is installed and no internet is needed.

To use it on another Windows computer, copy the whole `viewer` folder there.

## What is where

| Folder | Contents |
|---|---|
| `viewer\` | The tool. `public\` holds the page, the code (`js\`), the models and data (`data\`) and three.js (`vendor\`). |
| `converter\` | Scripts that build `viewer\public\data\` from the Z-Anatomy Blender file. Needed only to rebuild. |
| `research\` | Serbian name glossaries with sources, the Z-Anatomy inventory and Latin term table. |
| `docs\check\` | Check renders of the converted model. |

## Correct a Serbian name

1. Edit the term in `research\kosti-latin-srpski.csv`, `research\skelet-strukture-latin-srpski.csv` or `research\obelezja-latin-srpski.csv` (open in Excel, keep it as CSV UTF-8).
2. From the project folder run `py -m converter.build_names`.
3. Reload the page.

Status values: `confirmed` (found in a Serbian source), `derived` (built from confirmed parts), `unconfirmed` (shown with a "?" in the tool and left out of Serbian quiz questions).

## Rebuild the models

Needs Blender 4.2 (portable copy in `%LOCALAPPDATA%\Programs\blender-4.2.3-windows-x64`) and the extracted `Startup.blend` in `%LOCALAPPDATA%\anatomija-3d-work\z-anatomy`. Then, from the project folder:

```
powershell -ExecutionPolicy Bypass -File converter\run.ps1
py -m converter.build_names
```

## Tests

```
py -m unittest discover -s converter\tests -t .
cd viewer
node --test tests\logic.test.mjs
```

## Publish a change

Commit, then run `powershell -ExecutionPolicy Bypass -File publish.ps1`. It pushes the source and updates the public site.

## Licence

See `LICENSE.md`. In short: the models in `viewer\public\data\` are adapted from Z-Anatomy (CC BY-SA 4.0), which builds on BodyParts3D (CC BY 4.0, The Database Center for Life Science). They stay under CC BY-SA 4.0: anyone who passes the tool on must keep the attribution (shown under "O programu") and share under the same licence. three.js is MIT licensed.
