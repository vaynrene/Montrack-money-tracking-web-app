import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { loadEnvFile } from 'node:process';

const root = new URL('../', import.meta.url);
try {
  loadEnvFile(new URL('.env.local', root));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const url = process.env.VITE_SUPABASE_URL?.trim() ?? '';
const publishableKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';
if (url || publishableKey) {
  let project;
  try {
    project = new URL(url);
  } catch {
    throw new Error('Set VITE_SUPABASE_URL to your Supabase Project URL.');
  }
  if (project.protocol !== 'https:' || project.href !== project.origin + '/' ||
      !/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey)) {
    throw new Error('Set an HTTPS Supabase Project URL and a publishable key in .env.local.');
  }
}

const sdkFile = 'node_modules/@supabase/supabase-js/dist/umd/supabase.js';
if (url) await stat(new URL(sdkFile, root));

const sourcePage = 'src/index.html';
const workerFile = 'src/offline-worker.js';
const cloudAssets = new Map([
  ['/vendor/montrack-config.js', [null, 'text/javascript']],
  ['/vendor/supabase-browser.js', [sdkFile, 'text/javascript']],
  ['/offline-worker.js', [workerFile, 'text/javascript']]
]);

// The portable build keeps native modules and serves a fixed set of assets.
const assets = new Map([
  ['/index.html', [sourcePage, 'text/html']],
  ['/assets/montrack-icon.png', ['assets/montrack-icon.png', 'image/png']],
  ['/assets/montrack-favicon.png', ['assets/montrack-favicon.png', 'image/png']],
  ['/src/styles.css', ['src/styles.css', 'text/css']],
  ['/src/app.mjs', ['src/app.mjs', 'text/javascript']],
  ['/src/ledger.mjs', ['src/ledger.mjs', 'text/javascript']],
  ['/src/cloud-ledger.mjs', ['src/cloud-ledger.mjs', 'text/javascript']],
  ['/src/offline-ledger.mjs', ['src/offline-ledger.mjs', 'text/javascript']],
  ['/src/sound.mjs', ['src/sound.mjs', 'text/javascript']],
  ['/src/reports.mjs', ['src/reports.mjs', 'text/javascript']],
  ['/vendor/report-pdf.js', ['node_modules/jspdf/dist/jspdf.umd.min.js', 'text/javascript']],
  ['/vendor/report-pdf-table.js', ['node_modules/jspdf-autotable/dist/jspdf.plugin.autotable.min.js', 'text/javascript']],
  ['/vendor/report-excel.js', ['node_modules/exceljs/dist/exceljs.min.js', 'text/javascript']],
  ['/vendor/report-font.ttf', ['node_modules/@expo-google-fonts/noto-sans/400Regular/NotoSans_400Regular.ttf', 'font/ttf']],
  ['/vendor/report-font-license.txt', ['node_modules/@expo-google-fonts/noto-sans/LICENSE_FONT', 'text/plain']]
]);
const wallpaperFile = 'assets/montrack-wallpaper.png';
let hasWallpaper = true;
try {
  await stat(new URL(wallpaperFile, root));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
  hasWallpaper = false;
}

if (url) for (const [path, asset] of cloudAssets) assets.set(path, asset);
if (hasWallpaper) assets.set('/' + wallpaperFile, [wallpaperFile, 'image/png']);

async function assetBody(file, readAsset = assetBody) {
  if (file === workerFile) {
    const worker = await readFile(new URL(workerFile, root), 'utf8');
    const shell = [...assets].filter(([path]) => path !== '/offline-worker.js' && !path.startsWith('/vendor/report-'));
    const contents = await Promise.all(shell.map(([, [source]]) => readAsset(source)));
    const hash = createHash('sha256').update(worker);
    for (const content of contents) hash.update(content);
    return `const shellVersion = '${hash.digest('hex').slice(0, 20)}';\n` +
      `const shellFiles = ${JSON.stringify(shell.map(([path]) => '.' + path))};\n` + worker;
  }
  if (file === null) {
    return 'globalThis.montrackConfig = ' + JSON.stringify({ url, publishableKey }) + ';';
  }
  if (file === sourcePage) {
    // The portable entry page is one level above the source modules.
    const page = (await readFile(new URL(file, root), 'utf8'))
      .replace('href="./styles.css"', 'href="./src/styles.css"')
      .replace('src="./app.mjs"', 'src="./src/app.mjs"')
      .replaceAll('href="../assets/', 'href="./assets/');
    if (!url) return page;
    return page.replace('</head>', [
      '  <script src="./vendor/montrack-config.js"></script>',
      '  <script src="./vendor/supabase-browser.js"></script>',
      '</head>'
    ].join('\n'));
  }
  return readFile(new URL(file, root));
}

async function build() {
  const output = new URL('dist-portable/', root);
  const bodies = new Map();
  function readAsset(file) {
    if (!bodies.has(file)) bodies.set(file, assetBody(file, readAsset));
    return bodies.get(file);
  }
  // Read each source once and finish validation before writing the output.
  await Promise.all([...assets.values()].map(([file]) => readAsset(file)));
  await mkdir(output, { recursive: true });
  for (const [path, [file]] of assets) {
    const destination = new URL(path.slice(1), output);
    await mkdir(new URL('.', destination), { recursive: true });
    await writeFile(destination, await readAsset(file));
  }
  // Clear known generated files when their inputs are disabled or removed.
  if (!url) for (const path of cloudAssets.keys()) await rm(new URL(path.slice(1), output), { force: true });
  if (!hasWallpaper) await rm(new URL(wallpaperFile, output), { force: true });
  console.log('Built MonTrack in dist-portable/.');
}

const host = '127.0.0.1';
const port = 4173;
const originHost = host + ':' + port;
const server = createServer(async (request, response) => {
  // Serve only the app assets, including only the two browser-facing settings.
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  if (request.headers.host !== originHost) {
    response.writeHead(403).end();
    return;
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }

  const path = request.url.split('?')[0];
  const asset = assets.get(path === '/' ? '/index.html' : path);
  if (!asset) {
    response.writeHead(404).end();
    return;
  }

  const [file, type] = asset;
  try {
    const body = await assetBody(file);
    response.writeHead(200, { 'Content-Type': type.startsWith('text/') ? type + '; charset=utf-8' : type });
    response.end(body);
  } catch {
    response.writeHead(500).end('Could not read the MonTrack asset.');
  }
});

if (process.argv.includes('--build')) {
  await build();
} else {
  server.listen(port, host, () => {
    console.log('MonTrack ' + (url ? 'cloud sign-in' : 'demo') + ': http://' + originHost);
  });
}
