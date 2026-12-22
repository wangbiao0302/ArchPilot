# ArchPilot 0.8 · reviewing a new drawing

[Open the editor](https://wangbiao0302.github.io/ArchPilot/demo.html?v=08a) · [Compare the reference](https://wangbiao0302.github.io/ArchPilot/review.html?v=08)

## Three steps

1. Choose **导入户型图**, then **一键识别**. The browser looks for straight walls, openings that can be bridged, dimension strings and a small vocabulary of Chinese room names. The default workflow runs locally.
2. Verify one blue horizontal span and one orange vertical span against the original drawing. **选墙** matches a nearby segment. **两点** lets you pick the actual extension points if the wall is interrupted. Enter real lengths in millimetres. **确认两段并锁定比例** saves the checked scale.
3. Edit names and categories in **房间明细**. Checkboxes count each selected net polygon in full. The suite estimate uses category and wall-axis geometry independently. Check the original and correct the gross area if necessary. For an unlabeled drawing leave it blank.

## Measurement rules

Each distinct projected dimension span gets one vote. A majority has to fit within 2% of the median millimetres per pixel in its own direction. The editor shows rejected readings. When there is no majority on an axis, the user can supply a measured reference. A strong disagreement requires explicit confirmation before a manual value replaces that direction's consensus. Identical spans printed twice do not get two votes. A large X/Y mismatch requires manual confirmation before reporting physical areas.

The estimated area of an orthogonal region equals its pixel area multiplied by both directional scales and divided by 1,000,000. The coloured line is a projection of a dimension between its extension points. A solid wall fragment can be shorter than the measured span. Match the endpoints before confirming.

The provisional suite is a union of room regions extended to neighbouring wall axes. The main outline counts in full. Balconies count at 50%. Bay windows and equipment spaces are excluded. Interior shafts identified as equipment are deducted. An unknown room category needs explicit review before calculating the suite. A partial, disconnected or overlapping result can block the suite estimate.

Efficiency equals the estimated suite divided by the positive gross area shown on the plan. The editor can suggest a single value with a legible m² suffix above or below the plan. Verify that this is the building area. It is never used to choose the scale. A missing value leaves the ratio empty.

## Reproducible public example

The English study isolates geometric extraction. The Chinese editor adds local reading and outline estimation. The reviewed sample opens with stored reference geometry. To repeat a fresh import use the [original image](../examples/e138/reference.webp). The cropped image does not show a gross-area label. Running extraction on the open project retains its existing scale and gross area until the user confirms new readings. A fresh image import starts without those stored references.

| E138 development case | Reviewed project | Fresh import |
| --- | ---: | ---: |
| Zones | 16 | 12 |
| Dimension spans contributing to the scale | 4 | 13 |
| Suite-axis area | 107.59 m² | 108.10 m² provisional |
| Gross area | 138 m² provided separately | Empty |
| Efficiency | 78.0% | Empty |

Ten reviewed zones match extracted geometry at a sampled intersection over union of at least 0.70. A close overall area can coexist with missed or merged rooms. This single drawing was used in development. It cannot establish accuracy on unseen plans. See [the geometry evaluation method](validation-v07.md).

Run `node tests/test_reference.js` with ImageMagick and WebP support. The workflow tests cover anisotropic reference lengths, incorrect and repeated dimensions, voting ties, manual correction, optional gross area, independent selection, and DXF coordinates. Run `node tests/test_workflow.js` and `ARCHPILOT_RASTER=1 node tests/test_ui_mock.js` with ImageMagick to include the reviewed sample rerun. The synthetic geometry fixtures in `node tests/geometry_benchmark.js` check development scenarios separately.

Scans, rotated labels, missing text, clipped plans, mixed uses, symbols, skew, unusual fonts and changes in image resolution can all produce missing or incorrect results. The two measurements correct global X/Y scaling only. Perspective requires a rectified image. Inspect the drawing before using the estimate. This prototype is intended for design studies.
