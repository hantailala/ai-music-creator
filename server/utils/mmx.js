const { execSync, exec } = require('child_process');
const path = require('path');
const fs = require('fs');

const OUTPUT_DIR = path.resolve(process.env.OUTPUT_DIR || './output');

// Resolve ffmpeg/ffprobe: check local ffmpeg directory first, then PATH
const FFMPEG_DIR = path.resolve(__dirname, '..', '..', 'ffmpeg', 'bin');
const ffmpegBin = (() => {
  const local = path.join(FFMPEG_DIR, 'ffmpeg.exe');
  if (fs.existsSync(local)) return local;
  return 'ffmpeg';
})();
const ffprobeBin = (() => {
  const local = path.join(FFMPEG_DIR, 'ffprobe.exe');
  if (fs.existsSync(local)) return local;
  return 'ffprobe';
})();

// Resolve mmx binary: prefer local node_modules .cmd wrapper (Windows),
// fall back to global PATH
const mmxBin = (() => {
  const localMmx = path.resolve(__dirname, '..', 'node_modules', '.bin', 'mmx.cmd');
  if (fs.existsSync(localMmx)) return localMmx;
  try {
    execSync('mmx --version', { stdio: 'pipe', timeout: 5000, shell: true });
    return 'mmx';
  } catch {
    console.warn('WARNING: mmx CLI not found.');
    console.warn('Install it: cd server && npm install mmx-cli');
    return null;
  }
})();

function shellEscape(text) {
  // On Windows (cmd.exe), do NOT escape backslashes.
  // Escape only: double quote, backtick, dollar, newline.
  return text
    .replace(/"/g, '\\"')
    .replace(/`/g, '\\`')
    .replace(/\$/g, '\\$')
    .replace(/\n/g, ' ');
}

async function generateMusic({ prompt, lyrics, instrumental = false, name, duration, timeout = 300000 }) {
  if (!mmxBin) {
    throw new Error('mmx CLI is not installed. Run: cd server && npm install mmx-cli');
  }

  const apiKey = process.env.MINIMAX_API_KEY;
  if (!apiKey) {
    throw new Error('MINIMAX_API_KEY not configured. Set it in server/.env');
  }

  const now = new Date();
  const ts = now.getFullYear().toString() +
    String(now.getMonth() + 1).padStart(2, '0') +
    String(now.getDate()).padStart(2, '0') + '_' +
    String(now.getHours()).padStart(2, '0') +
    String(now.getMinutes()).padStart(2, '0') +
    String(now.getSeconds()).padStart(2, '0');
  const safeName = name ? name.replace(/[<>:"/\\|?*]/g, '_').trim() : '';
  let outputFileName = safeName ? `music_${ts}_${safeName}` : `music_${ts}`;
  const safePrompt = shellEscape(prompt);
  const region = process.env.MINIMAX_REGION || 'cn';

  // Build command
  let cmd = `"${mmxBin}" music generate --prompt "${safePrompt}" --out "${outputFileName}" --non-interactive`;

  if (apiKey) {
    cmd += ` --api-key "${apiKey}"`;
  }

  if (region) {
    cmd += ` --region "${region}"`;
  }

  if (instrumental) {
    cmd += ' --instrumental';
  } else if (lyrics) {
    const safeLyrics = shellEscape(lyrics);
    cmd += ` --lyrics "${safeLyrics}"`;
  }

  if (duration && Number.isInteger(duration) && duration > 0) {
    const safeExtra = shellEscape(`duration: approximately ${duration} seconds`);
    cmd += ` --extra "${safeExtra}"`;
  }

  console.log('Running mmx command:', cmd);
  console.log('CWD:', OUTPUT_DIR);

  let mmxStdout = '';
  try {
    const out = execSync(cmd, {
      timeout,
      stdio: 'pipe',
      shell: true,
      cwd: OUTPUT_DIR,
      env: { ...process.env, MINIMAX_API_KEY: apiKey }
    });
    mmxStdout = out.toString().trim();
    console.log('mmx stdout:', mmxStdout);
  } catch (err) {
    console.log('mmx exit code non-zero, checking output...');
    if (err.stdout) {
      mmxStdout = err.stdout.toString().trim();
      console.log('mmx stdout:', mmxStdout);
    }
    if (err.stderr) console.error('mmx stderr:', err.stderr.toString());
  }

  // Try to extract filename from mmx stdout (mmx may ignore --out)
  const stdoutFilename = mmxStdout.trim();

  // Find the generated file in OUTPUT_DIR by listing and matching
  let latestFile = null;

  const candidates = fs.readdirSync(OUTPUT_DIR)
    .filter(f => {
      if (f.startsWith(outputFileName) || f === outputFileName) return true;
      if (stdoutFilename && (f === stdoutFilename || f.startsWith(stdoutFilename))) return true;
      return false;
    })
    .sort((a, b) => fs.statSync(path.join(OUTPUT_DIR, b)).mtimeMs -
      fs.statSync(path.join(OUTPUT_DIR, a)).mtimeMs);

  if (candidates.length > 0) {
    latestFile = candidates[0];
    if (!latestFile.startsWith(outputFileName) && stdoutFilename) {
      outputFileName = stdoutFilename;
    }
  }

  // Rename to .mp3 if no extension
  if (latestFile && !latestFile.endsWith('.mp3')) {
    const srcPath = path.join(OUTPUT_DIR, latestFile);
    const dstPath = srcPath + '.mp3';
    if (!fs.existsSync(dstPath)) {
      fs.renameSync(srcPath, dstPath);
      latestFile = latestFile + '.mp3';
    }
  }

  if (!latestFile) {
    throw new Error('Music generation failed: no output file found');
  }

  return {
    filePath: path.join(OUTPUT_DIR, latestFile),
    fileName: latestFile
  };
}

async function upscaleAudio(inputPath) {
  const ext = path.extname(inputPath);
  const baseName = path.basename(inputPath, ext);
  const outFileName = `${baseName}_hq.mp3`;
  const outputPath = path.join(OUTPUT_DIR, outFileName);
  const cmd = `"${ffmpegBin}" -y -i "${inputPath}" -vn -codec:a libmp3lame -b:a 320k -ar 48000 -reservoir 1 "${outputPath}"`;

  console.log('Running ffmpeg upscale:', cmd);

  return new Promise((resolve, reject) => {
    exec(cmd, { timeout: 60000 }, (error, stdout, stderr) => {
      if (error) {
        if (error.killed) {
          reject(new Error('ffmpeg upscale timed out'));
          return;
        }
        reject(new Error(`ffmpeg failed: ${stderr || error.message}`));
        return;
      }
      resolve({
        filePath: outputPath,
        fileName: outFileName
      });
    });
  });
}

async function verifyAudio(filePath) {
  const cmd = `"${ffprobeBin}" -v quiet -print_format json -show_format "${filePath}"`;

  return new Promise((resolve, reject) => {
    exec(cmd, { timeout: 15000 }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(`ffprobe failed: ${stderr || error.message}`));
        return;
      }
      try {
        const data = JSON.parse(stdout);
        const format = data.format;
        const bitrate = parseInt(format.bit_rate) / 1000;
        const size = parseInt(format.size) / 1024 / 1024;
        const duration = parseFloat(format.duration);

        resolve({
          bitrate: Math.round(bitrate),
          sampleRate: 48000,
          size: Math.round(size * 100) / 100,
          duration: Math.round(duration * 100) / 100,
          format: format.format_name
        });
      } catch (e) {
        reject(new Error(`Failed to parse ffprobe output: ${e.message}`));
      }
    });
  });
}

module.exports = { generateMusic, upscaleAudio, verifyAudio, OUTPUT_DIR };
