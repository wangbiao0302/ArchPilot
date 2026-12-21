# ArchPilot

**Knowledge-constrained floor plan reconstruction and architectural spatial analysis**

ArchPilot is an independent research prototype exploring how architectural domain knowledge can help convert raster residential floor plans into editable geometry, meaningful room boundaries, and explicit area calculations. It combines computational geometry, classical computer vision, wall-axis priors, and an interactive human-in-the-loop workflow.

**Current version: V0.6 alpha — scale-independent, offline wall topology and geometry (experimental)**

> Research prototype, not a production AI model or a certified floor-area survey. The E138 example is visually assisted and reviewed; it is not the output of an end-to-end automatic recognition pipeline.

## Try it

- **Interactive browser demo:** [docs/demo.html](docs/demo.html) — download the raw HTML and open it in a modern browser. No installation, API key, server or network required for the reviewed example and manual tools. Live AI is optional and requires a deployed backend and invitation. The current interface is in Chinese; see the English quick-start below.
- **Project overview:** [docs/index.html](docs/index.html) (static page prepared for GitHub Pages).
- **Example DXF:** [examples/e138/reconstruction.dxf](examples/e138/reconstruction.dxf).
- **Area schedule:** [examples/e138/areas.csv](examples/e138/areas.csv).

![E138 reviewed reconstruction with suite boundaries](docs/e138-preview.jpg)

## V0.6 alpha — general geometry without labels or a model

- Start with **离线几何复原（免费）** on an imported raster; no invite, OCR, furniture symbols or physical scale required. It proposes multilevel filled/parallel-line wall bands, structural junctions and virtual closures, then extracts closed interior regions. Open spaces need not be artificially divided into named rooms.
- Room use is unknown unless reviewed; optional Qwen semantic labels are matched to unique local closed polygons by a sampled IoU threshold of 0.55. They do not replace local boundaries. If no local regions close, the older AI path can show non-measured semantic hints.
- Unknown scale: keep geometry in pixels, no square metres; explicitly export a **unitless DXF** (`$INSUNITS=0`). Calibrate a known reference to export in millimetres. Candidate closed areas are separate from confirmed/classified usable area. No automatic suite area or yield is invented when enclosure/semantics are missing.
- [Validation and limitations](docs/validation-v06.md): 26 generated synthetic cases plus two real-plan diagnostic runs. Real marketing plans remain difficult. The synthetic fixtures are not an independent or representative benchmark.
- Backend, D1 invitation mechanism, quota controls and provider secrets are unchanged; offline processing does not call the model.

## V0.4: Optional live AI
- Public demo: free reviewed sample, manual editing, rule-based reconstruction, areas and DXF.
- Authorized AI: Qwen3-VL-Plus reads the current image, extracts dimension references, wall rectangles, openings, semantic room polygons and suite-axis hypotheses. The geometry engine rejects malformed and overlapping room candidates and checks dimensional consistency. Users explicitly review and accept a candidate; uncertain scale remains uncalibrated.
- No API key in the webpage, repository, or invitation. Worker reserves one attempt atomically in D1 before requesting Qwen. Default per-invite 10 calls / 30 days, daily 30, lifetime 50. Revocation, short cooldown, duplicate image cooldown and bounded JPEG size/output tokens. These are **request caps, not a guaranteed monetary or provider-token cap**. Enable provider-side free-quota-only stopping where supported.
- Only the deployed backend URL goes in the webpage. Administrator creates invitations privately via the Worker /admin page. See [deployment instructions](backend/DEPLOY_ZH.md).
- All live accuracy claims are pending real-provider and multi-floorplan tests. The E138 sample is still a reviewed visual reconstruction.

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

The V0.3 baseline uses deterministic heuristics. V0.4 adds an optional Qwen3-VL-Plus structured candidate extraction pipeline, server-side invitation authorization, and architectural geometry validation. It is not a trained segmentation model or an independently validated autonomous agent. The live provider path has not yet been tested using a real key.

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
node tests/test_ai.js
node tests/test_worker.mjs # Node 22.13+ with node:sqlite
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

### V0.5 alpha — image evidence and semantic hints

The live workflow now suggests an editable image ROI, sends a cropped drawing for compact Qwen semantic hints (dimensions, room boxes/polygons, openings and independent outline hypotheses), and derives straight wall-band candidates in the browser. It maps crop-normalized coordinates back to the full-resolution image, matches semantic regions to local closed components when their extents agree, and otherwise cautiously snaps orthogonal room edges to nearby pixel-derived wall faces. It rejects overlaps, preserves the original drawing, and offers a non-destructive preview. Missing calibrated areas are blank, not zero. A confirmed single-direction isotropic scale is explicitly marked as an assumption. A partial DXF requires user confirmation.

Run `node tests/test_hybrid.js` for a two-room synthetic fixture; run `python scripts/benchmark_hybrid.py` (Pillow + Node) for an E138 pixel-band benchmark. With previously reviewed scale and ROI, the pixel method detects 42 wall-band candidates, 34 of which match a reviewed band within 7 px axis distance and at least 50% overlap of the shorter segment (not a one-to-one accuracy metric); it alone closes only one region. Providing reviewed semantics as **oracle inputs**, not model outputs, tests the correction pipeline and yields 16 candidate rooms, 9 with wall/closure evidence. This does not validate automatic segmentation or Qwen accuracy. The new D125 drawing has not yet been tested on its full-resolution source. The previous reviewed E138 example is unchanged.

The new request profile caps output at 4096 tokens, uses the existing invitation controls, one reserved call, streaming and no automatic retries. Deploy the updated single-file Worker and refresh GitHub Pages. Older clients continue using the original profile. No keys or codes in the public site.

### V0.5.1 — local dimension recognition and safe partial reconstruction

- Local axis-aligned dimension lines: detect exterior straight strokes, perpendicular extension-line ticks, reject internal chain ticks, read printed digits with a small bitmap-template matcher, cross-check at least three references across both axes. Numeric proposals remain editable and must be confirmed against the original numeral strip. No API or quota required. Accurate OCR is not guaranteed; missing/ambiguous data are left blank.
- Expanded vertical focus margin retains lower dimension chains. Upload preserves source resolution up to 2400 pixels.
- Pixel-supported collinear gap closures are virtual topology, not walls or classified door/windows. Semantic boxes lacking actual closed geometry are only hints; their areas are excluded and DXF exports them on VIRTUAL_ROOM without area labels. Unclassified local areas are also excluded until classified. Human-confirmed room boundaries can be counted.
- Local re-evaluation of an adopted hybrid project with confirmed dimensions requires no second AI request. It remains experimental.
- One private D125 marketing plan (1392 × 2048 pixels, not included in the public repository): local method detected 4 total dimension references (7500, 9000, 13500, 14400 mm), all correct against visual inspection; 15.74255 and 15.73599 mm/px, maximum reference residual 0.123%, X/Y difference 0.042%. Local extraction produced 40 wall hypotheses and 10 virtual gap continuations; **only one closed unclassified component (bay window), not a complete reconstruction**. No room or suite total is reported from this run. This is a single-image feasibility test, not a measured general accuracy rate.
- Existing V0.5 Cloudflare backend remains compatible; no Worker or secret changes needed.

Run `node tests/test_dimensions.js` for synthetic invariants, or `python scripts/benchmark_dimensions.py /path/to/your-image.webp` locally for a new plan. The benchmark does not upload the image.
