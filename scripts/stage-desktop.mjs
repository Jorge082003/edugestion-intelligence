import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const project = path.join(root, 'desktop-package');
await rm(project, { recursive: true, force: true });
await mkdir(path.join(project, 'app'), { recursive: true });
for (const file of ['index.html', 'styles.css', 'auth.css', 'app.js', 'remote.js', 'config.js']) {
  await cp(path.join(root, 'site', file), path.join(project, 'app', file));
}
await cp(path.join(root, 'desktop', 'main.cjs'), path.join(project, 'main.cjs'));
await cp(path.join(root, 'desktop', 'preload.cjs'), path.join(project, 'preload.cjs'));
await writeFile(path.join(project, 'package.json'), JSON.stringify({
  name: 'edugestion-desktop',
  version: '0.1.0',
  description: 'EduGestión Intelligence para escritorio',
  main: 'main.cjs',
  build: {
    appId: 'co.edugestion.intelligence',
    electronVersion: '42.11.14',
    productName: 'EduGestión Intelligence',
    asar: true,
    files: ['app/**/*', 'main.cjs', 'preload.cjs', 'package.json'],
    directories: { output: process.env.EDUGESTION_INSTALLER_OUTPUT || '../release-artifacts' },
    win: { target: ['nsis'], artifactName: 'EduGestion-Setup-${version}-${arch}.${ext}' },
    nsis: { oneClick: false, allowToChangeInstallationDirectory: true, createDesktopShortcut: true, createStartMenuShortcut: true, shortcutName: 'EduGestión Intelligence', deleteAppDataOnUninstall: false }
  }
}, null, 2), 'utf8');
if (process.env.EDUGESTION_ELECTRON_DIST) {
  const manifestPath = path.join(project, 'package.json');
  const manifest = JSON.parse(await (await import('node:fs/promises')).readFile(manifestPath, 'utf8'));
  manifest.build.electronDist = process.env.EDUGESTION_ELECTRON_DIST;
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
}
console.log('Aplicación de escritorio aislada preparada en desktop-package/.');
