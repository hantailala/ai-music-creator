# 🎵 AI Music Creator

全栈 AI 音乐创作工具 — 基于 MiniMax API 一键生成音乐，通过 LLM 智能辅助 Prompt，自动升频至平台发行标准。

## 核心功能

- **AI 音乐生成** — 接入 MiniMax API（mmx-cli），支持带歌词演唱版和纯音乐两种模式
- **智能 Prompt 辅助** — 输入情绪/风格关键词，LLM 自动生成高质量英文音乐 Prompt
- **AI 歌词生成** — 支持 8 个 LLM 提供商自动生成歌词，也可直接调用 MiniMax Lyrics API
- **自动音质升级** — ffmpeg 自动升频至 320kbps CBR + 48kHz，满足网易云音乐上传标准
- **作品库管理** — 文件列表展示，ffprobe 音质探测，支持下载/删除
- **多 LLM 提供商** — 支持 OpenAI、Anthropic、Gemini、DeepSeek、通义千问、文心一言、Moonshot、MiniMax
- **中英互译** — Prompt 和歌词支持一键中英互译

## 技术栈

| 层级 | 技术 |
|------|------|
| 前端 | React 18, react-scripts (Create React App) |
| 后端 | Express (Node.js), nodemon |
| 音乐生成 | MiniMax API via mmx-cli |
| 音频处理 | ffmpeg / ffprobe (Windows 自带) |
| LLM 集成 | OpenAI-format & Anthropic-format API 适配 |

## 快速开始

### 环境要求

- Node.js ≥ 16
- MiniMax API Key（注册获取：[MiniMax](https://minimax.io)）

### 安装

```bash
# 克隆仓库
git clone https://github.com/hantailala/ai-music-creator.git
cd ai-music-creator

# 一键安装所有依赖
npm run install:all
```

### 配置

在 `server/` 目录下创建 `.env` 文件：

```env
MINIMAX_API_KEY=your_minimax_api_key_here
MINIMAX_REGION=cn
PORT=3001
OUTPUT_DIR=./output
```

### 启动

```bash
# 同时启动前端 (:3000) 和后端 (:3001)
npm run dev
```

打开 http://localhost:3000 即可使用。

## 项目结构

```
ai-music/
├── frontend/src/           # React 前端
│   ├── App.js              # 三 Tab 路由：创作 / 作品库 / 设置
│   └── components/
│       ├── MusicGenerator.js   # 音乐创作主界面 + 智能 Prompt
│       ├── MusicList.js        # 作品库（音质标签）
│       ├── LLMConfig.js        # LLM 提供商配置
│       └── Header.js
├── server/
│   ├── index.js            # Express 入口 (:3001)
│   ├── routes/
│   │   ├── music.js        # /api/music/* — 生成、升频、列表、删除
│   │   └── llm.js          # /api/llm/* — 配置、Prompt生成、连接测试
│   └── utils/mmx.js        # mmx-cli / ffmpeg / ffprobe Shell 封装
├── ffmpeg/bin/             # Windows 自带 ffmpeg/ffprobe
└── package.json            # 根目录编排 (concurrently)
```

## API 概览

| 端点 | 方法 | 说明 |
|------|------|------|
| `/api/music/generate` | POST | 生成音乐 → 升频 → 验证 |
| `/api/music/upscale` | POST | 对已有文件重新升频 |
| `/api/music/list` | GET | 作品列表（含音质信息） |
| `/api/music/verify/:fileName` | GET | 探测单文件音质 |
| `/api/music/:fileName` | DELETE | 删除文件 |
| `/api/music/generate-lyrics` | POST | MiniMax API 生成歌词 |
| `/api/llm/config` | GET/POST | LLM 提供商配置 |
| `/api/llm/providers` | GET | 列出可用 LLM 提供商 |
| `/api/llm/generate-prompt` | POST | 根据情绪/风格生成音乐 Prompt |
| `/api/llm/generate-lyrics` | POST | LLM 生成歌词 |
| `/api/llm/translate` | POST | 中英互译 |
| `/api/llm/test` | POST | 测试 LLM 连接 |

## 音频处理流水线

每首音乐生成后自动执行：

1. **生成** — `mmx music generate` 调用 MiniMax API，支持歌词/纯音乐模式
2. **升频** — `ffmpeg -b:a 320k -ar 48000 -reservoir 1` 转 CBR MP3
3. **验证** — `ffprobe` JSON 解析，获取比特率/采样率/时长

导出规格：MP3 ≥320kbps CBR / 48kHz，满足网易云音乐上传要求。

## 界面预览

三 Tab 布局，绿色主题，响应式设计：

- **创作音乐** — 风格模板选择、手动/智能 Prompt、歌词生成、中英互译、纯音乐开关
- **作品库** — 音频文件网格展示，音质达标显示绿色 ✓ 标签
- **LLM 设置** — 提供商切换、API Key/模型/Temperature 配置、连接测试

## License

MIT
