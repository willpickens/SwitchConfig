// SwitchConfig tests. No dependencies: run with `node tests/run.mjs`.
// `node tests/run.mjs --update` rewrites tests/expected/ from the fixtures (review the diff!).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const JS = HTML.split('<script>')[1].split('</script>')[0];
const UPDATE = process.argv.includes('--update');

function store() {
  const m = new Map();
  return {
    getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)),
    removeItem: k => m.delete(k), key: i => [...m.keys()][i] ?? null, get length() { return m.size },
  };
}
const el = () => ({ innerHTML: '', textContent: '', value: '', style: {}, disabled: false,
  classList: { toggle() {}, remove() {} }, querySelectorAll: () => [], click() {}, remove() {}, select() {} });

// Loads the app's script into a fake browser. Pass `local` to share localStorage between "tabs".
function app({ local = store(), project } = {}) {
  const ctx = {
    console, TextEncoder, Blob, URL, setTimeout: () => 0, clearTimeout() {},
    localStorage: local, sessionStorage: store(), alerts: [], confirms: [], answer: true, listeners: {},
    selected: false, copyWorks: false, navigator: {}, isSecureContext: false,
    getSelection: () => ({ selectAllChildren() { ctx.selected = true } }),
    alert: m => ctx.alerts.push(m), confirm: m => { ctx.confirms.push(m); return ctx.answer },
    addEventListener: (t, f) => { ctx.listeners[t] = f },
    FileReader: class { readAsText(f) { this.result = f.text; this.onload() } },
    document: { getElementById: () => el(), querySelector: () => null, addEventListener() {},
      createElement: () => el(), body: { appendChild() {} }, execCommand: () => ctx.copyWorks },
  };
  ctx.window = ctx;
  if (project) ctx.sessionStorage.setItem('sc.cur', project);
  vm.createContext(ctx);
  vm.runInContext(JS + `
;globalThis.T={get S(){return S},set S(v){S=v},gen,migrate,vEdit,vDel,setProf,check,zip,clean,shape,init,
 render,loadJ,openP,listP,pSet,cp,remap,get LASTK(){return LASTK}};`, ctx);
  return ctx;
}
const fresh = () => app(); // a new tab with an empty browser starts on a fresh project
const plain = x => JSON.parse(JSON.stringify(x)); // arrays from the sandbox don't deep-equal ours
const errs = c => plain(c.T.check().filter(x => x.lvl == 'err').map(x => x.m));
const warns = c => plain(c.T.check().filter(x => x.lvl == 'warn').map(x => x.m));
const vi = (c, id) => c.T.S.vlans.findIndex(v => v.id == id);

// Splits a config into { 'vlan database': [...], 'interface 0/1': [...], ... } (block bodies only).
function blocks(cfg) {
  const o = {}, L = cfg.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('!'));
  for (let i = 0; i < L.length; i++) {
    if (L[i] == 'vlan database' || /^interface 0\/\d+$/.test(L[i])) {
      const k = L[i], b = [];
      while (L[++i] != 'exit') b.push(L[i]);
      o[k] = b;
    }
  }
  return o;
}

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

// ---------- 1. Renumbering a VLAN ----------
test('renumbering a VLAN keeps its ports, trunks and routed interface', () => {
  const c = fresh(), S = c.T.S, w = S.sw[0];
  w.ports[4].vlan = 20;
  Object.assign(w.ports[10], { mode: 'trunk', vlan: 10, tag: [20, 21] });
  w.ifs.push({ vlan: 20, ip: '10.20.0.2', mask: '255.255.255.0' });
  c.T.vEdit(vi(c, 20), 'id', '25');
  assert.equal(w.ports[4].vlan, 25);
  assert.deepEqual(w.ports[10].tag, [25, 21]);
  assert.equal(w.ifs[0].vlan, 25);
  assert.ok(S.vlans.some(v => v.id == 25) && !S.vlans.some(v => v.id == 20));
  assert.match(c.T.gen(w), /interface 0\/5\n[^]*?vlan pvid 25/);
});

// ---------- 2. Invalid VLAN IDs ----------
test('duplicate and out-of-range VLAN IDs are rejected', () => {
  const c = fresh(), before = JSON.stringify(c.T.S.vlans);
  for (const bad of ['21', '1', '0', '4094', '', 'abc', '2.5']) c.T.vEdit(vi(c, 20), 'id', bad);
  assert.equal(JSON.stringify(c.T.S.vlans), before);
  assert.equal(c.alerts.length, 7);
  assert.match(c.alerts[0], /already exists/);
});

// ---------- 3. Presets ask first ----------
test('choosing a preset asks before replacing VLANs, and can be cancelled', () => {
  const c = fresh(), before = JSON.stringify(c.T.S.vlans);
  c.answer = false; c.T.setProf('Mgmt + Guest');
  assert.equal(JSON.stringify(c.T.S.vlans), before);
  assert.match(c.confirms[0], /VLANs 20, 21, 30 will be removed/);
  c.answer = true; c.T.setProf('Mgmt + Guest');
  assert.deepEqual(plain(c.T.S.vlans.map(v => v.id)), [10, 50, 99]);
});

test('deleting a VLAN that ports use asks first; the last VLAN can be deleted', () => {
  const c = fresh();
  c.answer = false; c.T.vDel(vi(c, 10));
  assert.ok(vi(c, 10) >= 0);
  assert.match(c.confirms[0], /used by 12 ports/);
  c.answer = true;
  while (c.T.S.vlans.length) c.T.vDel(0);
  assert.ok(c.T.S.sw[0].ports.every(p => p.vlan == 1));
  c.T.render(); c.T.gen(c.T.S.sw[0]);
});

// ---------- 5. Quotes and lengths ----------
test('quotes and line breaks never reach the CLI; long descriptions are cut and flagged', () => {
  const c = fresh(), w = c.T.S.sw[0];
  c.T.vEdit(vi(c, 10), 'name', 'Stage "A"');
  c.T.pSet(0, 'desc', 'Mic "1"\nleft', 1);
  w.ports[1].desc = 'x'.repeat(80);
  const g = c.T.gen(w);
  assert.match(g, /vlan name 10 "Stage 'A'"/);
  assert.match(g, /description "Mic '1' left"/);
  assert.match(g, new RegExp('description "' + 'x'.repeat(64) + '"\\n'));
  assert.ok(warns(c).some(m => /longer than 64 characters will be cut on 0\/2/.test(m)));
  // A file edited by hand still can't inject quotes.
  c.T.S.vlans[0].name = 'Bad"name'; w.name = 'SW"1';
  assert.doesNotMatch(c.T.gen(w), /"Bad"|"SW"1"/);
});

// ---------- 6. Reload no longer rewrites settings ----------
test('reloading keeps a 1/0/ prefix and a 192.168.0.1 OOB gateway', () => {
  const c = fresh();
  c.T.S.prefix = '1/0/'; c.T.S.sw[0].oob.gw = '192.168.0.1';
  c.T.S = JSON.parse(JSON.stringify(c.T.S)); c.T.migrate();
  c.T.S = JSON.parse(JSON.stringify(c.T.S)); c.T.migrate();
  assert.equal(c.T.S.prefix, '1/0/');
  assert.equal(c.T.S.sw[0].oob.gw, '192.168.0.1');
});
test('old unversioned files still get the one-time clean-up', () => {
  const c = fresh(), o = JSON.parse(JSON.stringify(c.T.S));
  delete o.ver; o.prefix = '1/0/'; o.sw[0].oob.gw = '192.168.0.1';
  c.T.S = o; c.T.migrate();
  assert.equal(c.T.S.prefix, '0/');
  assert.equal(c.T.S.sw[0].oob.gw, '0.0.0.0');
});

// ---------- 7. Template rules ----------
test('a clean default project has no errors', () => assert.deepEqual(errs(fresh()), []));
test('template rules are enforced', () => {
  const rule = (setup, re) => { const c = fresh(); setup(c.T.S); assert.ok(errs(c).some(m => re.test(m)), re + ' not raised: ' + errs(c)) };
  rule(S => { S.v1tpl = 'Avid S6L' }, /must be the only VLAN on the switch/);
  rule(S => { S.vlans[1].tpl = 'Avid S6L' }, /only works on VLAN 1/);
  rule(S => { S.v1tpl = 'DICENTIS Conference system' }, /DICENTIS template can’t be used on VLAN 1/);
  rule(S => { S.v1tpl = 'Audio Basalte Multiroom' }, /Basalte .* can’t be used on VLAN 1/);
  rule(S => { S.vlans[3].tpl = 'Poly StudioNet Modular Room' }, /Poly StudioNet dedicates the whole switch/);
  rule(S => { S.vlans[1].tpl = 'Allen & Heath gigaACEGX'; S.sw[0].ifs.push({ vlan: 20, ip: '10.0.20.1', mask: '255.255.255.0' }) }, /layer 2 only/);
  // Avid alone on VLAN 1 is fine.
  const c = fresh(); c.T.S.v1tpl = 'Avid S6L'; c.T.S.vlans = []; c.T.migrate();
  assert.deepEqual(errs(c), []);
});

// ---------- 8. Addresses ----------
test('bad, clashing and overlapping addresses are flagged', () => {
  const rule = (setup, re, lvl = 'err') => { const c = fresh(); setup(c.T.S);
    const got = c.T.check().filter(x => x.lvl == lvl).map(x => x.m); assert.ok(got.some(m => re.test(m)), re + ' not raised: ' + got) };
  rule(S => { S.sw[0].mgmt.ip = '192.168.1.300' }, /not a valid IP address/);
  rule(S => { S.sw[0].mgmt.mask = '255.0.255.0' }, /not a valid subnet mask/);
  rule(S => { S.sw[0].mgmt.ip = '192.168.1.0' }, /network or broadcast/);
  rule(S => { S.sw[0].mgmt.ip = '192.168.1.255' }, /network or broadcast/);
  rule(S => { S.sw[0].ifs.push({ vlan: 20, ip: '192.168.1.9', mask: '255.255.0.0' }) }, /overlapping subnets/);
  rule(S => { S.sw[0].oob.gw = '10.0.0.1' }, /outside the OOB subnet/, 'warn');
  const c = fresh(); c.T.S.sw.push(JSON.parse(JSON.stringify(c.T.S.sw[0]))); c.T.S.sw[1].name = 'AV-SW2';
  assert.ok(errs(c).some(m => /192\.168\.1\.2 is used more than once/.test(m)));
  // Export asks before writing a config with errors.
  c.answer = false; c.copyWorks = true; const btn = { textContent: 'Copy' }; c.T.cp(btn);
  assert.equal(btn.textContent, 'Copy'); assert.match(c.confirms.at(-1), /Export anyway/);
});

// ---------- 10. Import never corrupts the open project ----------
test('a bad import leaves the current project untouched', () => {
  const c = fresh(), before = JSON.stringify(c.T.S);
  for (const text of ['not json', '{"vlans":[]}', '[]', 'null', '{"vlans":[],"sw":[{"ports":5}]}']) {
    c.T.loadJ({ files: [{ name: 'x.json', text }], value: '' });
    assert.equal(JSON.stringify(c.T.S), before, text);
  }
  assert.equal(c.alerts.length, 5);
  assert.match(c.alerts[0], /not valid JSON.*not changed/s);
});
test('a good import opens as a new project and keeps the old one', () => {
  const c = fresh(); c.T.render(); const oldId = c.T.S.id;
  const file = JSON.parse(JSON.stringify(c.T.S)); file.name = 'Theatre'; file.vlans[0].name = 'Imported';
  c.T.loadJ({ files: [{ name: 'theatre.json', text: JSON.stringify(file) }], value: '' });
  assert.notEqual(c.T.S.id, oldId);
  assert.equal(c.T.S.name, 'Theatre');
  assert.deepEqual(plain(c.T.listP().map(p => p.name).sort()), ['Theatre', 'Untitled project']);
});

// ---------- 11. Projects and tabs ----------
test('two tabs stay in sync and never write back stale data', () => {
  const local = store(), a = app({ local }); a.T.render();
  const id = a.T.S.id, b = app({ local, project: id });
  assert.equal(b.T.S.id, id);
  b.T.vEdit(vi(b, 10), 'name', 'From B'); // B saves
  const saved = local.getItem('sc.p.' + id);
  a.listeners.storage({ key: 'sc.p.' + id, newValue: saved }); // browser tells A
  assert.equal(a.T.S.vlans[0].name, 'From B');
  a.T.S.cur = 0; a.T.render();
  assert.equal(local.getItem('sc.p.' + id), saved, 'A re-saved after syncing');
  a.T.vEdit(vi(a, 20), 'name', 'From A');
  assert.match(local.getItem('sc.p.' + id), /From B[^]*From A/);
});
test('separate projects are stored separately', () => {
  const local = store(), a = app({ local }); a.T.render();
  const b = app({ local }); b.T.S = b.T.init(); b.T.migrate(); b.T.S.name = 'Other'; b.T.render();
  assert.equal(a.T.listP().length, 2);
  assert.notEqual(a.T.S.id, b.T.S.id);
});
test('the old single-project storage is picked up', () => {
  const local = store(), c = fresh(); const old = JSON.parse(JSON.stringify(c.T.S)); delete old.id; delete old.ver; delete old.name;
  local.setItem('m4250', JSON.stringify(old));
  const d = app({ local }); d.T.render();
  assert.equal(d.T.S.name, 'My M4250 project');
  assert.equal(d.T.listP().length, 1);
});

// ---------- 12. ZIP of all switches ----------
test('the all-switches download is a valid ZIP with every config', async () => {
  let unzip = true; try { execFileSync('unzip', ['-v'], { stdio: 'ignore' }) } catch { unzip = false }
  if (!unzip) return 'skipped: unzip not installed';
  const c = fresh(), files = [{ name: 'A-startup-config.cfg', data: c.T.gen(c.T.S.sw[0]) }, { name: 'B-startup-config.cfg', data: 'second ✓\n' }];
  const f = path.join(os.tmpdir(), 'switchconfig-test-' + process.pid + '.zip');
  fs.writeFileSync(f, Buffer.from(await c.T.zip(files).arrayBuffer()));
  try {
    execFileSync('unzip', ['-tq', f]);
    for (const x of files) assert.equal(execFileSync('unzip', ['-p', f, x.name], { encoding: 'utf8' }), x.data);
  } finally { fs.rmSync(f) }
});

// ---------- 13. Copy feedback ----------
test('copy reports success, or selects the text when the browser blocks it', () => {
  const c = fresh(), btn = { textContent: 'Copy' };
  c.copyWorks = true; c.T.cp(btn); assert.equal(btn.textContent, 'Copied ✓');
  const btn2 = { textContent: 'Copy' };
  c.copyWorks = false; c.T.cp(btn2); assert.match(btn2.textContent, /blocked/); assert.ok(c.selected);
});

// ---------- 15. Generated configs ----------
test('port and VLAN lines match a real M4250 AV UI config', () => {
  const c = app(); c.T.S = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/avb-reference.json'), 'utf8')); c.T.migrate();
  const ref = blocks(fs.readFileSync(path.join(ROOT, 'tests/reference/m4250-26g4f-avb.cfg'), 'utf8'));
  const gen = blocks(c.T.gen(c.T.S.sw[0]));
  // Lines SwitchConfig adds on purpose, or that only restate a switch default.
  const extra = l => l == 'service-policy in POLICY_AV' || l.startsWith('description ') || l == 'mrp leavetime 500' || l == 'vlan participation auto 1';
  for (const k of Object.keys(ref)) assert.deepEqual(gen[k].filter(l => !extra(l)), ref[k], k);
  assert.equal(Object.keys(ref).length, 31);
});
for (const f of fs.readdirSync(path.join(ROOT, 'tests/fixtures')).filter(f => f.endsWith('.json'))) {
  test('snapshot: ' + f, () => {
    const c = app(); c.T.S = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures', f), 'utf8')); c.T.migrate();
    c.T.S.sw.forEach(w => {
      const out = path.join(ROOT, 'tests/expected', f.replace(/\.json$/, '') + '__' + w.name + '.cfg'), g = c.T.gen(w) + '\n';
      if (UPDATE) fs.writeFileSync(out, g);
      else assert.equal(g, fs.readFileSync(out, 'utf8'), 'config changed: run with --update and review the diff');
    });
  });
}

let failed = 0;
for (const t of tests) {
  try { const r = await t.fn(); console.log((r ? '- ' : '✓ ') + t.name + (r ? ' (' + r + ')' : '')) }
  catch (e) { failed++; console.log('✗ ' + t.name + '\n    ' + String(e.message).split('\n').join('\n    ')) }
}
console.log(`\n${tests.length - failed}/${tests.length} passed`);
process.exit(failed ? 1 : 0);
