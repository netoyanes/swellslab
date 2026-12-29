const { chromium } = require('playwright'); const fs = require('fs');
(async () => {
  const { marked } = await import('/tmp/claude-0/s/353053374392/scratchpad/md/node_modules/marked/lib/marked.esm.js');
  let cuerpo = marked.parse(fs.readFileSync('../CONEXION-HOY.md', 'utf8'), { gfm: true });
  cuerpo = cuerpo.replace(/<input[^>]*type="checkbox"[^>]*>/g, m => m.includes('checked') ? '<span class="c h">✓</span>' : '<span class="c"></span>');
  const f = '../../supabase/functions/agentes/diseno/fuentes/';
  const html = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:Serif;src:url(${f}InstrumentSerif-Regular.ttf)}@font-face{font-family:Geist;src:url(${f}Geist-Regular.ttf)}@font-face{font-family:Geist;src:url(${f}Geist-SemiBold.ttf);font-weight:600}@font-face{font-family:Mono;src:url(${f}DMMono-Medium.ttf)}
@page{size:Letter;margin:.6in .65in}*{box-sizing:border-box}html{background:#FBF8F2}body{margin:0;font-family:Geist;color:#0A1A1F;font-size:13.5px;line-height:1.5}
h1{font-family:Serif;font-weight:400;font-size:34px;line-height:1.05;margin:0 0 8px}h2{font-family:Serif;font-weight:400;font-size:21px;margin:22px 0 8px;padding-top:10px;border-top:2px solid #0F3B46;break-after:avoid}
p{margin:6px 0}strong{font-weight:600}code{font-family:Mono;font-size:11px;background:#DDEBE6;padding:1px 4px;border-radius:3px;word-break:break-all}
table{border-collapse:collapse;width:100%;margin:8px 0;font-size:12px;break-inside:avoid}th{text-align:left;font-family:Mono;font-weight:500;text-transform:uppercase;letter-spacing:.08em;font-size:9.5px;color:#56676C;border-bottom:1px solid #0A1A1F;padding:4px 6px}td{border-bottom:1px solid #E2DACB;padding:5px 6px;vertical-align:top}
ul,ol{margin:6px 0;padding-left:20px}li{margin:4px 0;break-inside:avoid}li:has(>.c){list-style:none;margin-left:-20px;padding-left:24px;position:relative}.c.h{background:#0F3B46!important;color:#FBF8F2;font-size:11px;line-height:13px;text-align:center}li:has(>.c.h){color:#56676C}.c{position:absolute;left:0;top:2px;width:15px;height:15px;border:1.5px solid #0F3B46;border-radius:3px;background:#fff}
blockquote{margin:6px 0;padding:8px 14px;background:#F4EFE6;border-left:3px solid #FF5B3A}blockquote p{margin:4px 0}hr{border:0;border-top:1px solid #E2DACB;margin:16px 0}
</style>${cuerpo}`;
  fs.writeFileSync('conexion.html', html);
  const b = await chromium.launch(); const p = await b.newPage();
  await p.goto('file://' + process.cwd() + '/conexion.html'); await p.evaluate(() => document.fonts.ready);
  await p.pdf({ path: '../Swells-Lab-conectar-hoy.pdf', format: 'Letter', printBackground: true, preferCSSPageSize: true });
  await p.setViewportSize({ width: 816, height: 1056 }); await p.screenshot({ path: '/tmp/claude-0/s/353053374392/scratchpad/conexion.png', fullPage: true });
  await b.close();
})();
