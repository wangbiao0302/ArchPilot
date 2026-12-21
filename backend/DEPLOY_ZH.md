# ArchPilot V0.4 安全接入（Cloudflare Worker + D1）
目前是可部署的开发版本，尚未在真实阿里云账户调用。GitHub Pages 只能提供静态网页，不能保管 API Key；不要在网页、GitHub、聊天或邀请码里输入 API Key。

## 第一步：百炼
在华北2（北京）确认 qwen3-vl-plus 免费额度，并在支持时开启“免费额度用完即停”。在百炼 API Key 页面创建专用密钥，记录平台给出的北京 OpenAI 兼容 Base URL。如果控制台提供带 WorkspaceId 的新 URL，使用该 URL 而非旧域名。默认兼容 URL 是 https://dashscope.aliyuncs.com/compatible-mode/v1 。不填写第三方 URL。不使用阿里云主账户 AccessKey。

## 第二步：Cloudflare（无需命令行）
1. 登录 https://dash.cloudflare.com/ 。在 Workers & Pages 创建 Hello World Worker，命名为 archpilot-ai。选择免费可用的计划，不用先购买付费套餐。
2. 创建 D1 数据库 archpilot-ai；在该库 Console 执行 schema.sql 中全部 CREATE TABLE / CREATE INDEX 语句（可以逐条执行）。
3. 回到 Worker > Bindings > Add binding > D1 database，变量名必须是 DB，选择刚创建的数据库。
4. Worker > Edit code，将默认 worker.js 全部替换为 backend/worker-dashboard.mjs 的完整内容（这是已合并的单文件，无需另外添加模块），保存并 Deploy。
5. Worker > Settings > Variables and Secrets 添加变量（下表）并部署。先保持 AI_ENABLED=false。

| 名称 | 类型 | 值 |
|---|---|---|
| DASHSCOPE_API_KEY | **Secret** | 你在百炼复制的 API Key |
| ADMIN_TOKEN | **Secret** | 自己生成的至少 24 字符随机密码，仅字母、数字、下划线、短横线；建议 64 位随机十六进制 |
| QWEN_BASE_URL | Text | 百炼北京控制台的 OpenAI 兼容 Base URL |
| ALLOWED_ORIGIN | Text | https://wangbiao0302.github.io |
| DAILY_CAP | Text | 30 |
| TOTAL_CAP | Text | 50（数据库累计预扣请求限制，调小可进一步保护额度） |
| AI_ENABLED | Text | false（确认配置后手动切为 true） |

管理员随机 Token 可用 Mac 终端命令 openssl rand -hex 32 生成；不要发到聊天或公开仓库。Worker 网址通常为 https://archpilot-ai.你的子域.workers.dev 。只有这个不含密钥的网址可以公开。

## 第三步：邀请码与测试
- 打开 Worker 的 /admin 路径，在密码栏输入 ADMIN_TOKEN，查看状态，创建一个仅允许 1-2 次的测试邀请码。邀请码仅显示一次，复制私存；数据库仅储存 SHA-256 哈希，不储存明文。
- 开启 AI_ENABLED=true。打开 ArchPilot V0.4（GitHub Pages 上线后），输入 Worker 根地址和邀请码，点击验证。验证不调用模型。导入一张你允许发送的图纸，点 AI 识别；查看候选数量和备注，确认后才替换当前几何。若模型失败，不会自动重试，预扣次数不退。
- 第一轮核对尺寸、房间边界、家具误判、墙厚、阳台/飘窗/设备平台及 DXF。确认有效后，创建给老师的 10 次/30 天邀请码，私下发给老师；撤销入口在 /admin。不要把邀请码写入 README。
- 公开用户无邀请码也能使用预设案例和手动工具。后续可将 Worker 根地址写进公开前端的 window.ARCHPILOT_AI_ENDPOINT，老师只需要输入邀请码。

## 限额与限制
后端每次请求原子预留名额，默认每码 10 次、每天 UTC 30 次、累计 50 次；同一码 10 秒间隔、同图 60 秒内拒绝重复；最多 2 MB JPEG 且最长边 2000px，客户端缩放至 1800px；输出最多 8192 Token。限制是防滥用的请求上限，不是精确费用上限。百炼免费用完即停、账户余额及实际模型 Token 计费仍需在百炼核实。可随时设置 AI_ENABLED=false 停止新请求；已经在途的模型请求可能消耗额度。D1 存储调用记录及请求哈希、不存原图。请求会发送图纸到 Cloudflare 和阿里云百炼；请仅上传有权处理的图纸。管理员密码/邀请码均不得公开。邀请码管理页面目前不是完整账号系统，不能阻止受邀者转发邀请码，但名额共享且可撤销。公开网站不是生产级安全服务，尚需真实 Cloudflare 部署和 API 验证。

官方文档：
- https://help.aliyun.com/zh/model-studio/qwen-api-via-openai-chat-completions/
- https://developers.cloudflare.com/d1/get-started/

## V0.4.1 诊断修订
数据库预扣与确认改用 D1 batch 同一事务核对唯一请求 ID，保留全部限额。后台显示成功、失败和未确认数量；健康接口 revision 为 0.4.1。升级只需替换 Worker 代码并重新部署，不需要重建数据库或修改密钥。旧的未确认请求保守计入额度。

## V0.4.2 诊断更新
原子条件 INSERT 保留所有限额，随后使用 D1 first-primary session（可用时）读取唯一请求 ID 证明写入成功；不依赖批处理元数据。管理后台增加不消耗模型额度的只读诊断，可检查配置和近期请求状态。前端报错区分 D1_PRECHECK、D1_RESERVE、MODEL_CONNECT、MODEL_HTTP、MODEL_PARSE、MODEL_TIMEOUT。仅公开安全的故障类别，不回传密钥或原始异常。升级只需重新粘贴并部署 worker-dashboard.mjs。

## V0.4.3 长请求支持
百炼采用 OpenAI 兼容 SSE 流式输出，后端总超时从90秒调整为300秒，浏览器超时330秒。新页面通过 NDJSON 接收进度事件（每10秒一次），只接收完整、通过结构检查的最终结果；不自动重试、不改变邀请码/D1限额和8192 Token输出上限。默认填入公开 Worker 根地址（无密钥）。旧前端仍可接收 JSON，但其旧超时时间仍为115秒，升级后务必刷新页面。超时或断开不表示未计费；请核对百炼用量。若阶段为 MODEL_CONNECT 持续超时，优先核对百炼控制台北京业务空间专属 Base URL，不能保证调整等待时间即可解决连通性。

## V0.5 alpha
前端新 profile=hybrid-v1 使用精简固定提示词，输出上限4096 Token；旧客户端仍使用原始8192 Token配置。前端本地提取像素墙带，通过裁剪坐标反变换定位语义线索；结果可能不完整，需核对后采纳。原有密钥、D1绑定、邀请码、全站限额均不变。更新后健康接口 revision 为 0.5.0-alpha。没有实测证据时不保证精确识别或提速。
