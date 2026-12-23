// Copies the Vite build output into the Android app assets so the WebView can
// serve it from a stable virtual origin.
import { cpSync, rmSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(webRoot, 'dist');
const assets = resolve(webRoot, '..', 'app', 'src', 'main', 'assets', 'www');

if (!existsSync(dist)) {
  console.error('dist/ not found. Run vite build first.');
  process.exit(1);
}

rmSync(assets, { recursive: true, force: true });
mkdirSync(dirname(assets), { recursive: true });
cpSync(dist, assets, { recursive: true });
console.log('Synced web assets to', assets);
