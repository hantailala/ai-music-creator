import React, { useState, useEffect } from 'react';

const STYLE_OPTIONS = [
  { value: '', label: '自定义描述' },
  { value: 'upbeat pop, catchy melody, summer vibes', label: '流行/轻快', icon: '🎵' },
  { value: 'cinematic orchestral, epic, dramatic', label: '电影原声/史诗', icon: '🎬' },
  { value: 'ancient Chinese style, electronic fusion, ethereal', label: '古风电子', icon: '🏮' },
  { value: 'lo-fi hip hop, chill, relaxing, jazzy', label: 'Lofi / 放松', icon: '☕' },
  { value: 'rock, electric guitar, powerful drums', label: '摇滚', icon: '🎸' },
  { value: 'electronic dance, upbeat, energetic, club', label: '电子舞曲', icon: '💃' },
  { value: 'acoustic guitar, gentle, warm, folk', label: '民谣/原声', icon: '🎶' },
  { value: 'jazz, smooth, saxophone, piano trio', label: '爵士', icon: '🎷' },
];

function MusicGenerator({ apiBase, onMusicCreated }) {
  const [prompt, setPrompt] = useState('');
  const [lyrics, setLyrics] = useState('');
  const [songName, setSongName] = useState('');
  const [instrumental, setInstrumental] = useState(false);
  const [duration, setDuration] = useState('');
  const [autoUpscale, setAutoUpscale] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [useSmartPrompt, setUseSmartPrompt] = useState(false);
  const [generatingPrompt, setGeneratingPrompt] = useState(false);
  const [generatingLyrics, setGeneratingLyrics] = useState(false);
  const [lyricsSource, setLyricsSource] = useState('');
  const [llmProviders, setLlmProviders] = useState([]);
  const [mood, setMood] = useState('');
  const [styleDesc, setStyleDesc] = useState('');
  const [translatingPrompt, setTranslatingPrompt] = useState(false);
  const [translatingLyrics, setTranslatingLyrics] = useState(false);

  useEffect(() => {
    fetch(`${apiBase}/api/llm/providers`)
      .then(r => r.json())
      .then(list => {
        setLlmProviders(list);
      })
      .catch(() => {});
  }, [apiBase]);

  const handleStyleSelect = (style) => {
    setPrompt(style);
  };

  const generateSmartPrompt = async () => {
    if (!mood && !styleDesc) {
      setError('请输入情绪或风格描述');
      return;
    }
    setError('');
    setGeneratingPrompt(true);

    try {
      const res = await fetch(`${apiBase}/api/llm/generate-prompt`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mood,
          style: styleDesc,
          lyrics: lyrics || undefined
        })
      });
      const data = await res.json();
      if (data.success) {
        // Clean the prompt: strip any remaining think tags or markdown
        let cleanPrompt = data.prompt || '';
        cleanPrompt = cleanPrompt.replace(/<think>[\s\S]*?<\/think>/g, '');
        cleanPrompt = cleanPrompt.replace(/```[\s\S]*?```/g, '');
        cleanPrompt = cleanPrompt.replace(/^["'\s]+|["'\s]+$/g, '').trim();
        setPrompt(cleanPrompt);
        if (data.lyrics) setLyrics(data.lyrics);
      } else {
        throw new Error(data.error || '生成失败');
      }
    } catch (err) {
      setError('AI 生成失败: ' + err.message);
    } finally {
      setGeneratingPrompt(false);
    }
  };

  const generateLyricsFromPrompt = async () => {
    if (!prompt) {
      setError('请先输入音乐描述 (Prompt)');
      return;
    }
    if (!lyricsSource) {
      setError('请等待模型列表加载完成');
      return;
    }
    setError('');
    setGeneratingLyrics(true);

    try {
      const endpoint = lyricsSource === 'minimax'
        ? `${apiBase}/api/music/generate-lyrics`
        : `${apiBase}/api/llm/generate-lyrics`;

      const body = lyricsSource === 'minimax'
        ? JSON.stringify({ prompt, title: songName || undefined })
        : JSON.stringify({ prompt, mood: mood || undefined, style: styleDesc || undefined, provider: lyricsSource });

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body
      });
      const data = await res.json();
      if (data.success) {
        setLyrics(data.lyrics || '');
      } else {
        throw new Error(data.error || '生成失败');
      }
    } catch (err) {
      setError('歌词生成失败: ' + err.message);
    } finally {
      setGeneratingLyrics(false);
    }
  };

  const handleGenerate = async () => {
    if (!prompt) {
      setError('请输入音乐描述或选择风格');
      return;
    }
    if (!instrumental && !lyrics.trim()) {
      setWarning('当前未勾选「纯音乐」模式且歌词为空，AI 将自动生成歌词');
    } else {
      setWarning('');
    }
    setError('');
    setGenerating(true);
    setResult(null);
    setProgress('正在生成音乐，这可能需要 30-90 秒...');

    try {
      const res = await fetch(`${apiBase}/api/music/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          lyrics: instrumental ? undefined : lyrics || undefined,
          instrumental,
          name: songName || undefined,
          duration: duration ? parseInt(duration) : undefined,
          autoUpscale,
          verify: true,
          mood: mood || undefined,
          styleDesc: styleDesc || undefined,
          useSmartPrompt
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '生成失败');

      setProgress('');
      setResult(data);

      if (data.quality) {
        const q = data.quality;
        setProgress(`生成完成！比特率: ${q.bitrate}kbps, 采样率: ${q.sampleRate}Hz, 时长: ${q.duration}s`);
      } else {
        setProgress('生成完成！');
      }

      onMusicCreated();
    } catch (err) {
      setError(err.message);
      setProgress('');
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = async (text, fieldName) => {
    try {
      await navigator.clipboard.writeText(text);
      setProgress(`${fieldName}已复制到剪贴板`);
      setTimeout(() => setProgress(''), 2000);
    } catch {
      setError('复制失败，请手动复制');
      setTimeout(() => setError(''), 2000);
    }
  };

  const handleTranslate = async (text, direction, setTextFn, setTranslatingFn) => {
    if (!text.trim()) return;
    setError('');
    setTranslatingFn(true);
    try {
      const res = await fetch(`${apiBase}/api/llm/translate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, direction })
      });
      const data = await res.json();
      if (data.success) {
        setTextFn(data.translation);
      } else {
        throw new Error(data.error || '翻译失败');
      }
    } catch (err) {
      setError('翻译失败: ' + err.message);
    } finally {
      setTranslatingFn(false);
    }
  };

  const handleDownload = () => {
    if (result) {
      window.open(`${apiBase}${result.downloadUrl}`, '_blank');
    }
  };

  return (
    <div className="music-generator">
      <div className="card">
        <h2>🎼 音乐创作</h2>

        <div className="form-group">
          <label>选择风格模板</label>
          <div className="style-grid">
            {STYLE_OPTIONS.map(opt => (
              <button
                key={opt.value}
                className={`style-btn ${prompt === opt.value ? 'selected' : ''}`}
                onClick={() => handleStyleSelect(opt.value)}
              >
                <span className="style-icon">{opt.icon}</span>
                <span className="style-label">{opt.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="form-group">
          <div className="label-row">
            <label>音乐描述 (Prompt)</label>
            <div className="textarea-actions">
              <button
                className="btn btn-sm btn-outline"
                onClick={() => handleCopy(prompt, 'Prompt')}
                disabled={!prompt}
                title="复制"
              >
                📋 复制
              </button>
              <button
                className="btn btn-sm btn-outline"
                onClick={() => handleTranslate(prompt, 'toChinese', setPrompt, setTranslatingPrompt)}
                disabled={!prompt || translatingPrompt}
                title="翻译为中文"
              >
                {translatingPrompt ? '...' : '🌐 译中'}
              </button>
              <button
                className="btn btn-sm btn-outline"
                onClick={() => handleTranslate(prompt, 'toEnglish', setPrompt, setTranslatingPrompt)}
                disabled={!prompt || translatingPrompt}
                title="翻译为英文"
              >
                {translatingPrompt ? '...' : '🌐 译英'}
              </button>
            </div>
          </div>
          <textarea
            value={prompt}
            onChange={e => setPrompt(e.target.value)}
            placeholder="用英文描述你想要的音乐风格，例如: upbeat pop, catchy melody, summer vibes"
            rows={6}
            className="textarea"
          />
        </div>

        <div className="form-row">
          <div className="form-group flex-1">
            <label>
              <input
                type="checkbox"
                checked={useSmartPrompt}
                onChange={e => setUseSmartPrompt(e.target.checked)}
              />
              {' '}使用 AI 辅助生成 Prompt
            </label>
          </div>
          <div className="form-group flex-1">
            <label>
              <input
                type="checkbox"
                checked={instrumental}
                onChange={e => setInstrumental(e.target.checked)}
              />
              {' '}纯音乐（无歌词）
            </label>
          </div>
        </div>

        {useSmartPrompt && (
          <div className="smart-prompt-section">
            <div className="form-row">
              <div className="form-group flex-1">
                <label>情绪/氛围</label>
                <input
                  type="text"
                  value={mood}
                  onChange={e => setMood(e.target.value)}
                  placeholder="例如: 欢快、忧郁、神秘、激昂"
                  className="input"
                />
              </div>
              <div className="form-group flex-1">
                <label>风格描述</label>
                <input
                  type="text"
                  value={styleDesc}
                  onChange={e => setStyleDesc(e.target.value)}
                  placeholder="例如: 融合古风元素、电子编曲"
                  className="input"
                />
              </div>
            </div>
            <button className="btn btn-secondary" onClick={generateSmartPrompt} disabled={generatingPrompt}>
              {generatingPrompt ? (
                <><span className="spinner"></span> 生成中...</>
              ) : (
                '🤖 智能生成 Prompt'
              )}
            </button>
          </div>
        )}

        <div className="form-group">
          <label>歌曲名称 (可选)</label>
          <input
            type="text"
            value={songName}
            onChange={e => setSongName(e.target.value)}
            placeholder="输入歌曲名称，用于命名文件"
            className="input"
          />
        </div>

        {!instrumental && (
          <div className="form-group">
            <div className="label-row">
              <label>歌词 (可选, 用逗号分隔段落)</label>
              <div className="lyrics-gen-controls">
                <select
                  className="select select-sm"
                  value={lyricsSource}
                  onChange={e => setLyricsSource(e.target.value)}
                  disabled={generatingLyrics}
                >
                  <option value="" disabled>选择 LLM 模型</option>
                  {llmProviders.filter(p => p.id !== 'minimax').map(p => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                  <option value="minimax">MiniMax API</option>
                </select>
                <button
                  className="btn btn-sm btn-outline"
                  onClick={generateLyricsFromPrompt}
                  disabled={generatingLyrics || !prompt}
                >
                  {generatingLyrics ? (
                    <><span className="spinner"></span> 生成中...</>
                  ) : (
                    '🤖 根据 Prompt 生成歌词'
                  )}
                </button>
              </div>
            </div>
            <div className="label-row" style={{ marginTop: 4 }}>
              <span></span>
              <div className="textarea-actions">
                <button
                  className="btn btn-sm btn-outline"
                  onClick={() => handleCopy(lyrics, '歌词')}
                  disabled={!lyrics}
                  title="复制"
                >
                  📋 复制
                </button>
                <button
                  className="btn btn-sm btn-outline"
                  onClick={() => handleTranslate(lyrics, 'toChinese', setLyrics, setTranslatingLyrics)}
                  disabled={!lyrics || translatingLyrics}
                  title="翻译为中文"
                >
                  {translatingLyrics ? '...' : '🌐 译中'}
                </button>
                <button
                  className="btn btn-sm btn-outline"
                  onClick={() => handleTranslate(lyrics, 'toEnglish', setLyrics, setTranslatingLyrics)}
                  disabled={!lyrics || translatingLyrics}
                  title="翻译为英文"
                >
                  {translatingLyrics ? '...' : '🌐 译英'}
                </button>
              </div>
            </div>
            <textarea
              value={lyrics}
              onChange={e => setLyrics(e.target.value)}
              placeholder="输入歌词内容，或点击上方按钮根据 Prompt 自动生成..."
              rows={6}
              className="textarea"
            />
          </div>
        )}

        <div className="form-row">
          <div className="form-group flex-1">
            <label>歌曲时长 (秒, 可选)</label>
            <input
              type="number"
              value={duration}
              onChange={e => setDuration(e.target.value)}
              placeholder="例如: 180 (3分钟), 留空则由 AI 决定"
              min="10"
              max="600"
              className="input"
            />
          </div>
          <div className="form-group flex-1"></div>
        </div>

        <div className="form-row">
          <div className="form-group">
            <label>
              <input
                type="checkbox"
                checked={autoUpscale}
                onChange={e => setAutoUpscale(e.target.checked)}
              />
              {' '}自动音质升级 (320kbps + 48kHz)
            </label>
          </div>
        </div>

        {error && <div className="error-message">{error}</div>}
        {warning && <div className="warning-message">{warning}</div>}

        <button
          className="btn btn-primary generate-btn"
          onClick={handleGenerate}
          disabled={generating || !prompt}
        >
          {generating ? (
            <>
              <span className="spinner"></span>
              生成中...
            </>
          ) : (
            <>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                <path d="M8 5v14l11-7z" />
              </svg>
              开始创作
            </>
          )}
        </button>

        {progress && !generating && (
          <div className="success-message">{progress}</div>
        )}

        {result && (
          <div className="result-card">
            <div className="result-header">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <path d="M12 16v-4" />
                <path d="M12 8h.01" />
              </svg>
              <span>生成成功</span>
            </div>
            <div className="result-info">
              <div><strong>文件:</strong> {result.fileName}</div>
              {result.quality && (
                <>
                  <div><strong>比特率:</strong> {result.quality.bitrate}kbps</div>
                  <div><strong>采样率:</strong> {result.quality.sampleRate}Hz</div>
                  <div><strong>时长:</strong> {result.quality.duration}秒</div>
                  <div><strong>大小:</strong> {result.quality.size}MB</div>
                </>
              )}
            </div>
            <button className="btn btn-secondary" onClick={handleDownload}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              下载文件
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default MusicGenerator;
