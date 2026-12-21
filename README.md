# ArchPilot

**Knowledge-constrained floor plan reconstruction and architectural spatial analysis**

ArchPilot is an independent research prototype exploring how architectural domain knowledge can help convert raster residential floor plans into editable geometry, meaningful room boundaries, and explicit area calculations. It combines computational geometry, classical computer vision, wall-axis priors, and an interactive human-in-the-loop workflow.

**Current version: V0.3 — Axis-based reconstruction and area accounting**

> Research prototype, not a production AI model or a certified floor-area survey. The E138 example is visually assisted and reviewed; it is not the output of an end-to-end automatic recognition pipeline.

## Try it

- **Interactive browser demo:** [docs/demo.html](docs/demo.html) — download the raw HTML and open it in a modern browser. No installation, API key, server or network required. The current interface is in Chinese; see the English quick-start below.
- **Project overview:** [docs/index.html](docs/index.html) (static page prepared for GitHub Pages).
- **Example DXF:** [examples/e138/reconstruction.dxf](examples/e138/reconstruction.dxf).
- **Area schedule:** [examples/e138/areas.csv](examples/e138/areas.csv).

![E138 reviewed reconstruction with suite boundaries](docs/e138-preview.jpg)

## Motivation and research question

Sales brochures, scans, and raster drawings often lack structured geometry. Conventional CAD area extraction assumes that accurate closed room boundaries already exist, which makes it impractical for many legacy drawings. The research question is whether architectural priors and image analysis can reduce manual redrawing while preserving dimensional and topological consistency.

The key design decision is to encode architectural knowledge rather than treat every dark pixel or line as a wall.

## Method

1. **Calibration:** use known dimension annotations to estimate X/Y millimetres per image pixel; compare multiple references, lock the scale, and warn about inconsistent calibration.
2. **Wall-axis hypotheses:** identify straight horizontal/vertical bands using image intensity and continuity; use nominal 100/200 mm wall-thickness priors and connected wall geometry. A 100 mm wall can use a centre or side axis.
3. **Topology:** join compatible perpendicular axes and infer limited collinear gaps around openings. Inferred closures are topological boundaries, not solid wall geometry.
4. **Spatial geometry:** recover candidate closed free-space polygons, with a separate outer envelope estimate. The model retains editable room, wall, door/window, and outline geometry.
5. **Area accounting:** separate room interior area from the independent suite-axis outline; apply explicit balcony and excluded-zone coefficients under the project convention.
6. **Verification/export:** inspect overlap and calibration inconsistencies, retain the existing reviewed example when automatic completeness is too low, export layered DXF and CSV.

The current implementation uses deterministic heuristics. It does **not** yet implement a learned segmentation model, OCR, a language-model agent, or automatic semantic room labelling.

## Case study: E138 residential layout

The supplied raster plan is annotated as approximately 138 m² gross building area. The reviewed model includes 16 functional zones, 43 wall bands, 19 door/window spans and two independent suite-axis polygons. The original identifying title/footer is cropped.

| Measurement | Value |
|---|---:|
| Main net room-use area | 89.97 m² |
| All modelled zone interiors (full area) | 105.81 m² |
| Coefficient-weighted net zone area | 93.85 m² |
| Main suite-axis outline | 103.00 m² |
| Balcony axis outline, full area | 9.18 m² |
| Balcony contribution, 50% | 4.59 m² |
| Estimated suite-axis area | 107.59 m² |
| Estimated ratio to annotated gross area | 77.96% |

The example applies a user-defined estimation convention: balcony half area; bay windows and equipment platforms zero contribution. Room-zone interior areas remain expressed at full geometric area. These are **not** property-registration measurements and have not been independently validated against original CAD or surveying data.

## English quick start

1. Open the standalone demo and use the preloaded E138 reviewed case.
2. Switch between **Original (原图)**, **Overlay (叠加)** and **Reconstruction (复原图)**.
3. Toggle **Wall axes (墙体轴线)** and **Suite outline (套内轮廓)** in the canvas toolbar.
4. Select a room or an outline to inspect/edit its properties and geometry. The right panel separates net use area, total zone area, suite-axis area, and estimated efficiency.
5. Use **Export DXF (导出 DXF)**, **Area CSV (面积 CSV)**, or **Save project (项目 JSON)**.
6. For a new image, use **Import image (导入户型图片)**, supply real dimension references, complete calibration, and run **One-click wall/space recognition (一键识别墙轴与空间)**. Inspect the provisional result and correct incomplete geometry.

## Reproduce and test

Requires Node.js and Python 3 (standard library for building the HTML).

```bash
node tests/test_architecture.js
node tests/test_ui_mock.js
python scripts/build_demo.py
node scripts/export_example.js
```

The tests cover polygon area, overlaps, nominal wall priors, virtual opening closure on synthetic geometry, independent suite accounting, calibration warnings, and mock UI interactions. The example DXF was independently parsed/audited using ezdxf (zero audit errors or fixes).

The initial test suite does **not** establish real-world recognition accuracy or full browser end-to-end reliability. On the complex E138 sales plan, the experimental automatic pipeline recovered only one enclosed candidate, so the manually reviewed case is retained. The current baseline is therefore an honest failure case for improving automatic reconstruction.

## Repository structure

| Path | Purpose |
|---|---|
| `src/core.js` | Geometry, image candidates, connected regions, DXF serialization |
| `src/architecture.js` | Architectural priors, axis connections, scale checks, area conventions |
| `src/app.js` | Interactive editor and local file workflow |
| `src/ui.html` | UI template |
| `examples/e138/` | Source drawing crop, reviewed geometry, CAD and area data |
| `tests/` | Reproducible synthetic and mock-UI tests |
| `scripts/` | Demo builder and CAD/CSV regeneration |
| `docs/` | Static English project presentation and runnable browser demo |

## Research roadmap

- V0.4: OCR of numeric dimensions, geometric association with dimension lines, multiple-reference scale estimation.
- V0.5: learned wall/opening segmentation, semantic room recognition, stronger graph-based spatial reconstruction.
- V0.6: multi-plan benchmark with manually annotated CAD ground truth; evaluate wall precision/recall, room polygon IoU, area error, scale error and topology completeness.
- Future: an agent that orchestrates perception, geometry generation, verification and export, with uncertainty and human corrections recorded.

## Provenance and limitations

The project originates from architectural design practice. The code and prototype were developed with AI-assisted coding; architectural requirements and the case-study conventions were supplied by the project owner. The supplied marketing plan is used as an illustrative case and is not claimed as original artwork. No blanket licence for the supplied drawing is granted by this repository. The tool is educational/research-oriented and not intended for construction, structural assessment or legal property measurement.
