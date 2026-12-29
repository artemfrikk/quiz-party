import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from './src/app.js';
import { getLanAddresses } from './src/network.js';
import fs from 'node:fs';
import { applyUpdate, checkForUpdate, cleanupLeftovers, downloadUpdate } from './src/updater.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT) || 3737;
const hostUrl = `http://localhost:${port}/host/`;

// Открыть пульт в браузере по умолчанию (Windows, macOS, Linux)
function openBrowser(url) {
  const [cmd, args] =
    process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url]]
    : process.platform === 'darwin' ? ['open', [url]]
    : ['xdg-open', [url]];
  try {
    const browser = spawn(cmd, args, { stdio: 'ignore', detached: true, windowsVerbatimArguments: process.platform === 'win32' });
    browser.on('error', () => {});
    browser.unref();
  } catch { /* браузер можно открыть вручную */ }
}
const firstLaunch = process.argv.includes('--open');
const reopenFile = path.join(here, 'data', 'open-after-update');
const shouldOpen = firstLaunch || fs.existsSync(reopenFile);

const pkg = JSON.parse(fs.readFileSync(path.join(here, 'package.json'), 'utf8'));
// Код 42 — сигнал start.bat/start.command запустить сервер заново (уже с новой версией)
// В папке с кодом (есть .git) не обновляемся: это заменило бы node_modules без пакетов для разработки
const isDevCheckout = fs.existsSync(path.join(here, '.git'));
const update = pkg.updateRepo && !isDevCheckout ? {
  current: pkg.version,
  automatic: firstLaunch,
  check: () => checkForUpdate({ repo: pkg.updateRepo, current: pkg.version }),
  download: (info, dir) => downloadUpdate(info, dir),
  apply: (zip) => applyUpdate(here, zip),
  restart: (automatic = false) => {
    if (automatic) fs.writeFileSync(reopenFile, '1');
    console.log('\nОбновление установлено, перезапускаю…\n'); process.exit(42);
  },
} : null;

try {
  const srv = await createServer({ quizzesDir: path.join(here, 'quizzes'), dataDir: path.join(here, 'data'), port, update });
  console.log(`\nКвиз запущен! Версия ${pkg.version}`);
  console.log(`  Пульт ведущего:   ${srv.url}/host/`);
  console.log(`  Редактор квизов:  ${srv.url}/editor/`);
  for (const a of getLanAddresses()) console.log(`  Для телефонов (${a.name}): http://${a.address}:${srv.port}/play/`);
  console.log('\nНе закрывайте это окно во время игры.\n');
  // Только экземпляр, занявший порт, может очищать папки обновлений.
  try { cleanupLeftovers(here); } catch { /* удалим при следующем запуске */ }
  if (fs.existsSync(reopenFile)) fs.unlinkSync(reopenFile);
  if (update?.automatic) {
    console.log('Проверяю обновления…');
    await srv.startupUpdate;
  }
  if (shouldOpen) openBrowser(hostUrl);
} catch (e) {
  if (e.code === 'EADDRINUSE') {
    console.error(`Порт ${port} занят — скорее всего, квиз уже запущен в другом окне. Открываю пульт.`);
    if (shouldOpen) openBrowser(hostUrl);
  } else console.error(e);
  process.exitCode = 1;
}
