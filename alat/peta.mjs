// Menulis ulang peta kode (nama:baris) di docs/peta.md. Jalankan setelah mengubah kode: node alat/peta.mjs
import fs from 'fs';
import path from 'path';

const root = path.join(import.meta.dirname, '..');
const names = {
    '.rs': /^\s*(?:pub(?:\(super\))? )?(?:unsafe )?(?:fn|struct|enum|const|static|mod) (\w+)/,
    '.js': /^(?:async )?function (\w+)|^(?:const|let) (\w+)/
};
const outline = (file) => {
    const lines = fs.readFileSync(path.join(root, file), 'utf8').split('\n');
    const stop = lines.findIndex((line) => line.startsWith('#[cfg(test)]'));
    const body = stop < 0 ? lines : lines.slice(0, stop);
    const found = body.flatMap((line, i) => { const match = line.match(names[path.extname(file)]); return match ? [`${match[1] || match[2]}:${i + 1}`] : []; });
    return `- **${file}** (${lines.length}): ${found.join(' ') || 'satu blok, tanpa fungsi global'}`;
};
const list = (dir) => fs.readdirSync(path.join(root, dir)).filter((name) => /\.(rs|js)$/.test(name)).map((name) => outline(`${dir}/${name}`));
const css = fs.readFileSync(path.join(root, 'ui/style.css'), 'utf8').split('\n').flatMap((line, i) => { const match = line.match(/^\/\* ([^-*].{2,60}?)\s*(?:\*\/|$)/); return match ? [`${match[1].trim()}:${i + 1}`] : []; });
const map = ['### Rust', ...list('src'), '', '### UI', ...list('ui'), `- **ui/style.css**, bagian: ${css.join('; ')}`].join('\n');

const text = `# Peta kode (nama:baris)\n\nDitulis alat/peta.mjs, jangan diubah tangan. Jangan dibaca semua: cari berkasnya, misalnya \`grep "ui/tools.js" docs/peta.md\`.\n\n${map}\n`;
fs.writeFileSync(path.join(root, 'docs/peta.md'), text);
console.log(`Peta ditulis: ${text.length} huruf.`);
