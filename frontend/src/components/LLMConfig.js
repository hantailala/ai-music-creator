import React, { useState, useEffect } from 'react';

function LLMConfig({ apiBase }) {
  const [config, setConfig] = useState({
    provider: 'openai',
    apiKey: '',
    model: '',
    apiUrl: '',
    apiFormat: 'openai',
    temperature: 0.7,
    maxTokens: 500
  });
  const [providers, setProviders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });

  useEffect(() => {
    fetchConfig();
  }, []);

  const fetchConfig = async () => {
    try {
      const res = await fetch(`${apiBase}/api/llm/config`);
      const data = await res.json();
      if (res.ok) {
        setProviders(data.providers || []);
        setConfig(prev => ({
          ...prev,
          provider:    data.provider    || 'openai',
          model:       data.model       || '',
          apiUrl:      data.apiUrl      || '',
          apiFormat:   data.apiFormat   || 'openai',
          temperature: data.temperature ?? 0.7,
          maxTokens:   data.maxTokens   ?? 500,
          apiKey:      data.apiKey === '***' ? '' : data.apiKey
        }));
      }
    } catch (err) {
      setMessage({ type: 'error', text: '加载配置失败: ' + err.message });
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setMessage({ type: '', text: '' });
    try {
      const res = await fetch(`${apiBase}/api/llm/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config)
      });
      if (res.ok) {
        setMessage({ type: 'success', text: '配置保存成功' });
      } else {
        const data = await res.json();
        setMessage({ type: 'error', text: data.error || '保存失败' });
      }
    } catch (err) {
      setMessage({ type: 'error', text: '保存失败: ' + err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setMessage({ type: '', text: '' });
    try {
      const res = await fetch(`${apiBase}/api/llm/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: config.apiKey })
      });
      const data = await res.json();
      if (res.ok) {
        setMessage({ type: 'success', text: '连接成功！模型: ' + data.model });
      } else {
        setMessage({ type: 'error', text: data.error || '连接失败' });
      }
    } catch (err) {
      setMessage({ type: 'error', text: '连接测试失败: ' + err.message });
    } finally {
      setTesting(false);
    }
  };

  if (loading) {
    return (
      <div className="card">
        <div className="loading">
          <span className="spinner"></span>
          加载配置...
        </div>
      </div>
    );
  }

  return (
    <div className="llm-config">
      <div className="card">
        <h2>LLM 模型配置</h2>
        <p className="card-desc">
          配置 LLM 以启用智能 Prompt 生成功能。支持 OpenAI 和 Anthropic 两种 API 格式。
        </p>

        <div className="form-group">
          <label>API 提供商</label>
          <select
            value={config.provider}
            onChange={e => setConfig({ ...config, provider: e.target.value })}
            className="select"
          >
            {providers.map(p => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>

        <div className="form-group">
          <label>API 格式</label>
          <div className="radio-group">
            <label className="radio-label">
              <input
                type="radio"
                name="apiFormat"
                value="openai"
                checked={config.apiFormat === 'openai'}
                onChange={e => setConfig({ ...config, apiFormat: e.target.value })}
              />
              OpenAI 兼容格式
            </label>
            <label className="radio-label">
              <input
                type="radio"
                name="apiFormat"
                value="anthropic"
                checked={config.apiFormat === 'anthropic'}
                onChange={e => setConfig({ ...config, apiFormat: e.target.value })}
              />
              Anthropic 兼容格式
            </label>
          </div>
        </div>

        <div className="form-group">
          <label>API 地址</label>
          <input
            type="text"
            value={config.apiUrl}
            onChange={e => setConfig({ ...config, apiUrl: e.target.value })}
            placeholder={config.apiFormat === 'anthropic' ? 'https://api.anthropic.com/v1' : 'https://api.openai.com/v1'}
            className="input"
          />
        </div>

        <div className="form-group">
          <label>API Key</label>
          <input
            type="password"
            value={config.apiKey}
            onChange={e => setConfig({ ...config, apiKey: e.target.value })}
            placeholder="sk-... 或其它格式的密钥"
            className="input"
          />
        </div>

        <div className="form-group">
          <label>模型名称</label>
          <input
            type="text"
            value={config.model}
            onChange={e => setConfig({ ...config, model: e.target.value })}
            placeholder={config.apiFormat === 'anthropic' ? 'claude-sonnet-4-20250514' : 'gpt-4'}
            className="input"
          />
        </div>

        <div className="form-row">
          <div className="form-group flex-1">
            <label>温度 (Temperature)</label>
            <input
              type="number"
              value={config.temperature}
              onChange={e => setConfig({ ...config, temperature: parseFloat(e.target.value) || 0.7 })}
              min="0"
              max="2"
              step="0.1"
              className="input"
            />
          </div>
          <div className="form-group flex-1">
            <label>最大 Token 数</label>
            <input
              type="number"
              value={config.maxTokens}
              onChange={e => setConfig({ ...config, maxTokens: parseInt(e.target.value) || 500 })}
              min="100"
              max="4000"
              step="100"
              className="input"
            />
          </div>
        </div>

        {message.text && (
          <div className={`message ${message.type}`}>{message.text}</div>
        )}

        <div className="btn-group">
          <button
            className="btn btn-primary"
            onClick={handleSave}
            disabled={saving}
          >
            {saving ? '保存中...' : '保存配置'}
          </button>
          <button
            className="btn btn-secondary"
            onClick={handleTest}
            disabled={testing || !config.apiKey}
          >
            {testing ? '测试中...' : '测试连接'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default LLMConfig;
