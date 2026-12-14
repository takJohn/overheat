// Build an offline, single-file edition with the same game and audio as the website.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { extname } from 'node:path';

const media = {};
const types = { '.png': 'image/png', '.jpg': 'image/jpeg', '.m4a': 'audio/mp4' };
for (const file of readdirSync('public', { recursive: true })) {
  const mime = types[extname(file)];
  if (!mime || file === 'og-preview.png' || file === 'og-preview.jpg') continue;
  media['/' + file.replaceAll('\\', '/')] =
    'data:' + mime + ';base64,' + readFileSync('public/' + file).toString('base64');
}
const bundle = await build({
  entryPoints: ['src/main.js'], bundle: true, minify: true, write: false,
  define: { 'import.meta.env.BASE_URL': '"./"' },
  plugins: [{
    name: 'inline-media',
    setup(builder) {
      builder.onLoad({ filter: /[\\/](audio|sprites)\.js$/ }, ({ path }) => {
        const source = readFileSync(path, 'utf8');
        const contents = source.replace(/function loadImage\(src\) \{/, '$&\n  src = offlineMedia[src] ?? src;')
          .replace('_resolveUrl(url) {', '$&\n    if (offlineMedia[url]) return offlineMedia[url];');
        if (contents === source) throw new Error('Media loader changed in ' + path);
        return { contents };
      });
    },
  }],
});
const html = readFileSync('index.html', 'utf8')
  .replace('./favicon.png', media['/favicon.png'])
  .replace('./apple-touch-icon.png', media['/apple-touch-icon.png'])
  .replace('<script type="module" src="/src/main.js"></script>', () =>
    '<script>const offlineMedia=' + JSON.stringify(media) + ';' + bundle.outputFiles[0].text + '</script>');
if (!html.includes('const offlineMedia=')) throw new Error('Game entry point missing');
mkdirSync('dist', { recursive: true });
writeFileSync('dist/OVERHEAT.html', html);
