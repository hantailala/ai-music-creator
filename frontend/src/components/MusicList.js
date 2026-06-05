import React, { useState, useEffect } from 'react';

function MusicList({ apiBase }) {
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [translations, setTranslations] = useState({});
  const [translating, setTranslating] = useState(false);
  const [copied, setCopied] = useState(false);

  const fetchFiles = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${apiBase}/api/music/list`);
      const data = await res.json();
      if (res.ok) {
        setFiles(data.files || []);
      } else {
        setError(data.error || '获取列表失败');
      }
    } catch (err) {
      setError('获取列表失败: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFiles();
  }, []);

  const handleDelete = async (fileName) => {
    if (!window.confirm(`确定删除 ${fileName} 吗？`)) return;
    setDeleting(fileName);
    try {
      const res = await fetch(`${apiBase}/api/music/${encodeURIComponent(fileName)}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        setFiles(files.filter(f => f.name !== fileName));
        if (selectedFile && selectedFile.name === fileName) {
          setSelectedFile(null);
        }
      }
    } catch (err) {
      setError('删除失败: ' + err.message);
    } finally {
      setDeleting(null);
    }
  };

  const formatDate = (dateStr) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleString('zh-CN');
    } catch {
      return dateStr;
    }
  };

  const closeModal = () => {
    setSelectedFile(null);
    setCopied(false);
  };

  const handleCopyPrompt = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleTranslate = async (prompt) => {
    setTranslating(true);
    try {
      const res = await fetch(`${apiBase}/api/llm/translate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: prompt })
      });
      const data = await res.json();
      if (data.success) {
        setTranslations(prev => ({ ...prev, [prompt]: data.translation }));
      } else {
        setError(data.error || '翻译失败');
      }
    } catch (err) {
      setError('翻译失败: ' + err.message);
    } finally {
      setTranslating(false);
    }
  };

  if (loading) {
    return (
      <div className="card">
        <div className="loading">
          <span className="spinner"></span>
          加载中...
        </div>
      </div>
    );
  }

  return (
    <div className="music-list">
      <div className="card">
        <div className="list-header">
          <h2>📚 作品库</h2>
          <button className="btn btn-secondary btn-sm" onClick={fetchFiles}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="23 4 23 10 17 10" />
              <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
            </svg>
            刷新
          </button>
        </div>

        {error && <div className="error-message">{error}</div>}

        {files.length === 0 ? (
          <div className="empty-state">
            <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="1.5">
              <path d="M9 18V5l12-2v13" />
              <circle cx="6" cy="18" r="3" />
              <circle cx="18" cy="16" r="3" />
            </svg>
            <p>还没有创作任何音乐</p>
            <p className="empty-hint">去"创作音乐"页面开始你的第一首作品吧</p>
          </div>
        ) : (
          <div className="file-grid">
            {files.map(file => {
              const q = file.quality;
              const compliant = q && q.bitrate >= 320 && q.sampleRate >= 48000;
              const hasMeta = file.meta && (file.meta.prompt || file.meta.lyrics || file.meta.mood);
              return (
                <div key={file.name} className={`file-card${hasMeta ? ' has-meta' : ''}`} onClick={() => setSelectedFile(file)}>
                  <div className="file-icon">
                    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="1.5">
                      <path d="M9 18V5l12-2v13" />
                      <circle cx="6" cy="18" r="3" />
                      <circle cx="18" cy="16" r="3" />
                    </svg>
                  </div>
                  <div className="file-name" title={file.name}>{file.name}</div>
                  {hasMeta && <div className="file-meta-badge">📋 查看详情</div>}
                  {q ? (
                    <div className="quality-details">
                      <div className="quality-row">
                        <span>码率</span>
                        <span className={q.bitrate >= 320 ? 'text-green' : 'text-red'}>
                          {q.bitrate}kbps {q.bitrate >= 320 ? '✓' : '✗'}
                        </span>
                      </div>
                      <div className="quality-row">
                        <span>采样率</span>
                        <span className={q.sampleRate >= 48000 ? 'text-green' : 'text-red'}>
                          {q.sampleRate}Hz {q.sampleRate >= 48000 ? '✓' : '✗'}
                        </span>
                      </div>
                      <div className="quality-row">
                        <span>时长</span>
                        <span>{q.duration}s</span>
                      </div>
                      <div className="quality-row">
                        <span>大小</span>
                        <span>{file.size}</span>
                      </div>
                      <div className="quality-badge">
                        {compliant ? (
                          <span className="badge badge-pass">✓ 音质合格</span>
                        ) : (
                          <span className="badge badge-fail">✗ 未达标准</span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="quality-details">
                      <div className="quality-row">
                        <span>大小</span>
                        <span>{file.size}</span>
                      </div>
                      <div className="quality-badge">
                        <span className="badge badge-na">无法检测音质</span>
                      </div>
                    </div>
                  )}
                  <div className="file-date">{formatDate(file.created)}</div>
                  <div className="file-actions">
                    <a
                      href={`${apiBase}${file.downloadUrl}`}
                      className="btn btn-secondary btn-sm"
                      target="_blank"
                      rel="noreferrer"
                      download
                      onClick={e => e.stopPropagation()}
                    >
                      下载
                    </a>
                    <button
                      className="btn btn-danger btn-sm"
                      onClick={(e) => { e.stopPropagation(); handleDelete(file.name); }}
                      disabled={deleting === file.name}
                    >
                      {deleting === file.name ? '删除中...' : '删除'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Detail Modal */}
      {selectedFile && (
        <div className="modal-overlay" onClick={closeModal}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>📋 作品详情</h3>
              <button className="modal-close" onClick={closeModal}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <div className="modal-body">
              <div className="modal-file-info">
                <div className="modal-file-name">{selectedFile.name}</div>
                <div className="modal-file-date">{formatDate(selectedFile.created)}</div>
              </div>

              {selectedFile.meta ? (
                <div className="meta-sections">
                  {selectedFile.meta.useSmartPrompt && (selectedFile.meta.mood || selectedFile.meta.styleDesc) ? (
                    <div className="meta-section">
                      <div className="meta-section-title">🤖 使用 AI 辅助生成 Prompt</div>
                      {selectedFile.meta.mood && (
                        <div className="meta-row">
                          <span className="meta-label">情绪/氛围</span>
                          <span className="meta-value">{selectedFile.meta.mood}</span>
                        </div>
                      )}
                      {selectedFile.meta.styleDesc && (
                        <div className="meta-row">
                          <span className="meta-label">风格描述</span>
                          <span className="meta-value">{selectedFile.meta.styleDesc}</span>
                        </div>
                      )}
                    </div>
                  ) : null}

                  {selectedFile.meta.prompt ? (
                    <div className="meta-section">
                      <div className="meta-section-title-row">
                        <span className="meta-section-title">🎵 音乐描述 (Prompt)</span>
                        <div className="meta-section-actions">
                          <button
                            className="btn btn-sm btn-outline"
                            onClick={() => handleCopyPrompt(selectedFile.meta.prompt)}
                          >
                            {copied ? '✓ 已复制' : '📋 复制'}
                          </button>
                          <button
                            className="btn btn-sm btn-outline"
                            onClick={() => handleTranslate(selectedFile.meta.prompt)}
                            disabled={translating}
                          >
                            {translating ? '翻译中...' : '🌐 翻译成中文'}
                          </button>
                        </div>
                      </div>
                      <div className="meta-text">{selectedFile.meta.prompt}</div>
                      {translations[selectedFile.meta.prompt] && (
                        <div className="meta-translation">
                          <div className="meta-translation-label">中文翻译</div>
                          <div className="meta-text">{translations[selectedFile.meta.prompt]}</div>
                        </div>
                      )}
                    </div>
                  ) : null}

                  {selectedFile.meta.lyrics ? (
                    <div className="meta-section">
                      <div className="meta-section-title">📝 歌词</div>
                      <div className="meta-text">{selectedFile.meta.lyrics}</div>
                    </div>
                  ) : selectedFile.meta.instrumental ? (
                    <div className="meta-section">
                      <div className="meta-section-title">📝 歌词</div>
                      <div className="meta-text meta-text-muted">纯音乐（无歌词）</div>
                    </div>
                  ) : null}

                  {selectedFile.meta.songName ? (
                    <div className="meta-section">
                      <div className="meta-section-title">🎤 歌曲名称</div>
                      <div className="meta-text">{selectedFile.meta.songName}</div>
                    </div>
                  ) : null}

                  {!selectedFile.meta.prompt && !selectedFile.meta.lyrics && !selectedFile.meta.mood && !selectedFile.meta.styleDesc && (
                    <div className="meta-section">
                      <div className="meta-text meta-text-muted">此作品暂无 AI 辅助开发的过程日志</div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="meta-sections">
                  <div className="meta-text meta-text-muted">此作品暂无 AI 辅助开发的过程日志</div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default MusicList;
