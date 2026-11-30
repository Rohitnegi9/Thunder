import { spawn } from 'node:child_process';

// Runs a command (ffmpeg or ffprobe) and waits for it to finish.
// Resolves with what it printed; rejects with the last lines of its error output.
export function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args);
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (data) => { stdout += data; });
    child.stderr.on('data', (data) => { stderr = (stderr + data).slice(-4000); }); // keep the tail only
    child.on('error', reject);  // e.g. ffmpeg is not installed
    child.on('close', (code) => {
      if (code === 0) resolve(stdout);
      else reject(new Error(`${command} failed (exit ${code}): ${stderr.split('\n').slice(-5).join(' ')}`));
    });
  });
}

// STEP 2: look inside the video (reads only the header)
export async function probe(inputPath) {
  const output = await run('ffprobe', [
    '-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', inputPath,
  ]);
  const info = JSON.parse(output);
  const video = info.streams.find((s) => s.codec_type === 'video');
  if (!video) throw new Error('This file has no video stream');

  const [num, den] = video.r_frame_rate.split('/').map(Number);   // e.g. "30000/1001"
  return {
    width: video.width,
    height: video.height,
    fps: den ? num / den : 30,
    duration: Number(info.format.duration),
    codec: video.codec_name,
    hasAudio: info.streams.some((s) => s.codec_type === 'audio'),
  };
}

// The full quality ladder. bitrate = average, maxrate = cap (in kbps)
const LADDER = [
  { name: '1080p', height: 1080, bitrate: 5000, maxrate: 7000, audio: 128 },
  { name: '720p',  height: 720,  bitrate: 2500, maxrate: 3500, audio: 128 },
  { name: '360p',  height: 360,  bitrate: 800,  maxrate: 1200, audio: 96 },
];

// Plan: never create a quality ABOVE the original. Smallest first (playable soonest).
export function planRenditions(source) {
  const plan = LADDER.filter((q) => q.height <= source.height);
  if (plan.length === 0) {
    // A tiny video (e.g. 240p): make one quality at its own size
    const lowest = LADDER[LADDER.length - 1];
    plan.push({ ...lowest, name: `${source.height}p`, height: source.height });
  }
  return plan.reverse();   // 360p, 720p, 1080p
}

// STEPS 3 + 4 in one ffmpeg run: decode → resize → encode (keyframe every 2 s) → cut 4 s segments
export async function encodeRendition(inputPath, outputDir, quality, source) {
  const keyframeEvery = Math.round(source.fps * 2);   // frames in 2 seconds

  const args = [
    '-y', '-i', inputPath,
    // --- video: resize + compress ---
    '-vf', `scale=-2:${quality.height}`,                // keep aspect ratio, width divisible by 2
    '-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', 'main', '-pix_fmt', 'yuv420p',
    '-b:v', `${quality.bitrate}k`, '-maxrate', `${quality.maxrate}k`, '-bufsize', `${quality.maxrate * 2}k`,
    // --- the same keyframe rule for every quality, so segments line up ---
    '-g', String(keyframeEvery), '-keyint_min', String(keyframeEvery), '-sc_threshold', '0',
  ];

  // --- audio ---
  if (source.hasAudio) args.push('-c:a', 'aac', '-b:a', `${quality.audio}k`, '-ac', '2');
  else args.push('-an');

  // --- cut into 4-second HLS segments + write the playlist ---
  args.push(
    '-f', 'hls', '-hls_time', '4', '-hls_playlist_type', 'vod',
    '-hls_segment_filename', `${outputDir}/seg%d.ts`,
    `${outputDir}/index.m3u8`,
  );

  await run('ffmpeg', args);
}

// A preview image, taken 1 second in (or halfway, for very short videos)
export async function makeThumbnail(inputPath, outputPath, source) {
  const at = Math.min(1, source.duration / 2);
  await run('ffmpeg', ['-y', '-ss', String(at), '-i', inputPath, '-frames:v', '1', '-vf', 'scale=-2:360', outputPath]);
}