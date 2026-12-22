# TESTING — 测试与验收
## 已有证据（不是本次重新运行）
| 项目 | 结果 | 来源/限制 |
|---|---|---|
| E138 人工复核 | 16 区；净89.97、套内107.59 m²；得房率77.96%（UI 78.0%） | README、validation-v08；非测绘真值 |
| E138 V0.8 线上重新提取 | 12 区；净93.01、套内108.10 m²；78.3% | 上次实际浏览器操作；保留示例建筑面积138 |
| 双轴确认 | X16.352、Y16.349 mm/px；13 段采纳、4 段排除 | 上次线上确认；横7/7、纵6/10 |
| 恢复示例 | 恢复16区、89.97/107.59/78.0% | 上次实际浏览器操作 |
| E138 新导入 | 12 区、套内108.10 m²暂估；建筑面积和得房率空 | docs/validation-v08.md |
| E138 匹配 | 10/16 人工区匹配12候选，IoU≥0.70 | 已知开发图，不是独立验证 |
| V0.7 合成 | 64/64 区匹配 | docs/validation-v07.md；合成测试 |
| 示例 DXF | ezdxf 审计零错误/修复 | 现有 README 历史报告 |
| 整图 UI mock 回归 | 上次报告本地通过 | 未在本次重跑 |
真实 Qwen 调用、所有新图准确率、跨浏览器性能：未验收或证据不足。本次只整理文档，不声称新增测试通过。
## 运行方法
从仓库根目录运行；Node.js、Python3；Worker 测试需 Node 22.13+（node:sqlite），栅格测试需 ImageMagick WebP（v7 可设 IMAGEMAGICK=magick）。
```sh
node tests/test_workflow.js
node tests/test_dimensions.js
node tests/test_hybrid.js
node tests/test_revision.js
node tests/test_reference.js
node tests/geometry_benchmark.js
node tests/test_architecture.js
node tests/test_ui_mock.js
ARCHPILOT_RASTER=1 node tests/test_ui_mock.js
node tests/test_ai.js
node tests/test_worker.mjs
python3 scripts/build_demo.py
node scripts/export_example.js
```
执行前检查 git status；生成文件变化应核对，不无意覆盖用户修改。记录 commit、命令、环境、退出码、实际输出及未运行项。
## 功能验收（未来修改必须遵守）
- 本地离线打开示例、导入新图、识别；无邀请码也可操作。空白/失败不覆盖有效模型；新图不继承旧图尺寸或建筑面积。
- 检查墙轴、家具误判、门窗虚拟闭合；原图叠加可核对。虚拟闭合单独表示；开放空间可人工分区。
- 双轴分别校准；错误/重复尺寸不影响多数投票；冲突提示；无比例不冒报平方米，锁定后公制 DXF 正确。
- 房名类别修改、勾选、撤销、恢复示例、保存/载入；勾选仅改变净面积；套内按墙中线及半阳台/排除规则独立计算；建筑面积缺失则得房率空。
- DXF 可被 CAD/ezdxf 读取，单位和图层正确；CSV 与当前几何一致。导出不得混入隐藏参考结果。
- AI 仅预览候选，明确采纳才覆盖；失败无自动重试；邀请码限额、撤销、冷却、D1 原子预扣、错误脱敏均需回归。真实云测试单独授权。
## 评价方法
参照 docs/validation-v07.md 与 validation-v08.md。IoU 使用原图坐标3像素采样网格，按分数降序唯一配对，阈值0.70。报告匹配数、漏检/误检、墙体 precision/recall、比例误差、房间与套内面积误差、拓扑完整性；标签和门窗准确性单独评估。独立测试集不得参与调参；不以单图总面积误差宣称泛化准确率。
