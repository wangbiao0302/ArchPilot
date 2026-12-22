# ArchPilot 0.7 · Extraction and review

[Run the E138 study](https://wangbiao0302.github.io/ArchPilot/review.html?v=07) · [Open the Chinese editor](https://wangbiao0302.github.io/ArchPilot/demo.html?v=07)

## What is being tested?

Can an orthogonal plan be divided into closed regions using its pixels alone? Can several printed dimensions support a scale estimate before manual review?

The first view shows a human-reviewed drawing. Press **Run extraction** to run the browser pipeline on the source raster, with empty lists for calibration, walls, rooms, openings and outlines. The evaluation step sees the reviewed polygons only after the candidates have been generated. **Try a plan** uses the same pipeline on a local image, with no reference labels or overlap score. No part of this page calls a cloud model.

## Results on the public development case

| Input and method | Reference zones | Candidates | Matched zones |
|---|---:|---:|---:|
| E138, 0.6 with supplied scale | 16 | 11 | 6 |
| E138, 0.7 starting from pixels | 16 | 12 | 10 |
| Controlled synthetic fixtures, 0.7 | 64 | 64 | 64 |

The 0.6 row comes from the [earlier run](validation-v06.md). The two runs use different scale inputs. These are development comparisons on a known example. They cannot predict performance on an unseen drawing.

For each reference and candidate pair we sample their bounding box on a three-pixel grid in original image coordinates. The score is the number of samples inside both polygons divided by the number inside either. The algorithm sorts pairs by this intersection over union (IoU) and accepts unique pairs with IoU ≥ 0.70. The metric counts geographic overlap. It does not assess the use label, the accuracy of opening types or the legality of any area convention.

- The four outer readings are 7,800 and 9,500 mm horizontally, and 14,100 and 15,000 mm vertically. Browser image decoding and raster resampling can change the results slightly.
- The reference separates entry, dining, living and circulation by use. These form one large connected area in the automatic result. The main bedroom and wardrobe also connect. Their boundaries require review.
- Thin straight strokes can belong to furniture or glazing. The algorithm checks support at junctions. Broken spans are drawn as virtual closures on their own layer. The automatic drawing contains no confirmed door/window types.
- The reviewed 89.97 m² main net area is the sum of selected inner faces. The 107.59 m² suite estimate is a separate outline calculation, with half the balcony outline and no equipment platform or bay windows. Both values are estimates from the same marketing sheet. The 138 m² label is used only as a denominator for the reviewed ratio.

## Review and scale policy

The editor tries external dimension strings first. On drawings with dimensions beside the walls it tests printed digits near projected axis spans. The fallback needs at least two spans on each axis and three distinct printed lengths. It retains up to four long spans per axis. The measured scale is based on millimetres per pixel from the original drawing. Wall width, the file name, furniture and gross area never determine scale.

A consistent proposal unlocks approximate region areas. A reviewer can compare the enlarged digit strips, remove a doubtful value or replace the scale. Without sufficient evidence, local geometry stays in image units and a unitless DXF is available. Unclassified and unconfirmed candidates stay out of the confirmed net subtotal. Gross area, a complete suite outline, and a reliable use classification cannot be inferred from closed polygons alone.

The offline extraction is most useful for upright plans with straight wall bands. Perspective, diagonal walls, low resolution, saturated wall ink, multiple plans on one sheet, missing boundaries and conflicting dimensions can produce misses or false closures. Source overlays, editable geometry and explicit review are essential.

## Reproduce

Run from the repository root with Node.js and Python 3. The real raster test uses ImageMagick with WebP support. Set IMAGEMAGICK=magick for ImageMagick 7 if needed.

```sh
python3 scripts/build_demo.py
node tests/test_reference.js
node tests/test_revision.js
node tests/geometry_benchmark.js
node tests/test_ui_mock.js
```

The synthetic tests contain generated, axis-aligned development drawings and a blank control. E138 is a manually interpreted marketing illustration. Neither provides independent survey or original CAD ground truth.
