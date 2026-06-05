const express = require('express');
const router = express.Router();
const axios = require('axios');
const path = require('path');
const fs = require('fs');
const { generateMusic, upscaleAudio, verifyAudio, OUTPUT_DIR } = require('../utils/mmx');

// Cache for file quality info to avoid re-probing every list request
let qualityCache = new Map();
let qualityCacheTime = 0;
const QUALITY_CACHE_TTL = 60000; // 1 minute

async function getFileQuality(filePath) {
  try {
    return await verifyAudio(filePath);
  } catch {
    return null;
  }
}

// --- Metadata helpers ---

function getMetaPath(fileName) {
  const base = fileName.replace(/\.(mp3|wav)$/i, '');
  return path.join(OUTPUT_DIR, `${base}.meta.json`);
}

function saveMeta(fileName, data) {
  const metaPath = getMetaPath(fileName);
  fs.writeFileSync(metaPath, JSON.stringify(data, null, 2), 'utf-8');
}

function loadMeta(fileName) {
  try {
    const metaPath = getMetaPath(fileName);
    if (fs.existsSync(metaPath)) {
      return JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
    }
  } catch {}
  return null;
}

// POST /api/music/generate - Generate music
router.post('/generate', async (req, res) => {
  try {
    const {
      prompt, lyrics, instrumental, name, duration,
      autoUpscale = true, verify = true,
      mood, styleDesc, useSmartPrompt
    } = req.body;

    if (!prompt) {
      return res.status(400).json({ error: 'prompt is required' });
    }

    // Step 1: Generate music
    const genResult = await generateMusic({
      prompt,
      lyrics: lyrics || undefined,
      instrumental: instrumental || false,
      name: name || undefined,
      duration: duration || undefined
    });

    let currentFile = genResult.filePath;
    let upscaleResult = null;
    let verifyResult = null;

    // Step 2: Upscale audio quality
    if (autoUpscale) {
      try {
        upscaleResult = await upscaleAudio(currentFile);
        currentFile = upscaleResult.filePath;
      } catch (err) {
        console.warn('Upscale failed, using original file:', err.message);
      }
    }

    // Step 3: Verify audio
    if (verify && currentFile) {
      try {
        verifyResult = await verifyAudio(currentFile);
      } catch (err) {
        console.warn('Verification failed:', err.message);
      }
    }

    const fileName = path.basename(currentFile);

    // Step 4: Save metadata
    saveMeta(fileName, {
      prompt,
      lyrics: lyrics || '',
      instrumental: instrumental || false,
      songName: name || '',
      mood: mood || '',
      styleDesc: styleDesc || '',
      useSmartPrompt: useSmartPrompt || false,
      createdAt: new Date().toISOString()
    });

    res.json({
      success: true,
      fileName,
      downloadUrl: `/output/${encodeURIComponent(fileName)}`,
      originalFile: genResult.fileName,
      upscaledFile: upscaleResult ? upscaleResult.fileName : null,
      quality: verifyResult,
      message: 'Music generated successfully'
    });
  } catch (err) {
    console.error('Generation error:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/music/upscale - Upscale existing audio file
router.post('/upscale', async (req, res) => {
  try {
    const { fileName } = req.body;

    if (!fileName) {
      return res.status(400).json({ error: 'fileName is required' });
    }

    const filePath = path.join(OUTPUT_DIR, fileName);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'File not found' });
    }

    const result = await upscaleAudio(filePath);
    const verifyResult = await verifyAudio(result.filePath);

    res.json({
      success: true,
      fileName: result.fileName,
      downloadUrl: `/output/${encodeURIComponent(result.fileName)}`,
      quality: verifyResult
    });
  } catch (err) {
    console.error('Upscale error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/music/list - List generated music files with quality info
router.get('/list', async (req, res) => {
  try {
    const now = Date.now();
    if (now - qualityCacheTime > QUALITY_CACHE_TTL) {
      qualityCache = new Map();
    }
    qualityCacheTime = now;

    const files = fs.readdirSync(OUTPUT_DIR)
      .filter(f => (f.endsWith('.mp3') || f.endsWith('.wav')) && !f.includes('.meta.json'))
      .map(f => {
        const stat = fs.statSync(path.join(OUTPUT_DIR, f));
        return {
          name: f,
          sizeBytes: stat.size,
          size: (stat.size / 1024 / 1024).toFixed(2) + ' MB',
          created: stat.birthtime || stat.mtime,
          downloadUrl: `/output/${encodeURIComponent(f)}`
        };
      })
      .sort((a, b) => new Date(b.created) - new Date(a.created));

    // Enrich with quality info and metadata
    const enriched = await Promise.all(files.map(async (file) => {
      const filePath = path.join(OUTPUT_DIR, file.name);
      let quality = qualityCache.get(file.name);
      if (quality === undefined) {
        quality = await getFileQuality(filePath);
        qualityCache.set(file.name, quality);
      }
      const meta = loadMeta(file.name);
      return {
        ...file,
        quality,
        meta
      };
    }));

    res.json({ files: enriched });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/music/metadata/:fileName - Get metadata for a file
router.get('/metadata/:fileName', async (req, res) => {
  try {
    const meta = loadMeta(req.params.fileName);
    if (!meta) {
      return res.status(404).json({ error: 'Metadata not found' });
    }
    res.json(meta);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/music/verify/:fileName - Verify a specific file
router.get('/verify/:fileName', async (req, res) => {
  try {
    const filePath = path.join(OUTPUT_DIR, req.params.fileName);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'File not found' });
    }

    const result = await verifyAudio(filePath);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/music/:fileName - Delete a file and its metadata
router.delete('/:fileName', (req, res) => {
  try {
    const filePath = path.join(OUTPUT_DIR, req.params.fileName);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'File not found' });
    }
    fs.unlinkSync(filePath);

    // Also delete metadata if exists
    const metaPath = getMetaPath(req.params.fileName);
    if (fs.existsSync(metaPath)) {
      fs.unlinkSync(metaPath);
    }

    // Also delete the _hq variant if original is deleted
    const hqPath = filePath.replace(/\.(mp3|wav)$/i, '_hq.mp3');
    if (fs.existsSync(hqPath)) {
      fs.unlinkSync(hqPath);
      const hqMetaPath = path.join(OUTPUT_DIR, path.basename(hqPath).replace(/\.mp3$/i, '.meta.json'));
      if (fs.existsSync(hqMetaPath)) {
        fs.unlinkSync(hqMetaPath);
      }
    }

    res.json({ success: true, message: 'File deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/music/generate-lyrics — MiniMax Lyrics Generation API
router.post('/generate-lyrics', async (req, res) => {
  try {
    const { prompt, title } = req.body;

    if (!prompt) {
      return res.status(400).json({ error: 'prompt is required' });
    }

    const apiKey = process.env.MINIMAX_API_KEY;
    if (!apiKey) {
      return res.status(400).json({ error: 'MINIMAX_API_KEY not configured in server/.env' });
    }

    const region = process.env.MINIMAX_REGION || 'cn';
    const baseUrl = region === 'global'
      ? 'https://api.minimax.io'
      : 'https://api.minimaxi.com';

    console.log('Calling MiniMax lyrics generation:', { prompt: prompt.slice(0, 100), title });

    const response = await axios.post(
      `${baseUrl}/v1/lyrics_generation`,
      {
        mode: 'write_full_song',
        prompt: prompt.slice(0, 2000),
        ...(title ? { title } : {})
      },
      {
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        timeout: 120000
      }
    );

    const data = response.data;

    if (data.base_resp?.status_code !== 0) {
      throw new Error(`MiniMax API error ${data.base_resp?.status_code}: ${data.base_resp?.status_msg}`);
    }

    res.json({
      success: true,
      lyrics: data.lyrics || '',
      songTitle: data.song_title || '',
      styleTags: data.style_tags || '',
      provider: 'minimax'
    });
  } catch (err) {
    console.error('MiniMax lyrics generation error:', err.message);
    if (err.response) {
      res.status(err.response.status).json({
        error: `MiniMax API error: ${JSON.stringify(err.response.data || '').slice(0, 300)}`
      });
    } else {
      res.status(500).json({ error: `MiniMax request failed: ${err.message}` });
    }
  }
});

module.exports = router;
