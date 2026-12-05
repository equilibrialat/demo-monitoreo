// Lista los paquetes que faltan en node_modules respecto de bun.lock.
// Emite, por stdout, una línea TSV por paquete descargable que falta:
//   <ruta-relativa-en-node_modules>\t<url-tarball>\t<integrity-sha512>
//
// Ignora los binarios opcionales por plataforma (esbuild/*, workerd, etc.):
// no tienen URL de tarball y no se instalan en linux-x64.
//
// Uso: node scripts/ts-check/list-missing.mjs > /tmp/missing.tsv
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const raw = fs.readFileSync(path.join(ROOT, 'bun.lock'), 'utf8');
// bun.lock es JSONC (admite comas finales): las quitamos antes de parsear.
const lock = JSON.parse(raw.replace(/,(\s*[}\]])/g, '$1'));

// La clave de cada paquete en bun.lock es una cadena "a/b/c" de nombres
// (cada nombre puede ser scoped, @x/y). a/b => node_modules/a/node_modules/b
function keyToPath(key) {
  const parts = key.split('/');
  const segs = [];
  for (let i = 0; i < parts.length; i++) {
    if (parts[i].startsWith('@')) { segs.push(parts[i] + '/' + parts[i + 1]); i++; }
    else segs.push(parts[i]);
  }
  return path.join('node_modules', segs.join('/node_modules/'));
}

let missing = 0;
for (const [key, val] of Object.entries(lock.packages)) {
  const url = val[1];
  const integrity = val[val.length - 1];
  if (typeof url !== 'string' || !url.startsWith('http')) continue; // opcional por plataforma
  const rel = keyToPath(key);
  if (fs.existsSync(path.join(ROOT, rel, 'package.json'))) continue; // ya presente
  const integ = typeof integrity === 'string' && integrity.startsWith('sha') ? integrity : '';
  process.stdout.write(`${rel}\t${url}\t${integ}\n`);
  missing++;
}
process.stderr.write(`faltan ${missing} paquetes descargables\n`);
