# CLAUDE.md

本文件为 Claude Code (claude.ai/code) 在此仓库中工作时提供指导。

## 项目概述

AI 音乐创作工具 — 全栈 Web 应用，通过 MiniMax API（`mmx-cli`）生成音乐，使用 ffmpeg 进行音频处理（升频至 320kbps/48kHz 以满足平台要求），并提供支持多提供商的 LLM 辅助提示词生成器。

## 常用命令

```bash
# 安装所有依赖（根目录 + server + frontend）
npm run install:all

# 同时启动后端 (:3001) 和前端 (:3000)
npm run dev

# 仅启动后端（开发模式，nodemon 自动监听文件变更重启）
cd server && npm run dev

# 仅启动后端（生产模式，不自动重启）
npm start          # 或：cd server && npm start

# 重启后端（手动）
cd server && npm run restart

# 前端开发服务器（react-scripts，自带热更新）
cd frontend && npm start

# 构建前端生产版本
npm run build       # 或：cd frontend && npm run build
```

杀死进程：
netstat -ano | findstr :3001
taskkill /PID 10256 /F

## 架构

```
ai-music/
├── frontend/src/          # React 单页应用 (create-react-app)
│   ├── App.js             # Tab 路由：创作 / 作品库 / 设置
│   └── components/
│       ├── MusicGenerator.js  # 主创作界面 + 智能提示词
│       ├── MusicList.js       # 作品库（带音质标签）
│       ├── LLMConfig.js       # LLM 提供商配置界面
│       └── Header.js
├── server/
│   ├── index.js           # Express 入口（端口 3001，CORS，5 分钟超时）
│   ├── routes/music.js    # /api/music/* — 生成、升频、列表、验证、删除
│   ├── routes/llm.js      # /api/llm/* — 配置增删改查、提示词生成、连接测试
│   └── utils/mmx.js       # mmx-cli、ffmpeg、ffprobe 的 Shell 封装
├── ffmpeg/bin/            # 自带的 ffmpeg/ffprobe 二进制文件 (Windows)
├── 需求.md                # 需求文档
└── package.json           # 根目录编排脚本 (concurrently)
```

### 后端（Express，端口 3001）

**API 路由：**

| 端点 | 方法 | 说明 |
|---|---|---|
| `/api/music/generate` | POST | 生成音乐 → 升频 → 验证 |
| `/api/music/upscale` | POST | 对已有文件重新升频 |
| `/api/music/list` | GET | 列出作品文件（含 ffprobe 音质信息） |
| `/api/music/verify/:fileName` | GET | 探测单个文件的音质 |
| `/api/music/:fileName` | DELETE | 删除文件 |
| `/api/llm/config` | GET/POST | 读取/更新 LLM 提供商配置 |
| `/api/llm/providers` | GET | 列出支持的 LLM 提供商 |
| `/api/llm/generate-prompt` | POST | 根据情绪/风格输入生成音乐提示词 |
| `/api/llm/test` | POST | 使用当前配置测试 LLM 连接 |
| `/api/health` | GET | 健康检查 |
| `/output/*` | Static | 提供生成的音频文件下载 |

**音频处理流水线**（`server/utils/mmx.js`）：
1. `generateMusic()` — 调用 `mmx music generate`，处理 mmx 可能忽略 `--out` 参数而自动命名的问题，将无扩展名的输出重命名为 `.mp3`
2. `upscaleAudio()` — `ffmpeg -b:a 320k -ar 48000 -reservoir 1` 转为 CBR MP3
3. `verifyAudio()` — `ffprobe` JSON 解析，获取比特率/采样率/时长

**二进制文件查找逻辑**（`server/utils/mmx.js`）：ffmpeg/ffprobe 优先从 `ffmpeg/bin/` 查找（自带），其次从 PATH 查找。mmx-cli 优先从 `server/node_modules/.bin/mmx.cmd` 查找，其次从 PATH 查找。

**LLM 集成**（`server/routes/llm.js`）：支持 8 个提供商 — OpenAI、Anthropic、Gemini、DeepSeek、通义千问、文心一言、Moonshot、MiniMax。每个提供商有各自的 `mapRequest`/`mapResponse` 适配器以适配不同的 API 格式。配置持久化到 `server/llm-config.json`（已 gitignore）。LLM 仅用于提示词生成，不参与音乐生成本身。

### 前端（React，端口 3000）

三 Tab 单页应用，绿色主题：
- **创作音乐** — 风格预设、手动输入提示词、智能提示词生成（调用 `/api/llm/generate-prompt`）、歌词输入、纯音乐开关、带进度的生成
- **作品库** — 文件网格展示，带 ffprobe 音质标签（≥320kbps/48kHz 显示绿色 ✓），支持下载/删除
- **LLM 设置** — 提供商选择器、API Key/模型/地址/温度/最大 Token 配置，保存 + 测试连接

API 基础地址通过 `REACT_APP_API_URL` 环境变量设置（默认 `http://localhost:3001`）。

### 音乐生成配置

- MiniMax API Key 和区域在 `server/.env` 中配置（`MINIMAX_API_KEY`、`MINIMAX_REGION`）
- LLM 提供商配置持久化到 `server/llm-config.json`（已 gitignore），可通过 UI 或 `/api/llm/config` 端点修改

### 平台合规目标

输出目标为网易云音乐上传要求：MP3 ≥320kbps CBR，采样率 ≥48kHz。`autoUpscale` 选项（默认开启）在每次生成后自动运行 ffmpeg 升频。
