// 公開物（dist/）を作る。src/app.jsx と src/solo-ui.jsx を esbuild でコンパイルし、
// 静的ファイルをコピーして、index.template.html の {{ファイル名}} を内容ハッシュ（キャッシュ対策）に置き換える。
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { transformSync, buildSync } = require('esbuild');
const root = path.resolve(__dirname, '..'), out = path.join(root, 'dist');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

// 1) アプリ本体（JSX → JS。React は index.html で読み込むグローバルを使う）
const app = transformSync(fs.readFileSync(path.join(root, 'src/app.jsx'), 'utf8'), {
  loader: 'jsx', jsx: 'transform', jsxFactory: 'React.createElement', jsxFragment: 'React.Fragment',
  charset: 'utf8', legalComments: 'none', minifyWhitespace: true,
}).code;
fs.writeFileSync(path.join(out, 'app.js'), app);

// 2) ソロ用の表示部品（結果画面・あそびかた）
buildSync({
  entryPoints: [path.join(root, 'src/solo-ui.jsx')], bundle: true, outfile: path.join(out, 'solo-ui.js'),
  format: 'iife', target: 'es2019', jsx: 'transform', jsxFactory: 'React.createElement', jsxFragment: 'React.Fragment',
  loader: { '.json': 'json' }, charset: 'utf8', legalComments: 'none', minifyWhitespace: true,
});

// 3) 静的ファイル
const copy = (f) => { const t = path.join(out, f); fs.mkdirSync(path.dirname(t), { recursive: true }); fs.copyFileSync(path.join(root, f), t); };
['config.js', 'assets.js', 'game-audio.js', 'styles.css', 'manifest.webmanifest', 'src/ranking-client.js'].forEach((f) => copy(f));
fs.renameSync(path.join(out, 'src/ranking-client.js'), path.join(out, 'ranking-client.js')); fs.rmdirSync(path.join(out, 'src'));
for (const d of ['ui-next', 'fonts', 'img']) fs.cpSync(path.join(root, d), path.join(out, d), { recursive: true });
fs.writeFileSync(path.join(out, '.nojekyll'), '');

// 4) index.html
const hash = (f) => crypto.createHash('sha256').update(fs.readFileSync(path.join(out, f))).digest('hex').slice(0, 12);
const html = fs.readFileSync(path.join(root, 'index.template.html'), 'utf8').replace(/\{\{([^}]+)\}\}/g, (_, f) => hash(f));
if (/\{\{/.test(html)) throw new Error('unresolved placeholder');
fs.writeFileSync(path.join(out, 'index.html'), html);
console.log('built dist/:', fs.readdirSync(out).join(' '));
