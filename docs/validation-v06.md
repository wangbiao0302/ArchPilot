# V0.6 alpha — development validation

**Research aim:** reconstruct geometry before semantics, with no dependence on textual room names, furniture, API access or known dimensions.

## Reproduce

`node tests/geometry_benchmark.js`

The original synthetic generator draws orthogonal floorplans with controlled wall thickness, contrast, gaps, paired-line walls, interior furniture clutter, symbol-like text strokes, noise and decorative margins. These are development fixtures, not independently sampled real drawings. A blank control must yield zero rooms. One-to-one match uses sampled polygon IoU ≥ 0.70, with greedy match by descending IoU. Exact segmentation accuracy is not implied.

| Input | Reference regions | Candidate regions | Matched |
|---|---:|---:|---:|
| 26 synthetic fixtures (25 plans + 1 blank) | 64 | 64 | 64 |
| E138 reviewed sample, calibrated | 16 | 11 | 6 |
| E138 reviewed sample, uncalibrated | 16 | 13 | 6 |
| Private D125 diagnostic, calibrated | not independently annotated | 14 | not measured |
| Private D125 diagnostic, uncalibrated | not independently annotated | 12 | not measured |

E138 reference includes open-plan semantic subzones, so matches mix spatial/semantic distinctions with geometric error; the counts do not establish true real-world precision/recall. D125 candidates are visibly incomplete: some interior regions do not close correctly, and small false/split regions may occur. Its raw source is not published. No API requests were made. A candidate is not a verified room.

## Open issues

- Furniture touching structural walls, incomplete/dashed walls, windows, large open-plan boundaries, non-orthogonal/curved drawings, perspective and severe noise may defeat current rules. Only orthogonal hypotheses are currently supported.
- The pipeline has no trained segmentation network. It can recover geometry without names but cannot reliably identify unlabeled kitchen, bedroom or other uses from geometry alone.
- It does not automatically certify the outside envelope or identify/exclude all shafts or balconies. Candidate geometry requires review; suite/yield require separate validated contours and the area's published denominator.
- Real independent benchmark: collect diverse plans (including real empty and unlabeled cases), annotate wall/door/window masks and room polygons, split development/holdout, measure precision/recall/IoU, topology closure rate, area error and latency. Compare classical CV, a trained segmentation baseline and optional vision-language semantic matching.
