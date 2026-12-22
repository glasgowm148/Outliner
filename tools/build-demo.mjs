// Copy a strict allowlist. The production client and server are never modified.
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';

const out = resolve('.tmp/demo');
await mkdir(out, { recursive: true });
for (const file of ['app.js', 'sync.js', 'styles.css', 'markdown.js', 'outline.js']) {
  await copyFile('public/' + file, join(out, file));
}
await copyFile('public/storage.js', join(out, 'model.js'));
for (const file of ['storage.js', 'notes.js', 'demo.css', 'conflict.html']) {
  await copyFile('demo/' + file, join(out, file));
}
for (const file of ['conflict.png', 'resolve.webm']) {
  await copyFile('docs/assets/' + file, join(out, file));
}
const original = await readFile('public/index.html', 'utf8');
const policy = "default-src 'none'; connect-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'";
const page = original
  .replace('<head>', '<head>\n  <meta http-equiv="Content-Security-Policy" content="' + policy + '">')
  .replace('href="/styles.css"', 'href="./styles.css"')
  .replace('src="/app.js"', 'src="./app.js"')
  .replace('<title>Outliner</title>', '<title>Try Outliner</title>\n  <link rel="stylesheet" href="./demo.css">')
  .replace('<body>', `<body>
  <nav aria-label="Demo" class="demo-nav">
    <div class="demo-primary">
      <strong><svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true"><rect width="28" height="28" rx="7" fill="#f7eee0"/><path d="M7 7h14M12 14h9M12 21h9M7 12v9" stroke="#205844" stroke-width="2" stroke-linecap="round"/></svg> Outliner</strong>
      <span class="demo-label">Try the editor</span>
      <a href="conflict.html">Try a conflict</a>
      <a href="https://github.com/glasgowm148/Outliner">GitHub ↗</a>
    </div>
    <div class="demo-help">
      <span>Double-click a row or choose <b>Edit</b> in its menu. Select a row and press <kbd>Tab</kbd> to indent.</span>
      <span>Edits reset on reload.</span>
    </div>
  </nav>`);
if (!page.includes('src="./app.js"') || !page.includes('class="demo-nav"') || !page.includes(policy)) {
  throw new Error('The editor template changed. Check the demo layout before publishing.');
}
await writeFile(join(out, 'index.html'), page);
await writeFile(join(out, '.nojekyll'), '');
console.log('Static demo ready in .tmp/demo');
