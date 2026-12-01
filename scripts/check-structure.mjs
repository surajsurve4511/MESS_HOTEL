/** Read-only module-boundary and relocation verification; Codex, 2026-10-02. */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const root = process.cwd();
const require = createRequire(path.join(root, 'apps/workspace/package.json'));
const ts = require('typescript');
const failures = [];
const extensions = ['', '.ts', '.tsx', '.js', '.mjs', '.json', '.css', '/index.ts', '/index.tsx', '/index.js'];
const roots = ['apps/api/src', 'apps/api/scripts', 'apps/workspace/src', 'apps/admin/src', 'apps/website/app', 'apps/website/lib', 'packages', 'scripts'];

/** Enumerate source without dependency/build/private directories. */
function sources(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) return ['node_modules', 'generated', 'dist', '.next'].includes(entry.name) ? [] : sources(file);
    return /\.(?:tsx?|jsx?|mjs|cjs)$/.test(file) ? [file] : [];
  });
}

/** Resolve a relative source import or app alias without executing its module. */
function targetFor(file, specifier) {
  if (specifier.startsWith('.')) return path.resolve(path.dirname(file), specifier);
  if (specifier.startsWith('@/')) {
    const app = file.split(path.sep).slice(0, 2).join(path.sep);
    return path.resolve(app, app === 'apps/website' ? '' : 'src', specifier.slice(2));
  }
  return null;
}

/** Check local imports and prohibit browser/API or package/app coupling. */
function checkImport(file, specifier) {
  const target = targetFor(file, specifier);
  if (!target) return;
  const resolved = extensions.map(extension => target + extension).find(candidate => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
  if (!resolved) failures.push(`${file}: unresolved ${specifier}`);
  if (file.startsWith('packages/') && target.startsWith(path.join(root, 'apps') + path.sep)) failures.push(`${file}: package imports application ${specifier}`);
  if (/^apps\/(workspace|admin|website)\//.test(file) && target.startsWith(path.join(root, 'apps/api') + path.sep)) failures.push(`${file}: browser imports server ${specifier}`);
}

let checked = 0;
for (const file of roots.flatMap(sources)) {
  const source = fs.readFileSync(file, 'utf8');
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  function visit(node) {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) checkImport(file, node.moduleSpecifier.text);
    if (ts.isCallExpression(node) && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) {
      const name = node.expression.getText(ast);
      if (['import', 'require', 'vi.mock', 'vi.doMock', 'vi.unmock'].includes(name)) checkImport(file, node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  checked++;
}
for (const name of ['apps/api', 'apps/workspace', 'apps/admin', 'apps/website', 'packages/contracts', 'packages/ui', 'packages/product-catalogue']) {
  if (!fs.existsSync(path.join(name, 'package.json'))) failures.push(`Missing workspace: ${name}`);
}
if (failures.length) { console.error(failures.join('\n')); process.exitCode = 1; }
else console.log(`Structure check passed: ${checked} source files; local imports and browser/package boundaries resolve.`);
