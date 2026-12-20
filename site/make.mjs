// Makes every clip and picture the page shows, from the takes: node site/make.mjs
// It starts the Tally example app for Tally's takes and stops it before the workbench's, which run a copy of their own
// on the same port. Needs Chrome and ffmpeg, and nothing else listening on port 4310.
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('..', import.meta.url)), tally = join(repo, 'examples', 'tally'), media = join(repo, 'site', 'media');
const run = (command, args, { cwd = repo, env = {} } = {}) => execFileSync(command, args, { cwd, stdio: 'inherit', env: { ...process.env, ...env } });
const rostrum = (args, options) => run(process.execPath, [join(repo, 'bin', 'rostrum.mjs'), ...args], options);
mkdirSync(media, { recursive: true });

if (!existsSync(join(tally, '.env'))) copyFileSync(join(tally, '.env.example'), join(tally, '.env'));
if (!existsSync(join(tally, 'node_modules'))) run('npm', ['install', '--no-audit', '--no-fund'], { cwd: tally });
const app = spawn(process.execPath, ['--env-file=.env', 'server.mjs'], { cwd: tally, stdio: ['ignore', 'pipe', 'inherit'] });
process.on('exit', () => app.kill());
await new Promise((up, failed) => { app.stdout.on('data', said => String(said).includes('Tally running') && up()); app.on('exit', () => failed(new Error('Tally did not start: is something else on port 4310?'))); });

for (const take of ['send-invoice', 'mark-overdue-paid', 'notifications']) rostrum(['film', `captures/${take}.mjs`], { cwd: tally });
// The comparison: Puppeteer's recorder writes AV1 at the window's size, which not every browser plays, so it is
// written again as H.264.
const scratch = mkdtempSync(join(tmpdir(), 'rostrum-site-'));
run(process.execPath, ['--env-file=.env', join(repo, 'site', 'plain-recording.mjs'), join(scratch, 'plain.mp4')], { cwd: tally });
run('ffmpeg', ['-v', 'error', '-y', '-i', join(scratch, 'plain.mp4'), '-vf', 'fps=60', '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(media, 'send-invoice-plain.mp4')]);
run('ffmpeg', ['-v', 'error', '-y', '-ss', '0.45', '-i', join(media, 'send-invoice-plain.mp4'), '-frames:v', '1', '-q:v', '3', join(media, 'send-invoice-plain-poster.jpg')]);
rmSync(scratch, { recursive: true, force: true });
app.removeAllListeners('exit'); app.kill(); await new Promise(gone => app.on('close', gone));

const takes = join(tally, 'takes');
rostrum(['render', join(takes, 'send-invoice'), join(media, 'send-invoice.mp4')]);
rostrum(['render', join(takes, 'send-invoice'), join(media, 'send-invoice.gif')]);
rostrum(['still', join(takes, 'send-invoice'), join(media, 'send-invoice-poster.jpg'), '--at', 'start']);
copyFileSync(join(takes, 'send-invoice', 'stills.png'), join(media, 'send-invoice-stills.png'));
run(process.execPath, [join(repo, 'site', 'clip-data.mjs'), join(takes, 'send-invoice'), join(tally, 'captures', 'send-invoice.mjs'), join(media, 'send-invoice.data.js')]);
rostrum(['render', join(takes, 'mark-overdue-paid'), join(media, 'mark-overdue-paid.mp4'), '1080']);
rostrum(['still', join(takes, 'mark-overdue-paid'), join(media, 'mark-overdue-paid-poster.jpg'), '--at', 'end', '--width', '1080']);
rostrum(['render', join(takes, 'notifications'), join(media, 'notifications.gif'), '960']);

// The workbench's clips are mostly small text that moves, which is large at the usual quality: these are rendered
// smaller, at half the rate and a higher CRF. Each poster is a moment that says what its clip is about.
for (const [scene, poster] of [['first-clip', '3.6'], ['film-again', '29.5'], ['fix-a-take', '3.2']]) {
  rostrum(['film', `examples/workbench/${scene}.mjs`]);
  rostrum(['render', `takes/${scene}`, join(media, `${scene}.mp4`), '1600', '30'], { env: { CRF: '24' } });
  rostrum(['still', `takes/${scene}`, join(media, `${scene}-poster.jpg`), '--at', poster]);
}

// The README's comparison, as one GIF so both sides start together: the browser script's recording on the left, which
// is over in six seconds and starts again, and Rostrum's clip of the same steps on the right.
run('ffmpeg', ['-v', 'error', '-y', '-stream_loop', '-1', '-i', join(media, 'send-invoice-plain.mp4'), '-i', join(media, 'send-invoice.mp4'), '-filter_complex',
  '[0]fps=12,scale=496:310:flags=lanczos,pad=504:310:0:0:color=0xedf0f1[plain];[1]fps=12,scale=496:310:flags=lanczos[directed];[plain][directed]hstack=shortest=1,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle',
  join(media, 'comparison.gif')]);
