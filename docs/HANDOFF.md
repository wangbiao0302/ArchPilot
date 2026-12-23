# ArchPilot 跨 AI 开发交接手册

最后更新：2026-12-23。适用对象：没有历史聊天记录的新 AI 编程工具或新开发者。先读本文件，再读 `AGENTS.md`、`README.md`、`TESTING.md`、`PROGRESS.md`、`CHANGELOG.md`，最后检查源码与 `git status`。

## 1. 项目定位与边界

ArchPilot 是建筑 AI 科研助理作品集与可实际试用的建筑辅助工具，不是纯演示页面。

主流程：导入户型图 → 一键识别 → 核对 X/Y 尺寸 → 核对房间名称、类别与边界 → 净面积勾选 → 查看套内估算与得房率 → 导出 DXF/CSV 或保存项目。

硬约束：

- 本地能力优先、免费、无需账户或邀请码；云模型只是可选辅助，不能成为本地功能依赖。
- 通用识别，不针对某张示例图硬编码。
- 家具、文字、尺寸线不能直接当墙；虚拟闭合不能冒充实体墙或确认门窗。
- 无可靠比例不输出确定的平方米；失败不能覆盖当前有效模型。
- 不提交 API Key、ADMIN_TOKEN、邀请码、私密图纸、数据库凭据。
- 不把已知开发样例或合成测试结果宣称为泛化准确率。

## 2. 仓库、分支与运行

- 仓库：`https://github.com/wangbiao0302/ArchPilot.git`
- 开发分支：`v0.4-secure-qwen`（`main` 是旧版 V0.3，不要用 `main` 继续开发）
- 本地工作目录示例：`/Users/huanchen/Desktop/面积统计应用/ArchPilot`
- 技术栈：原生 JS/HTML、Python 3 打包脚本、Node 测试、可选 Cloudflare Worker + D1 + 通义 Qwen3-VL-Plus。
- 服务：仓库根目录运行 `python3 -m http.server 8765`，打开 `http://127.0.0.1:8765/docs/demo.html`。

改源码后必须重建页面，不能只改 `docs/demo.html`：

```sh
python3 scripts/build_demo.py
```

## 3. 代码地图

| 路径 | 职责 |
|---|---|
| `src/core.js` | 多边形面积/有效性/重叠判断、房间候选、汇总、DXF/CSV、`unionPolys` |
| `src/geometry.js` | 墙线池、彩色/灰色 CAD 线稿判断、墙轴与候选墙、虚拟闭合、CAD 片段合并、入口 `run/rebuild` |
| `src/labels.js` | 本地 OCR、房名识读、`kindOf`、`recoverWord/rectangleRecovery`、`mergeCadFragments`、`mergeDiningLiving`、`suggestDashedBays` |
| `src/suite.js` | 套内轮廓推导，主体/阳台/排除轮廓及半面积规则 |
| `src/architecture.js` | 用途系数、选中规则、净面积/套内/得房率统计、尺寸一致性、自动轮廓 |
| `src/app.js` + `src/ui.html` | 浏览器编辑器、画布、交互、项目保存/载入、导出 |
| `src/dimensions.js` | 本地尺寸线与数字识别、双轴投票与比例确认 |
| `src/hybrid.js` / `src/ai.js` | 可选 AI 候选、云端适配、候选校验 |
| `backend/` | Cloudflare Worker、D1 邀请/扣费逻辑 |
| `scripts/build_demo.py` | 把源码打包进 `docs/demo.html`、`docs/review.html` |
| `tests/` | Node 回归、合成栅格基准、Worker 测试、本机诊断页 |
| `docs/validation-v07.md` / `v08.md` | 已有验证材料，不是新测试运行结果 |

## 4. 识别管线（按顺序理解）

1. `G.run/rebuild` 读取图像 → `wallPool` 提取墙带、细线、彩色线、CAD 线稿候选 → `structure` 生成墙轴与间距 → `closures` 生成拓扑闭合线。
2. `run()` 把用户开口、`bridge`、虚线候选加入 `openings`，由 `C.roomCandidates` 生成闭合区域。
3. `L.read()` 读取房名与类别：高置信词给 `labelHints/name/kind/include`，随后执行 `mergeCadFragments`、`mergeDiningLiving`、`recoverMissing`、`suggestDashedBays`。
4. 编辑器中用户可改房名/类别/边界/勾选；统计由 `A.stats()` 统一计算。

关键几何证据字段：

- `geometryEvidence: 'closed' | 'hint' | 'confirmed'`
- `wallEvidence: 'solid' | 'paired'`
- `pixelClosures` 中的虚拟线 `evidence: 'dashed' | 'line' | 'gap'`
- `geometryQuality` 记录墙段、虚拟闭合、合并次数、比例与 CAD 标志

## 5. 当前已确认的产品规则（不得擅自改）

### 比例与面积

- X/Y 分别校准，单位 mm/px；不能用户墙厚、建筑面积或图片尺寸反推比例。
- 面积 = 像素面积 × X 比例 × Y 比例 / 1e6；未锁定时不报确定平方米。
- 净面积 = 各选中区域完整几何面积之和。
- **阳台**：净面积默认勾选，按完整面积计入所选合计；套内估算、得房率按 **0.5** 系数。
- 飘窗、设备平台、庭院：默认不勾选净面积；套内不计。
- 套内轮廓独立按外围墙中线估算，不以净面积简单乘系数替代；得房率 = 套内估算 / 图示建筑面积。

### 功能分区与识别

- 开放式玄关/餐厅/客厅无法细分时，合并为一个 `餐客厅`（`mergeDiningLiving` + `unionPolys`）。
- CAD 线稿不绑定颜色：蓝色、黑色、灰色线稿都要尝试识别。
- 双虚线：外墙外有文字的大框代表庭院/灰空间功能区，计面积但默认不算室内；功能区内部双虚线应忽略。**自动提取灰色双虚线尚未可靠实现，见已知问题。**
- 同一功能区域内部的假飘窗/尺寸线框过滤：恢复“飘窗”时拒绝接近方形、过深的矩形，避免把外部尺寸线笼子当飘窗。
- 房名恢复不能把 `hint` 升级为已确认几何；无证据不猜房间。

## 6. 本轮（2026-12-23）新增与最近状态

- `cadLine` 颜色无关判定：CAD 图不再只认浅蓝线，黑灰线也进入 CAD 规则；保留彩图旧路径。
- CAD 门洞转角虚拟闭合、细线迭代、低置信 CAD 内部分隔合并。
- `mergeDiningLiving`：相邻 `玄关/餐厅/客厅` 多边形并集为 `餐客厅`。
- `unionPolys`：2px 栅格并集、3 格窄缝桥接、最大轮廓简化。
- 假飘窗修复：恢复出的阳台/飘窗/设备/庭院默认不勾选；过深/近方形“飘窗”候选丢弃。
- 阳台统计规则：`picked` 不再用 `factor===1` 卡阳台；套内与得房率仍用 0.5 系数。
- `4.png` 当前 Node 结果：**12 区**，包含 `餐客厅 31.29㎡`、左侧飘窗（不勾选）、封闭阳台（勾选但套内半计）；此前右下角尺寸线假飘窗已删除。
- 回归：全部 Node 测试与 `geometry_benchmark`（64/64）已通过；E138 UI mock 净面积 97.73㎡（阳台全额勾选），套内 107.59㎡、得房率 78.0% 不变；`docs/demo.html`、`docs/review.html` 已重建。

## 7. 测试与验收命令

先在仓库根目录：

```sh
python3 scripts/build_demo.py
node tests/test_workflow.js
node tests/test_dimensions.js
node tests/test_hybrid.js
node tests/test_revision.js
node tests/test_reference.js
node tests/test_color_recovery.js
node tests/geometry_benchmark.js
node tests/test_architecture.js
node tests/test_ui_mock.js
node tests/test_ai.js
node tests/test_worker.mjs
```

说明：`test_reference.js` 需要可用的 `convert`（ImageMagick 或本机已适配脚本）；Worker 测试需 Node 22.13+；真实 Qwen 调用需单独授权，不能默认执行。

浏览器验收重点：

1. 打开 `docs/demo.html`，恢复示例与新导入都不能互相继承比例/建筑面积。
2. 导入 `4.png`，确认 12 区、餐客厅、阳台勾选状态、无外部假飘窗。
3. 修改房名/类别，检查净面积变化；确认阳台在净面积中全额、套内/得房率半计。
4. DXF/CSV 导出与当前模型一致；刷新/保存/载入不丢数据。

## 8. 已知问题与未完成

- 图 1（`53b15d3220f980d54c66361047e84ffb.jpg`）的灰色双虚线庭院/灰空间仍未能稳定自动成区；简单放宽灰色虚线检测会从 51 区膨胀到 78 区并误吸家具/文字线，已回退。
- 功能区内部双虚线忽略规则尚未形成稳定实现；不能直接删所有内部虚线，否则会破坏同色飘窗回归。
- 灰色/黑色 CAD 转换图识别质量仍可能弱于蓝色原图；斜墙、旋转文字、低分辨率、家具密集、多户型同页仍易误判。
- `4.png` 仍有若干 `空间 N` 未恢复用途；底部真实飘窗可能因几何未闭合而未单独成区。
- E138 自动 12 区 vs 人工复核 16 区；不得用总面积接近冒充房间精度。
- PDF 输入未验收；真实线上 Qwen 状态需重新验证；跨浏览器/大图性能证据不足。

## 9. 下一步优先级

P0：建立含真实庭院/灰空间、黑灰线稿、同色飘窗的独立标注集；为灰色双虚线提取建专门回归，不用通用阈值硬扫。
P1：提升 CAD 中 `空间 N` 房名恢复与主卧/衣帽间/设备平台边界；保持证据分级。
P2：补齐 `mergeDiningLiving`、`unionPolys`、阳台统计规则的独立测试；完善浏览器验收记录。
P3：在授权范围内验证真实云模型；评估 PDF 导入与性能优化。

## 10. 给下一个 AI 的开场提示

可直接把下面内容作为新会话第一条：

> 你在 `/Users/huanchen/Desktop/面积统计应用/ArchPilot` 开发 ArchPilot，分支 `v0.4-secure-qwen`。先读 `docs/HANDOFF.md`、`AGENTS.md`、`TESTING.md`、`PROGRESS.md`，检查 `git status` 和最近提交。保持本地优先与面积口径：净面积中阳台默认勾选全额，套内/得房率阳台半计，飘窗/设备/庭院不计；CAD 线稿颜色无关；开放玄关/餐厅/客厅可合并为餐客厅。任何修改先跑相关 Node 回归，再 `python3 scripts/build_demo.py` 重建页面，不要只改 `docs/demo.html`。

## 11. 提交与回滚

- 不要在未确认时强推、合并 `main`、改生产配置或删除用户文件。
- 提交前：`git status`、`git diff --check`、重建页面、相关测试通过。
- 回滚优先用新的可审阅提交，不直接 `reset --hard` 覆盖用户工作树。
