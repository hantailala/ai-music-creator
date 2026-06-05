const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
require('dotenv').config();

const musicRoutes = require('./routes/music');
const llmRoutes = require('./routes/llm');

const app = express();
const PORT = process.env.PORT || 3001;

// Ensure output directory exists
const outputDir = path.resolve(process.env.OUTPUT_DIR || './output');
if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true }));
app.use('/output', express.static(outputDir));

app.use('/api/music', musicRoutes);
app.use('/api/llm', llmRoutes);

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use((err, req, res, next) => {
  console.error('Server error:', err);
  res.status(500).json({ error: err.message || 'Internal server error' });
});

app.listen(PORT, () => {
  console.log(`AI Music Server running on http://localhost:${PORT}`);
  console.log(`Output directory: ${outputDir}`);
});

// Extend default timeout for music generation (mmx can take 2-3 minutes)
app.timeout = 300000;
