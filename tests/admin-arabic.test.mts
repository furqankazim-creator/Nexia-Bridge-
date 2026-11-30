import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { arabicFor, setUiLanguage, tr } from '../src/i18n/tr.ts';
import { FIDELITY_STEPS, GENERIC_STEPS } from '../src/data/fidelityChecklists.ts';

const parser = createRequire(import.meta.url)('@babel/parser');
const root = new URL('../src/components/', import.meta.url);
const tsx = (folder: string) => fs.readdirSync(new URL(folder, root)).filter((f) => /\.tsx?$/.test(f) && f !== 'demoAdmin.ts').map((f) => folder + f);
const SCREENS = [...tsx('admin/'), ...tsx('supervisor/'), 'common/SupervisorFeedbackCard.tsx', 'common/ApprovedTemplates.tsx'];

/** Every English text an administrator or supervisor screen (or the admin server routes) can show. */
function texts(): string[] {
  const found: string[] = [];
  const walk = (n: any, visit: (n: any) => void) => {
    if (!n || typeof n.type !== 'string') return;
    visit(n);
    for (const [k, v] of Object.entries(n)) if (k !== 'loc') (Array.isArray(v) ? v : [v]).forEach((c: any) => walk(c, visit));
  };
  // what a value can be: a literal, a template (names and numbers stood in for), or either side of a choice
  const values = (n: any) => {
    if (n.type === 'StringLiteral') found.push(n.value);
    else if (n.type === 'TemplateLiteral') found.push(n.quasis.map((q: any) => q.value.cooked).join('7'));
    else if (n.type === 'ConditionalExpression') { values(n.consequent); values(n.alternate); }
  };
  for (const file of SCREENS) {
    const ast = parser.parse(fs.readFileSync(new URL(file, root), 'utf8'), { sourceType: 'module', plugins: ['typescript', 'jsx'] });
    walk(ast.program, (n) => {
      if (n.type === 'CallExpression' && n.callee.name === 'tr') values(n.arguments[0]);
      // texts kept in lists and handed to tr() later, or to a Chip, Field or Sheet
      if (n.type === 'JSXAttribute' && ['label', 'title', 'hint', 'sub', 'note', 'prompt', 'confirm'].includes(n.name.name) && n.value?.type === 'StringLiteral') found.push(n.value.value);
      if (n.type === 'VariableDeclarator' && /^(ROLE_LABEL|CENTER_TYPE_LABEL|ACTION_TITLE|COL_WORD|COLLECTION_LABEL|ACCESS_WORD|CASE_FILTER_LABELS|TYPE_LABEL|TYPE|KIND|LABEL|HEALTH_LABEL)$/.test(n.id.name) && n.init?.properties) n.init.properties.forEach((p: any) => values(p.value));
      if (n.type === 'VariableDeclarator' && n.id.name === 'COMPETENCIES') n.init.elements.forEach(values);
      if (n.type === 'VariableDeclarator' && /^(err|rangeErr)$/.test(n.id.name) && n.init) walk(n.init, (m) => { if (m.type === 'ConditionalExpression') { values(m.consequent); values(m.alternate); } });
    });
  }
  const server = fs.readFileSync(new URL('../server/admin.js', import.meta.url), 'utf8');
  for (const m of server.matchAll(/bad\(res, '([^']+)'/g)) if (!/must be (true or false|a list)/.test(m[1])) found.push(m[1]);
  return [...new Set(found.map((s) => s.trim()))].filter((s) => /[A-Za-z]{2}/.test(s));
}

// Built from parts that are each translated, or not words at all.
// (the last two templates only make sense with their real words, which the second test and the list cover)
const FINE = /^(SAR( \d+)?|7[\s·().:7-]*|IOA|· 7 7 from the current 7|No 7 (yet\.|in this portal yet\. Add the first one\.))$/;

test('every text of the administrator and supervisor screens has Arabic wording', () => {
  const missing = texts().filter((s) => !FINE.test(s) && arabicFor(s) === null);
  assert.deepEqual(missing, []);
});

test('names stay as written, and English is untouched', () => {
  setUiLanguage('en');
  assert.equal(tr('Add child'), 'Add child');
  setUiLanguage('ar');
  assert.equal(tr(' Add child'), ' إضافة طفل');
  assert.equal(tr('Lama Alharbi added.'), 'تمت إضافة Lama Alharbi.');
  assert.equal(tr('Lama Alharbi'), 'Lama Alharbi');
  assert.equal(tr('Role: Supervisor'), 'الدور: مشرف');
  for (const built of ['No Centre Admin yet.', 'No Supervisor yet.', 'No parents in this portal yet. Add the first one.', 'No staff in this portal yet. Add the first one.', '· 2 added from the current 20', '· 1 removed from the current 20', '• Lama: on track; 2 goals (Speech 80%)']) assert.notEqual(tr(built), built, built);
  setUiLanguage('en');
});

test('what the supervisor sees from lists and calculations has Arabic too', () => {
  const built = ['Needs review', 'Needs support', 'On track', 'At risk', 'Stalled', 'Mastered', 'Regressed', 'No data yet.', 'No session for 15 days.', '55% against a 80% criterion.', 'Scores falling: 70% → 60% → 50%.', 'Holding at 90% (criterion 80%).', 'Treatment integrity 60% is below 80%.', 'IOA 70% is below 80%.', 'Never observed.', 'No observation for 40 days (limit 30).', '2 note(s) waiting for review, the oldest 9 days.', 'waiting 3 days', 'This month', 'Waiting for review', 'Goal added and approved.', '3 goals approved.', 'Session signed off.', 'baseline', 'teaching', 'Team meeting', 'IEP review', '45 min', '1 h 40 min', '2 h', 'all disciplines', ...Object.values(FIDELITY_STEPS).flat(), ...GENERIC_STEPS];
  assert.deepEqual(built.filter((s) => arabicFor(s) === null), []);
});
