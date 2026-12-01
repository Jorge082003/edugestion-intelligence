import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const output = path.join(root, 'site');
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const file of ['index.html', 'styles.css', 'auth.css', 'app.js', 'remote.js']) await cp(path.join(root, file), path.join(output, file));
const apiUrl = (process.env.EDUGESTION_API_URL || '').trim().replace(/\/$/, '');
await writeFile(path.join(output, 'config.js'), `window.EDUGESTION_API_URL = ${JSON.stringify(apiUrl)};\n`, 'utf8');
console.log(`Sitio listo en site/ (${apiUrl ? 'API configurada' : 'modo demostración'})`);
