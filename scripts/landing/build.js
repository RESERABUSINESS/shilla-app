// Builds landing/index.html from landing/src.html.
//
// Headlines are set in Thmanyah Sans, but its license forbids hosting the font
// files, so <tt w="Black|Bold">text</tt> is shaped here with HarfBuzz and
// replaced by vector outlines. The font files stay local (see CLAUDE.md);
// run this on a machine that has them in assets/fonts/thmanyah/:
//   node scripts/landing/build.js
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '../..');
const { FINAL } = require('../brand/icon.js');

const env = Object.fromEntries(
  fs.readFileSync(path.join(root, '.env'), 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
);

(async () => {
  const hb = await require('harfbuzzjs');
  const fonts = {};
  const font = (w) => {
    if (!fonts[w]) {
      const file = path.join(root, `assets/fonts/thmanyah/thmanyahsans-${w}.otf`);
      if (!fs.existsSync(file)) throw new Error(`Missing ${file}: the Thmanyah files are needed to build the landing page`);
      fonts[w] = hb.createFont(hb.createFace(hb.createBlob(fs.readFileSync(file)), 0));
    }
    return fonts[w];
  };
  const outline = (text, w, cls) => {
    const f = font(w);
    const buf = hb.createBuffer();
    buf.addText(text);
    buf.guessSegmentProperties();
    hb.shape(f, buf);
    let x = 0;
    let d = '';
    for (const g of buf.json()) {
      const p = f.glyphToPath(g.g);
      if (p) d += `<path transform="translate(${x + g.dx} ${g.dy})" d="${p}"/>`;
      x += g.ax;
    }
    buf.destroy();
    const label = text.replace(/"/g, '&quot;');
    return `<svg class="tt${cls ? ' ' + cls : ''}" style="--w:${(x / 1000).toFixed(3)}" viewBox="0 -980 ${x} 1330" role="img" aria-label="${label}"><g fill="currentColor" transform="scale(1,-1)">${d}</g></svg>`;
  };

  let html = fs.readFileSync(path.join(root, 'landing/src.html'), 'utf8');
  html = html.replace(/<tt w="(\w+)"(?: class="([^"]*)")?>([^<]+)<\/tt>/g, (_, w, cls, text) => outline(text, w, cls));
  const icon = FINAL({ mode: 'fg', scale: 1 }).replace('<svg ', '<svg class="s" aria-hidden="true" ');
  const favicon = 'data:image/png;base64,' + fs.readFileSync(path.join(root, 'assets/images/favicon.png')).toString('base64');
  html = html
    .replace('{{ICON}}', icon)
    .replaceAll('{{FAVICON}}', favicon)
    .replace('{{SUPABASE_URL}}', env.EXPO_PUBLIC_SUPABASE_URL)
    .replace('{{SUPABASE_KEY}}', env.EXPO_PUBLIC_SUPABASE_ANON_KEY);
  if (/\{\{|<tt /.test(html)) throw new Error('Unreplaced placeholder in landing page');
  fs.writeFileSync(path.join(root, 'landing/index.html'), html);
  console.log(`landing/index.html: ${(html.length / 1024).toFixed(0)} KB`);
})();
