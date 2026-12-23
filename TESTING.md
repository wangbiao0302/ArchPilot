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
node tests/test_color_recovery.js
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
### 彩色弱边界回归

`test_color_recovery.js` 使用无外部依赖的合成图检查：同色填充的客厅可沿彩色虚线分出飘窗；连续色块和近连续的文字底色条纹不会被当成虚线；连续深色墙线可补回栅格化漏掉的墙带，空白缺口不得补墙；设备平台必须具有三边结构支撑和第四条连续线才生成待复核候选；证据不足时不得猜造房间。完整 `recoverWord` 路径也覆盖弱线候选支撑判断。用途建议不会升级几何证据。

`tests/browser_color_recovery.html` 是独立的本机像素诊断页。通过本地 HTTP 服务打开后选择图片，可对比全局 OCR、厨房墙段/闭合线、设备平台恢复证据和恢复前后的房间列表；不发起 AI 或网络识别请求。

### 2026-12-22 彩色原图实测

- 用户提供的 E 户型彩色原图在真实浏览器编辑器中执行“一键识别”：13 区，状态为 9/13 区已选；客厅与飘窗已分开，两处飘窗均标“待复核”，主卧/衣帽间和设备平台均进入列表。设备平台为房名与周边墙线恢复候选，净面积显示“—”，没有伪造净面积。
- 同一原图的独立浏览器诊断确认：浅色文字通道读到“设备平台”，候选具有三边结构支撑和第四条连续线，且不与已有房间重叠。
- 用户提供的 B 户型彩色原图在真实浏览器编辑器中执行“一键识别”：13 区，厨房为第 06 区、`closed` 闭合候选，墙内净面积估算 6.88㎡，不再退化为蓝色房名底框的无面积提示。诊断确认补回的是厨房左墙的连续深色线证据；近连续的蓝色文字条纹不再生成内部孤立虚线。
- 灰度 E138 参考回归保持 41 bands、12 regions、10/16 参考匹配；合成几何基准保持 64/64 区匹配。
- `TESTING.md` 运行方法中的 Node 测试、栅格 UI mock、Worker 测试、示例导出和 `git diff --check` 均实际运行并通过。此结果只证明所列样例与合成回归，不代表所有彩色户型均已验收。


### 2026-12-23 CAD 与面积规则回归

- `4.png` Node 识别：12 区，含餐客厅 31.29㎡；外部尺寸线假飘窗已删除，左侧飘窗不勾选，封闭阳台按净面积勾选、套内半计。
- 全部 Node 测试（workflow、dimensions、hybrid、revision、reference、color_recovery、architecture、UI mock、AI、Worker）与 `geometry_benchmark.js`（64/64）实际运行通过；E138 UI mock 净面积更新为 97.73㎡（阳台默认全额勾选），套内 107.59㎡ 与得房率 78.0% 不变。页面已由 `scripts/build_demo.py` 重建。
- 尚未验收：图 1 灰色双虚线庭院自动成区、功能区内部双虚线过滤、真实浏览器最终截图验收。

## 评价方法
参照 docs/validation-v07.md 与 validation-v08.md。IoU 使用原图坐标3像素采样网格，按分数降序唯一配对，阈值0.70。报告匹配数、漏检/误检、墙体 precision/recall、比例误差、房间与套内面积误差、拓扑完整性；标签和门窗准确性单独评估。独立测试集不得参与调参；不以单图总面积误差宣称泛化准确率。
