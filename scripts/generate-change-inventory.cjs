const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const ts = require('../frontend/node_modules/typescript');

const base = '93033d4';
const head = 'e44d5bc';
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 10 * 1024 * 1024 });
const files = git('diff', '--name-only', base, head).trim().split(/\r?\n/)
  .filter(file => /^(backend|frontend)\/src\/.*\.tsx?$/.test(file) && !/\.spec\.ts$/.test(file));
const printer = ts.createPrinter({ removeComments: true });
function functions(source, file) {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true,
    file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const result = new Map();
  function visit(node, scope = []) {
    let name;
    if (ts.isClassDeclaration(node) && node.name) scope = [...scope, node.name.text];
    if ((ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) && node.name && node.body) name = node.name.getText(sf);
    if (ts.isVariableDeclaration(node) && node.initializer && (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))) name = node.name.getText(sf);
    if (name) {
      const key = [...scope, name].join('.');
      result.set(key, { code: printer.printNode(ts.EmitHint.Unspecified, node, sf).replace(/\s+/g, ' ').trim(), line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1 });
      scope = [...scope, name];
    }
    ts.forEachChild(node, child => visit(child, scope));
  }
  visit(sf);
  return result;
}
const rows = [];
for (const file of files) {
  let before = '';
  try { before = git('show', `${base}:${file}`); } catch { /* Added source. */ }
  let after = '';
  try { after = git('show', `${head}:${file}`); } catch { /* Removed source. */ }
  const oldFunctions = functions(before, file), newFunctions = functions(after, file);
  for (const [name, value] of newFunctions) {
    const old = oldFunctions.get(name);
    if (!old || old.code !== value.code) rows.push({ change: old ? 'แก้ไข' : 'เพิ่ม', file, name, line: value.line });
  }
  for (const [name, value] of oldFunctions) if (!newFunctions.has(name)) rows.push({ change: 'ลบ', file, name, line: value.line });
}
const counts = Object.fromEntries(['เพิ่ม', 'แก้ไข', 'ลบ'].map(change => [change, rows.filter(row => row.change === change).length]));
fs.mkdirSync('reports', { recursive: true });
fs.writeFileSync('reports/function-inventory.json', JSON.stringify({ base, head, rule: 'Named function declarations, class methods and named arrow/function variables in changed application TS/TSX; excludes constructors, anonymous callbacks, tests, tooling and config.', counts, rows }, null, 2) + '\n');
console.log(JSON.stringify({ base, head, counts, rows }, null, 2));
