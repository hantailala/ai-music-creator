const express = require('express');
const router = express.Router();
const axios = require('axios');
const fs = require('fs');
const path = require('path');

const CONFIG_PATH = path.resolve(__dirname, '..', 'llm-config.json');

// Provider definitions: metadata only (id + display name).
const PROVIDERS = {
  openai:    { name: 'OpenAI' },
  anthropic:{ name: 'Anthropic' },
  gemini:   { name: 'Google Gemini' },
  deepseek: { name: 'DeepSeek' },
  qwen:     { name: '阿里通义千问' },
  ernie:    { name: '百度文心一言' },
  moonshot: { name: 'Moonshot (月之暗面)' },
  minimax:  { name: 'MiniMax' },
};

// Provider-specific URL path overrides for OpenAI-format endpoints.
const PROVIDER_URL_PATHS = {
  minimax: '/text/chatcompletion_v2',
};

// Provider-specific response error checking (before extracting content).
function checkProviderResponseError(providerId, data) {
  if (providerId === 'minimax') {
    if (data.base_resp?.status_code && data.base_resp.status_code !== 0) {
      throw new Error(`MiniMax API error ${data.base_resp.status_code}: ${data.base_resp.status_msg}`);
    }
  }
}

// Get config for a specific provider, falling back to the active config.
function getProviderConfigById(providerId) {
  if (providerId && llmConfig.providerConfigs?.[providerId]) {
    return llmConfig.providerConfigs[providerId];
  }
  return null;
}

// LLM configuration storage (persisted to llm-config.json)
function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const data = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
      return {
        provider:        data.provider        || process.env.LLM_PROVIDER  || 'openai',
        apiKey:          data.apiKey          || process.env.LLM_API_KEY   || '',
        model:           data.model           || process.env.LLM_MODEL     || '',
        apiUrl:          data.apiUrl          || process.env.LLM_API_URL   || '',
        apiFormat:       data.apiFormat       || 'openai',
        temperature:     data.temperature     ?? 0.7,
        maxTokens:       data.maxTokens       ?? 500,
        providerConfigs: data.providerConfigs || {}
      };
    }
  } catch (e) {
    console.error('Failed to load LLM config file:', e.message);
  }
  return {
    provider:        process.env.LLM_PROVIDER  || 'openai',
    apiKey:          process.env.LLM_API_KEY   || '',
    model:           process.env.LLM_MODEL     || '',
    apiUrl:          process.env.LLM_API_URL   || '',
    apiFormat:       'openai',
    temperature:     0.7,
    maxTokens:       500,
    providerConfigs: {}
  };
}

function saveConfig() {
  try {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(llmConfig, null, 2), 'utf8');
  } catch (e) {
    console.error('Failed to save LLM config file:', e.message);
  }
}

let llmConfig = loadConfig();

// Ensure the active provider's config is also stored in providerConfigs
if (llmConfig.provider && llmConfig.apiKey) {
  llmConfig.providerConfigs = llmConfig.providerConfigs || {};
  if (!llmConfig.providerConfigs[llmConfig.provider]) {
    llmConfig.providerConfigs[llmConfig.provider] = {};
  }
  const pc = llmConfig.providerConfigs[llmConfig.provider];
  if (!pc.apiKey)     pc.apiKey     = llmConfig.apiKey;
  if (!pc.model)      pc.model      = llmConfig.model;
  if (!pc.apiUrl)     pc.apiUrl     = llmConfig.apiUrl;
  if (!pc.apiFormat)  pc.apiFormat  = llmConfig.apiFormat;
  if (pc.temperature === undefined) pc.temperature = llmConfig.temperature;
  if (pc.maxTokens === undefined)   pc.maxTokens   = llmConfig.maxTokens;
}

function getProviderConfig() {
  return {
    apiUrl: llmConfig.apiUrl || 'https://api.openai.com/v1',
    model:  llmConfig.model  || 'gpt-4'
  };
}

// GET /api/llm/config
router.get('/config', (req, res) => {
  const providersList = Object.entries(PROVIDERS).map(([id, val]) => ({
    id:   id,
    name: val.name
  }));

  res.json({
    ...llmConfig,
    apiKey: llmConfig.apiKey ? '***' : '',
    providers: providersList
  });
});

// GET /api/llm/providers
router.get('/providers', (req, res) => {
  const configuredIds = new Set(Object.keys(llmConfig.providerConfigs || {}));
  const list = Object.entries(PROVIDERS).map(([id, val]) => ({
    id,
    name: val.name,
    configured: configuredIds.has(id)
  }));
  res.json(list);
});

// POST /api/llm/config
router.post('/config', (req, res) => {
  const { provider, apiKey, model, apiUrl, apiFormat, temperature, maxTokens } = req.body;

  if (apiKey !== undefined)      llmConfig.apiKey      = apiKey;
  if (provider)                  llmConfig.provider    = provider;
  if (model !== undefined)       llmConfig.model       = model;
  if (apiUrl !== undefined)      llmConfig.apiUrl      = apiUrl;
  if (apiFormat)                 llmConfig.apiFormat   = apiFormat;
  if (temperature !== undefined) llmConfig.temperature = temperature;
  if (maxTokens !== undefined)   llmConfig.maxTokens   = maxTokens;

  // Also save this provider's config to providerConfigs for multi-provider support
  if (provider) {
    llmConfig.providerConfigs = llmConfig.providerConfigs || {};
    llmConfig.providerConfigs[provider] = llmConfig.providerConfigs[provider] || {};
    if (apiKey !== undefined)      llmConfig.providerConfigs[provider].apiKey      = apiKey;
    if (model !== undefined)       llmConfig.providerConfigs[provider].model       = model;
    if (apiUrl !== undefined)      llmConfig.providerConfigs[provider].apiUrl      = apiUrl;
    if (apiFormat)                 llmConfig.providerConfigs[provider].apiFormat   = apiFormat;
    if (temperature !== undefined) llmConfig.providerConfigs[provider].temperature = temperature;
    if (maxTokens !== undefined)   llmConfig.providerConfigs[provider].maxTokens   = maxTokens;
  }

  saveConfig();

  res.json({
    ...llmConfig,
    apiKey: llmConfig.apiKey ? '***' : ''
  });
});

// Strip markdown code fences and think tags from LLM response.
function extractJsonFromLlmResponse(text) {
  let cleaned = text.replace(/<think>[\s\S]*?<\/think>/g, '');
  const jsonBlock = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (jsonBlock) {
    cleaned = jsonBlock[1];
  }
  const braceBlock = cleaned.match(/\{[\s\S]*\}/);
  if (braceBlock) {
    cleaned = braceBlock[0];
  }
  cleaned = cleaned.replace(/\n\s*/g, ' ');
  return cleaned.trim();
}

// Unified LLM API call — dispatches on apiFormat (openai / anthropic).
async function callLlm(providerId, systemPrompt, userPrompt, temp, maxTokens, timeoutMs = 30000) {
  // Use per-provider config if available, otherwise fall back to active config
  const provCfg = getProviderConfigById(providerId);
  const format  = provCfg?.apiFormat  || llmConfig.apiFormat || 'openai';
  const pcfg    = getProviderConfig();
  const apiKey  = provCfg?.apiKey     || llmConfig.apiKey;
  const model   = provCfg?.model      || pcfg.model;
  const apiUrl  = provCfg?.apiUrl     || pcfg.apiUrl;
  const temperature = temp ?? provCfg?.temperature ?? llmConfig.temperature ?? 0.7;
  const max_tokens  = maxTokens ?? provCfg?.maxTokens ?? llmConfig.maxTokens ?? 500;

  let url, headers, body;

  if (format === 'anthropic') {
    // --- Anthropic Messages API ---
    url = `${apiUrl}/messages`;
    headers = {
      'Content-Type':      'application/json',
      'x-api-key':         apiKey,
      'anthropic-version': '2023-06-01'
    };
    body = {
      model,
      max_tokens,
      temperature,
      messages:    [{ role: 'user', content: userPrompt }]
    };
    if (systemPrompt) body.system = systemPrompt;
  } else {
    // --- OpenAI Chat Completions API ---
    const path = PROVIDER_URL_PATHS[providerId] || '/chat/completions';
    url = `${apiUrl}${path}`;
    headers = {
      'Content-Type':  'application/json',
      'Authorization': `Bearer ${apiKey}`
    };
    const messages = [];
    if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
    messages.push({ role: 'user', content: userPrompt });
    body = { model, messages, temperature, max_tokens };
  }

  const response = await axios.post(url, body, { headers, timeout: timeoutMs });

  console.log('LLM response keys:', Object.keys(response.data));
  console.log('LLM response:', JSON.stringify(response.data).slice(0, 500));

  checkProviderResponseError(providerId, response.data);

  if (format === 'anthropic') {
    const textBlock = response.data.content?.find(c => c.type === 'text');
    if (!textBlock) throw new Error('Anthropic response has no text block');
    return textBlock.text;
  }
  if (!response.data.choices || !response.data.choices[0]) {
    throw new Error(`LLM returned empty choices: ${JSON.stringify(response.data).slice(0, 300)}`);
  }
  return response.data.choices[0].message.content;
}

// POST /api/llm/generate-prompt
router.post('/generate-prompt', async (req, res) => {
  try {
    const { mood, style, genre, reference, lyrics, additionalInstructions } = req.body;

    if (!llmConfig.apiKey) {
      return res.status(400).json({ error: 'LLM not configured. Please set API key first.' });
    }

    const systemPrompt = 'You are a music expert assistant. Generate a concise music prompt for MiniMax AI music generation. '
      + 'Respond in JSON format: { "prompt": "music description in English", "lyrics": "lyrics text if needed" }. '
      + 'Keep the prompt under 100 words, use English. Do NOT use markdown code blocks or thinking tags. Output ONLY the raw JSON object.';

    const userPrompt = `Generate a music creation prompt with the following:
${mood ? `- Mood/Emotion: ${mood}` : ''}
${style ? `- Style: ${style}` : ''}
${genre ? `- Genre: ${genre}` : ''}
${reference ? `- Reference: ${reference}` : ''}
${lyrics ? `- Lyrics: ${lyrics}` : ''}
${additionalInstructions ? `- Additional: ${additionalInstructions}` : ''}

Generate the music prompt in English.`;

    const content = await callLlm(
      llmConfig.provider,
      systemPrompt,
      userPrompt,
      llmConfig.temperature,
      llmConfig.maxTokens
    );
    const cleaned = extractJsonFromLlmResponse(content);

    let result;
    try {
      result = JSON.parse(cleaned);
    } catch {
      const promptMatch = cleaned.match(/"prompt"\s*:\s*"([^"]+)"/);
      const lyricsMatch = cleaned.match(/"lyrics"\s*:\s*"([^"]+)"/);
      result = {
        prompt: promptMatch ? promptMatch[1] : cleaned,
        lyrics: lyricsMatch ? lyricsMatch[1] : ''
      };
    }

    res.json({
      success: true,
      prompt:  result.prompt  || '',
      lyrics:  result.lyrics  || '',
      model:   getProviderConfig().model
    });
  } catch (err) {
    console.error('LLM prompt generation error:', err);
    if (err.response) {
      res.status(err.response.status).json({
        error: `LLM API error: ${err.response.data?.error?.message || JSON.stringify(err.response.data || '').slice(0, 200) || err.message}`
      });
    } else {
      res.status(500).json({ error: `LLM request failed: ${err.message}` });
    }
  }
});

// POST /api/llm/generate-lyrics — Generate lyrics from music prompt
router.post('/generate-lyrics', async (req, res) => {
  try {
    const { prompt, mood, style, provider } = req.body;

    if (!prompt) {
      return res.status(400).json({ error: 'prompt is required' });
    }

    // Use the specified provider config, or fall back to the active config
    const targetProvider = provider || llmConfig.provider;
    const provCfg = getProviderConfigById(targetProvider);
    const effectiveApiKey = provCfg?.apiKey || llmConfig.apiKey;

    if (!effectiveApiKey) {
      return res.status(400).json({ error: 'LLM not configured. Please set API key first.' });
    }

    const systemPrompt =
      'You are a professional lyricist for AI music generation (MiniMax API). '
      + 'Generate complete song lyrics based on the given music description. '
      + 'Use these structure tags to organize the lyrics: [Intro], [Verse], [Pre Chorus], [Chorus], '
      + '[Interlude], [Bridge], [Outro], [Post Chorus], [Transition], [Break], [Hook], [Build Up], '
      + '[Inst], [Solo]. Place each tag on its own line, followed by the lyrics for that section. '
      + 'Tags must be clean — no descriptions inside brackets (they will be sung). '
      + 'Use commas to separate lines within a section. '
      + 'Respond in JSON format: { "lyrics": "the full lyrics text with structure tags" }. '
      + 'Do NOT use markdown code blocks or thinking tags. Output ONLY the raw JSON object.';

    let userPrompt = `Generate song lyrics for this music style: "${prompt}".`;
    if (mood) userPrompt += `\nMood: ${mood}`;
    if (style) userPrompt += `\nStyle: ${style}`;
    userPrompt += '\nInclude multiple sections (at least [Verse], [Chorus], and [Outro]).';

    const content = await callLlm(
      targetProvider,
      systemPrompt,
      userPrompt,
      llmConfig.temperature,
      4096,
      120000
    );
    const cleaned = extractJsonFromLlmResponse(content);

    let result;
    try {
      result = JSON.parse(cleaned);
    } catch {
      const lyricsMatch = cleaned.match(/"lyrics"\s*:\s*"([^"]+)"/);
      result = { lyrics: lyricsMatch ? lyricsMatch[1] : cleaned };
    }

    // Unescape JSON string escapes for display
    let lyricsText = (result.lyrics || '').replace(/\\n/g, '\n').replace(/\\"/g, '"');

    res.json({
      success: true,
      lyrics: lyricsText,
      model: getProviderConfig().model
    });
  } catch (err) {
    console.error('LLM lyrics generation error:', err);
    if (err.response) {
      res.status(err.response.status).json({
        error: `LLM API error: ${err.response.data?.error?.message || JSON.stringify(err.response.data || '').slice(0, 200) || err.message}`
      });
    } else {
      res.status(500).json({ error: `LLM request failed: ${err.message}` });
    }
  }
});

// POST /api/llm/translate — Translate text (auto-detect direction)
router.post('/translate', async (req, res) => {
  try {
    const { text, direction } = req.body;

    if (!text) {
      return res.status(400).json({ error: 'text is required' });
    }

    if (!llmConfig.apiKey) {
      return res.status(400).json({ error: 'LLM not configured. Please set API key first.' });
    }

    const toEnglish = direction === 'toEnglish';
    const systemPrompt = toEnglish
      ? 'You are a professional translator. Translate the given text into natural, fluent English suitable for music prompt generation. Preserve all technical terms. Output ONLY the English translation, nothing else.'
      : 'You are a professional translator. Translate the given text into natural, fluent Chinese. Preserve all technical terms in their original form. Output ONLY the Chinese translation, nothing else.';

    const userPrompt = toEnglish
      ? `Translate the following text to English:\n\n${text}`
      : `Translate the following text to Chinese:\n\n${text}`;

    const content = await callLlm(
      llmConfig.provider,
      systemPrompt,
      userPrompt,
      0.3,
      1000
    );

    res.json({
      success: true,
      translation: content.trim()
    });
  } catch (err) {
    console.error('LLM translation error:', err);
    if (err.response) {
      res.status(err.response.status).json({
        error: `LLM API error: ${err.response.data?.error?.message || JSON.stringify(err.response.data || '').slice(0, 200) || err.message}`
      });
    } else {
      res.status(500).json({ error: `Translation failed: ${err.message}` });
    }
  }
});

// POST /api/llm/test — Test LLM connection
router.post('/test', async (req, res) => {
  try {
    if (req.body.apiKey) llmConfig.apiKey = req.body.apiKey;

    if (!llmConfig.apiKey) {
      return res.status(400).json({ error: 'API key is required' });
    }

    const content = await callLlm(
      llmConfig.provider,
      '',
      'Reply with exactly: Connection successful',
      0,
      50
    );

    if (req.body.apiKey) saveConfig();

    res.json({ success: true, message: 'Connection successful', model: getProviderConfig().model });
  } catch (err) {
    console.error('LLM test error:', err);
    res.status(500).json({
      error: `Connection failed: ${err.response?.data?.error?.message || JSON.stringify(err.response?.data || '').slice(0, 200) || err.message}`
    });
  }
});

module.exports = router;
