# Banxu Nest · 板序

[简体中文](README.zh-CN.md) · [Sample job](examples/kit.banxu.json) · [DXF & validation notes](docs/validation.md) · [Contributing](CONTRIBUTING.md) · [MIT](LICENSE)

Arrange flat DXF parts on rectangular sheets, check the clearances and export one drawing per sheet. The browser app and the Node.js command line share the same geometry engine. Both run offline.

![Seventeen labeled parts on one sheet. Four motor plates with circular openings sit below four interlocking gussets.](examples/sheet-01.svg)

*The built-in example uses five synthetic part designs. All 17 pieces fit on a 1,200 × 660 mm sheet with a 6 mm part gap and a 14 mm edge margin. Net material yield is 66.64% after holes are deducted.*

## Try a layout

1. Download the source ZIP from **Code → Download ZIP** and extract it. Open **`index.html`** in a recent desktop browser with WebAssembly enabled. Keep the `src` and `web` folders alongside it. Select **EN** in the toolbar for English.
2. Try moving one of the orange gussets. The editor rejects a move that crosses the margin or leaves too little space between parts. Select a part and press **R** to try the next allowed angle.
3. Choose **New**, then drop [a sample DXF](examples/parts/03-link.dxf) into the window. Set the quantity and sheet dimensions, choose the allowed rotations and select **Auto nest**.
4. Check **Placed parts** and the validation status. Click **Export → All sheets → Download ZIP** to get the project, a parts table, a DXF drawing and an SVG preview for each sheet.

Use **Save** to keep an editable `.banxu.json` file. **Open** restores the project. The app has no autosave. It keeps only your language preference in local storage. Drawings are read in the browser without a server or telemetry.

## A small example you can check by hand

The two [L-shaped parts](examples/angle.dxf) below each span 80 × 80 mm and have 30 mm legs. Two bounding boxes need 161 mm side by side with a 1 mm gap. Rotating one part by 180° lets their outlines interlock on a **111 × 80 mm** sheet.

Open [the saved layout](examples/interlock.banxu.json) in the app, or use Node.js 20 or newer from the extracted folder. No npm installation is needed.

```sh
node cli.cjs --stock 111x80 --edge 0 --gap 1 --rotation half --qty 2 --check examples/angle.dxf
```

Change `half` to `fixed` and compare the sheet count. The zero edge margin here is for the geometry example only.

## Batch processing

```sh
node cli.cjs --demo --out run-demo
node cli.cjs --project run-demo/project.banxu.json --check
node cli.cjs --stock 1200x660 --edge 14 --gap 6 --rotation quarter --qty 4 --out run-links examples/parts/03-link.dxf
```

- `--check` prints a JSON report without writing files. `--out` requires a new directory.
- `--rotation` accepts `fixed` (0°), `half` (0° and 180°) or `quarter` (90° increments). Parts are never mirrored.
- `--unit mm|cm|m|in` supplies missing units only. `--qty` applies to each part in the input drawings. All sheet dimensions, gaps and margins are in millimetres.
- `--project` preserves saved positions. Add `--repack` to solve again. `--stock-layer` adds a reference outline.
- Exit code 0 means a complete valid result, 1 an input or I/O error and 2 an incomplete or invalid computed layout. Use `--help` for the supported combinations.

## What to expect

The solver tries several part orders and candidate positions, including alignments on concave edges. It favors fewer sheets. A separate pass checks IDs, rotations, margins, gaps and completeness before export. Layouts can span multiple sheets. The search is heuristic and can miss a better arrangement. It leaves holes empty.

| Input or output | Scope |
| --- | --- |
| DXF in | Planar ASCII model-space geometry. Lines, arcs, circles and ordinary 2D polylines with bulges. Explode blocks, convert splines and remove construction geometry first. |
| DXF out | Millimetres, `BX_OUTER` and `BX_HOLE`. Circles and arc bulges are preserved. The optional `BX_STOCK` layer is for reference. |
| Project and reports | A versioned JSON project, UTF-8 CSV with coordinates, angles and net areas, and labeled SVG previews. |
| Working limits | Up to 300 pieces per job, 50 DXF files per import and 8 MiB per drawing. Smaller limits apply to complex contours. See [limits and tolerances](docs/validation.md). |

Review units, geometry, clearances and layers independently in your CAD/CAM software. This tool produces layout drawings. It does not generate machine instructions, apply kerf compensation or plan toolpaths.

## Build and test

```sh
node --test
node scripts/build.cjs
```

The build creates `dist/Banxu-Nest-0.1.0.html`, a portable single file. The repository includes the generated WebAssembly module and [its C++17 source](src/predicates.cpp). Rebuilding the kernel is only necessary for changes to that source.

[Validation notes](docs/validation.md) cover independent DXF checks using ezdxf and Shapely, seeded test jobs and the project format. [Contributions](CONTRIBUTING.md) are welcome in English or Chinese. Please share synthetic examples that you have the right to publish.

Released under the [MIT License](LICENSE).
