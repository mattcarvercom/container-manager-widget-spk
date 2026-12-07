'use strict';
// Checks that need no DSM: the config names what the script defines, and the logic behaves against sample Container Manager data.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const APP = path.join(__dirname, '..', 'recipe', 'spk', 'container-manager-widget', 'src', 'app');
const read = (f) => fs.readFileSync(path.join(APP, f), 'utf8');

function load() {
  const defs = {}, ctx = { Ext: { define: (n, c) => { defs[n] = c; }, apply: Object.assign, emptyFn() {} }, SYNO: { SDS: { _SystemTray: { Component: function () {} } } } };
  ctx.window = ctx; vm.createContext(ctx); vm.runInContext(read('container-widget.js'), ctx);
  return { CW: ctx.ContainerWidget, defs };
}
const c = (name, State, up_status = '') => ({ name, State, up_status });
const RUN = { Running: true }, EXIT = (code) => ({ Running: false, ExitCode: code });

test('the config registers a widget whose class the script defines, depending on the widget host', () => {
  const cfg = JSON.parse(read('config'))['container-widget.js'], { defs } = load();
  for (const id of Object.keys(cfg)) { assert.equal(cfg[id].type, 'widget'); assert.ok(defs[id], id + ' is defined'); assert.ok(cfg[id].depend.includes('SYNO.SDS._Widget.GridPanel')); }
  assert.equal(cfg['SYNO.SDS.ContainerWidget.Widget'].appInstance, 'SYNO.SDS.ContainerManager.Application');
});

test('classification: running, unhealthy, restarting, paused, crashed and stopped', () => {
  const { CW } = load(), k = (s) => CW.classify({ State: s });
  assert.equal(k({ Running: true }), 'running'); assert.equal(k({ Running: true, Health: { Status: 'healthy' } }), 'running');
  assert.equal(k({ Running: true, Health: { Status: 'starting' } }), 'running'); assert.equal(k({ Running: true, Health: { Status: 'unhealthy' } }), 'unhealthy');
  assert.equal(k({ Running: true, Restarting: true }), 'restarting'); assert.equal(k({ Running: true, Paused: true }), 'paused');
  assert.equal(k({ Running: false, ExitCode: 0 }), 'stopped'); assert.equal(k({ Running: false, ExitCode: 137 }), 'crashed'); assert.equal(k({ Running: false, Dead: true }), 'crashed');
  assert.equal(CW.classify(undefined), 'stopped', 'no data is never a throw');
});

test('summary: counts, attention first (bad before warn), busiest running ones by CPU', () => {
  const { CW } = load();
  const s = CW.summarize([c('a', RUN), c('b', RUN), c('db', { Running: true, Health: { Status: 'unhealthy' } }), c('old', EXIT(0)), c('dead', EXIT(1)), c('c', RUN)],
    [{ name: 'a', cpu: 0.2, memory: 1e8 }, { name: 'b', cpu: 5, memory: 2e8 }, { name: 'c', cpu: 5, memory: 3e8 }, { name: 'db', cpu: 50, memory: 9e8 }]);
  assert.equal(s.total, 6); assert.equal(s.running, 4); assert.equal(s.stopped, 1); assert.equal(s.problems, 2); assert.equal(s.tone, 'bad');
  assert.equal(JSON.stringify(s.attention.map((r) => r.name)), JSON.stringify(['db', 'dead', 'old']), 'bad ones first, then stopped');
  assert.equal(JSON.stringify(s.busiest.map((r) => r.name)), JSON.stringify(['c', 'b', 'a']), 'by CPU, then memory; unhealthy ones are in attention, not here');
  assert.equal(CW.headline(s), '2 containers need attention');
  assert.equal(CW.headline(CW.summarize([c('a', RUN), c('o', EXIT(0))], [])), '1 running, 1 stopped');
  assert.equal(CW.headline(CW.summarize([c('a', RUN)], [])), 'All 1 running'); assert.equal(CW.headline(CW.summarize([], [])), 'No containers');
  assert.equal(CW.summarize([c('a', RUN)], undefined).tone, 'ok', 'without resource data the card still works');
});

test('formatting and drawing: sizes, escaping, compact mode, errors', () => {
  const { CW } = load();
  assert.equal(CW.memory(210931712), '201 MB'); assert.equal(CW.memory(3 * 1073741824), '3.0 GB'); assert.equal(CW.cpu(0.175), '0.2%'); assert.equal(CW.cpu(12.4), '12%');
  const s = CW.summarize([c('<img src=x onerror=1>', RUN), c('b', RUN)], [{ name: '<img src=x onerror=1>', cpu: 1, memory: 1e6 }]);
  assert.doesNotMatch(CW.render(s, false), /<img/, 'names are escaped'); assert.match(CW.render(s, false), /&lt;img/);
  assert.doesNotMatch(CW.render(s, true), /MB/, 'compact: the headline only'); assert.match(CW.render(s, true), /All 2 running/);
  assert.match(CW.render(null, false, 'Container Manager is not available'), /not available/);
  assert.equal((CW.render(s, false).match(/<div ext:qtip="[^"]*" style="display:flex;align-items:center;gap:6px;height:22px/g) || []).length, 1, 'only the containers with data are listed');
  assert.match(CW.render(s, true), /data-act="settings"/, 'the gear is on the compact card too');
});

test('nothing is fetched from outside DSM and the widget has no service', () => {
  const js = read('container-widget.js');
  assert.doesNotMatch(js, /https?:\/\/|cdn\./i); assert.match(js, /\/webapi\/entry\.cgi/);
  assert.match(fs.readFileSync(path.join(APP, '..', '..', 'Makefile'), 'utf8'), /STARTABLE = no/);
});

const many = () => ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((n) => c(n, RUN));
const use = () => [{ name: 'a', cpu: 1, memory: 7e8 }, { name: 'b', cpu: 9, memory: 1e8 }, { name: 'c', cpu: 5, memory: 4e8 }, { name: 'd', cpu: 3, memory: 2e8 }, { name: 'e', cpu: 2, memory: 3e8 }, { name: 'f', cpu: 4, memory: 5e8 }, { name: 'g', cpu: 0.1, memory: 6e8 }];
const names = (s) => JSON.stringify(s.rows.map((r) => r.name));

test('rows: at most five, sorted by the chosen order', () => {
  const { CW } = load();
  assert.equal(names(CW.summarize(many(), use())), JSON.stringify(['b', 'c', 'f', 'd', 'e']), 'CPU by default');
  assert.equal(names(CW.summarize(many(), use(), { sort: 'memory' })), JSON.stringify(['a', 'g', 'f', 'c', 'e']));
  assert.equal(names(CW.summarize(many(), use(), { sort: 'name' })), JSON.stringify(['a', 'b', 'c', 'd', 'e']));
  assert.equal(CW.prefs({ sort: 'bogus', pinned: 'x', muted: [1, 'ok'] }).sort, 'cpu'); assert.equal(CW.prefs(null).pinned.length, 0); assert.equal(CW.prefs({ muted: [1, 'ok'] }).muted[0], 'ok');
});

test('pinned containers always get the first rows, in pin order, whatever they are doing', () => {
  const { CW } = load();
  const list = many().concat([c('vital', EXIT(1))]);
  const s = CW.summarize(list, use(), { pinned: ['vital', 'g'] });
  assert.equal(names(s), JSON.stringify(['vital', 'g', 'b', 'c', 'f']));
  assert.equal(s.rows[0].pinned, true); assert.equal(s.rows[0].kind, 'crashed'); assert.equal(s.problems, 1, 'a pinned problem still counts');
  assert.equal(names(CW.summarize(many(), use(), { pinned: ['gone', 'g'] })), JSON.stringify(['g', 'b', 'c', 'f', 'd']), 'a pin that no longer exists is skipped');
});

test('muted containers raise no alert and are not counted but stay listed by usage; hidden ones are gone entirely', () => {
  const { CW } = load();
  const list = [c('a', RUN), c('off', EXIT(0)), c('bad', EXIT(1)), c('hog', RUN)];
  const res = [{ name: 'a', cpu: 1, memory: 1e6, memoryPercent: 1 }, { name: 'hog', cpu: 99, memory: 1e6, memoryPercent: 1 }];
  assert.equal(CW.headline(CW.summarize(list, res)), '1 container needs attention');
  const m = CW.summarize(list, res, { muted: ['off', 'bad', 'hog'] });
  assert.equal(m.tone, 'ok'); assert.equal(CW.headline(m), 'All 1 running'); assert.equal(m.hot, 0);
  assert.equal(JSON.stringify(m.rows.map((r) => r.name)), JSON.stringify(['hog', 'a']), 'a muted running one is still listed, with no alert color');
  assert.equal(m.rows[0].cpuLevel, 'ok');
  const h = CW.summarize(list, res, { hidden: ['off', 'bad', 'hog'], pinned: ['hog'] });
  assert.equal(CW.headline(h), 'All 1 running'); assert.equal(JSON.stringify(h.rows.map((r) => r.name)), JSON.stringify(['a']), 'hidden is never shown, even when pinned');
  assert.equal(h.names.length, 4, 'the settings list still has every container');
  assert.equal(CW.prefs({ pinned: ['x', 'y'], hidden: ['y'] }).pinned.length, 1, 'hiding wins over pinning');
});

test('settings: the dialog reflects the choices and reads them back, keeping the pin order', () => {
  const { CW } = load();
  const html = CW.settingsHtml(['a', '<b>'], { sort: 'memory', pinned: ['a'], muted: ['<b>'] });
  assert.doesNotMatch(html, /data-pin="<b>/); assert.match(html, /value="memory" checked/); assert.match(html, /data-pin="a" checked/); assert.match(html, /data-mute="&lt;b&gt;" checked/); assert.match(html, /data-hide="a"/); assert.match(html, /<th[^>]*>Hide<\/th>/);
  const fake = (sel) => ({ 'input[data-pin]:checked': [{ getAttribute: () => 'z' }, { getAttribute: () => 'a' }], 'input[name=cw-sort]:checked': [{ value: 'name' }], 'input[data-mute]:checked': [], 'input[data-hide]:checked': [{ getAttribute: () => 'q' }] }[sel] || []);
  const r = CW.readSettings({ querySelectorAll: fake }, { pinned: ['a'] });
  assert.equal(r.sort, 'name'); assert.equal(JSON.stringify(r.pinned), JSON.stringify(['a', 'z']), 'old pins keep their place, new ones go last'); assert.equal(r.muted.length, 0); assert.equal(r.hidden[0], 'q');
});

test('watermarks: levels, clamping, and a container that runs hot is listed and counted without being a problem', () => {
  const { CW } = load();
  assert.equal(CW.level(10, 50, 80), 'ok'); assert.equal(CW.level(50, 50, 80), 'warn'); assert.equal(CW.level(95, 50, 80), 'high');
  const d = CW.prefs(null); assert.equal(d.cpuWarn, 50); assert.equal(d.memHigh, 2048); assert.equal(d.memWarn, 1024);
  const bad = CW.prefs({ cpuWarn: 90, cpuHigh: 40, memWarn: 'x', memHigh: 500 });
  assert.equal(bad.cpuWarn, 40); assert.equal(bad.cpuHigh, 90, 'warn never above high'); assert.equal(bad.memWarn, 500); assert.equal(bad.memHigh, 1024, 'junk and out-of-range fall back to the default, and stay in order');
  const list = [c('quiet', RUN), c('hog', RUN), c('mem', RUN), c('down', EXIT(0))];
  const res = [{ name: 'quiet', cpu: 1, memory: 1e8, memoryPercent: 1 }, { name: 'hog', cpu: 97, memory: 2e8, memoryPercent: 2 }, { name: 'mem', cpu: 2, memory: 7e9, memoryPercent: 60 }];
  const s = CW.summarize(list, res, { muted: ['down'] });
  assert.equal(s.hot, 2); assert.equal(s.problems, 0); assert.equal(s.tone, 'warn'); assert.equal(CW.headline(s), '3 running, 2 high usage');
  assert.equal(names(s), JSON.stringify(['hog', 'mem', 'quiet']), 'hot ones come before the quiet ones even though sorting by CPU would also put hog first');
  assert.equal(s.rows[0].cpuLevel, 'high'); assert.equal(s.rows[1].memLevel, 'high'); assert.equal(s.rows[2].cpuLevel, 'ok');
  assert.equal(CW.headline(CW.summarize(list, res)), '3 running, 1 stopped, 2 high usage');
  assert.equal(CW.summarize(list, res, { muted: ['hog', 'down'] }).hot, 1, 'a muted container is not counted as hot');
  assert.equal(CW.summarize(list, res, { cpuHigh: 99, memHigh: 100000 }).hot, 0, 'the watermarks are the person\'s to move');
});

test('history and graphs: recorded per container, capped, forgotten when the container is gone; the graph is drawn only with enough points', () => {
  const { CW } = load();
  for (let i = 0; i < 40; i++) CW.record([{ name: 'a', cpu: i, memoryPercent: 1 }, { name: 'b', cpu: 1, memoryPercent: 1 }]);
  assert.equal(CW.hist.a.cpu.length, 30); assert.equal(CW.hist.a.cpu[29], 39); assert.equal(CW.hist.a.mem, undefined, 'only CPU has a graph');
  CW.record([{ name: 'a', cpu: 1, memoryPercent: 1 }]); assert.equal(CW.hist.b, undefined);
  assert.doesNotMatch(CW.spark([1], 5, 'ok', 50, 80), /polyline/, 'one reading is no graph');
  const g = CW.spark([1, 60, 2, 90, 5], 5, 'high', 50, 80);
  assert.match(g, /<polyline/); assert.match(g, /stroke-dasharray/, 'a watermark within the range is drawn'); assert.match(g, /#e5484d/, 'the line takes the color of the latest level');
  assert.doesNotMatch(CW.spark([1, 2, 1, 2], 5, 'ok', 50, 80), /stroke-dasharray/, 'watermarks far above the range are not drawn');
  const s = CW.summarize([c('a', RUN)], [{ name: 'a', cpu: 1, memory: 1e8, memoryPercent: 1 }], null, CW.hist);
  assert.equal((CW.render(s, false).match(/class="cw-spark"/g) || []).length, 1, 'one graph, beside CPU; memory is a figure colored by its watermarks');
  assert.equal((CW.render(CW.summarize([c('a', EXIT(0))], []), false).match(/cw-spark/g) || []).length, 0, 'a stopped container has no graph');
});

test('settings: the watermark fields are shown and read back', () => {
  const { CW } = load();
  assert.match(CW.settingsHtml(['a'], { cpuWarn: 40, cpuHigh: 70 }), /data-th="cpuWarn" value="40"/); assert.match(CW.settingsHtml(['a'], null), /data-num="memWarn" value="1024"/);
  const inputs = [{ getAttribute: () => 'cpuWarn', value: '30' }, { getAttribute: () => 'cpuHigh', value: '60' }, { getAttribute: () => 'memWarn', value: 'abc' }];
  const r = CW.readSettings({ querySelectorAll: (sel) => (sel === 'input[data-th]' ? inputs : []) }, null);
  assert.equal(r.cpuWarn, 30); assert.equal(r.cpuHigh, 60); assert.equal(r.memWarn, 1024, 'junk falls back to the default');
});

test('uptime: formatted, shown in each row\'s hover text, and the Uptime sort uses the real start time', () => {
  const { CW } = load();
  assert.equal(CW.uptime(45e3), '45 s'); assert.equal(CW.uptime(192 * 60e3), '3 h 12 min'); assert.equal(CW.uptime((2 * 24 + 4) * 3600e3), '2 d 4 h'); assert.equal(CW.uptime(-5), '0 s');
  const now = Date.parse('2026-11-30T20:00:00Z'), at = (iso) => ({ Running: true, StartedAt: iso });
  const list = [c('old', at('2026-11-20T20:00:00.123456789Z')), c('new', at('2026-11-30T19:50:00Z')), c('mid', at('2026-11-30T12:00:00Z')), c('down', EXIT(0), 'Exited (0) 3 days ago')];
  const res = [{ name: 'old', cpu: 9, memory: 1, memoryPercent: 1 }, { name: 'new', cpu: 1, memory: 1, memoryPercent: 1 }, { name: 'mid', cpu: 5, memory: 1, memoryPercent: 1 }];
  const s = CW.summarize(list, res, { sort: 'uptime', pinned: [] }, {}, now);
  assert.equal(JSON.stringify(s.rows.map((r) => r.name)), JSON.stringify(['down', 'new', 'mid', 'old']), 'attention first, then shortest uptime (newest) first');
  assert.equal(JSON.stringify(CW.summarize(list, res, { sort: 'cpu' }, {}, now).rows.map((r) => r.name).slice(1)), JSON.stringify(['old', 'mid', 'new']));
  const by = (n) => s.rows.find((r) => r.name === n);
  assert.equal(CW.detail(by('new'), now), 'new - Up 10 min'); assert.equal(CW.detail(by('old'), now), 'old - Up 9 d 23 h');
  assert.equal(CW.detail(by('down'), now), 'down - Exited (0) 3 days ago');
  assert.equal(CW.detail({ name: 'p', kind: 'unhealthy', started: now - 3600e3, pinned: true }, now), 'p - Up 1 h 0 min (unhealthy) - pinned');
  assert.match(CW.render(s, false), /ext:qtip="new - Up 10 min"/);
  assert.equal(CW.prefs({ sort: 'newest' }).sort, 'uptime', 'the old name still works'); assert.equal(CW.prefs({ sort: 'newest' }).dir, 'asc');
});

test('dialog: Sort as a segmented control, a pair of handles per metric kept in order, zones drawn, header outside the scrolling body', () => {
  const { CW } = load();
  const html = CW.settingsHtml(['a'], { sort: 'uptime', cpuWarn: 40, cpuHigh: 70 });
  assert.match(html, /value="uptime" checked/); assert.match(html, /<span>Uptime<b class="cw-arrow">&#9650;<\/b><\/span>/); assert.match(html, /<h4>Sort<\/h4>/); assert.doesNotMatch(html, /Order the rest/); assert.doesNotMatch(html, /Newest/);
  assert.equal((html.match(/type="range"/g) || []).length, 4, 'two handles for CPU and two for memory');
  assert.match(html, /data-th="cpuWarn" value="40"/); assert.match(html, /#f0ad2e 40%,70%,#e5484d 70%/, 'the zones follow the handles');
  assert.match(html, /th\{position:sticky;top:0/, 'the header row stays while the list scrolls');
  assert.equal(CW.trackBg(10, 90), 'linear-gradient(to right,#3ac569 0,10%,#f0ad2e 10%,90%,#e5484d 90%,#e5484d 100%)');
  const mk = (v) => ({ value: String(v), getAttribute: () => '100' }), lo = mk(80), hi = mk(60), track = { style: {} };
  const root = { querySelector: (q) => ({ 'input[data-th=cpuWarn]': lo, 'input[data-th=cpuHigh]': hi, '[data-track=cpu]': track }[q] || null) };
  CW.syncSliders(root, lo); assert.equal(lo.value, '60', 'the amber handle cannot pass the red one'); assert.match(track.style.background, /60%/);
  lo.value = '30'; hi.value = '20'; CW.syncSliders(root, hi); assert.equal(hi.value, '30', 'nor the red one go below amber');
});

test('memory watermarks are in MB, like the figure on the card, and the slider spans the NAS\'s RAM', () => {
  const { CW } = load();
  const list = [c('big', RUN), c('small', RUN)], res = [{ name: 'big', cpu: 1, memory: 3 * 1073741824, memoryPercent: 25 }, { name: 'small', cpu: 1, memory: 100 * 1048576, memoryPercent: 0.8138 }];
  const s = CW.summarize(list, res);
  assert.equal(s.rows.find((r) => r.name === 'big').memLevel, 'high', '3 GB is past 2048 MB'); assert.equal(s.rows.find((r) => r.name === 'small').memLevel, 'ok');
  assert.equal(CW.summarize(list, res, { memWarn: 50, memHigh: 90 }).rows.find((r) => r.name === 'small').memLevel, 'high', '100 MB is past 90 MB');
  assert.ok(Math.abs(s.totalMem / 1073741824 - 12) < 0.01, 'the RAM implied by the percent: 3 GB at 25% is 12 GB');
  assert.equal(CW.memMax(12 * 1073741824), 12288); assert.equal(CW.memMax(0), 16384); assert.equal(CW.memMax(12150722560), 12288, 'rounded up to whole GB');
  assert.match(CW.settingsHtml([], null, 12 * 1073741824), /data-th="memHigh"[^>]*>/); assert.match(CW.settingsHtml([], null, 12 * 1073741824), /max="12288" step="1"/);
  assert.match(CW.settingsHtml([], null), /<i>MB<\/i>/); assert.doesNotMatch(CW.render(s, false), /cw-spark" [^>]*>[^]*cw-spark/, 'one graph per row at most');
});

test('at most five pins: the settings and the card agree, and the extra Pin boxes are turned off', () => {
  const { CW } = load();
  assert.equal(CW.prefs({ pinned: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }).pinned.length, 5);
  const box = (name, on) => ({ checked: on, disabled: false, title: '', getAttribute: () => name });
  const boxes = ['a', 'b', 'c', 'd', 'e', 'f'].map((n, i) => box(n, i < 5));
  CW.limitPins({ querySelectorAll: () => boxes }); assert.equal(boxes[5].disabled, true); assert.equal(boxes[0].disabled, false, 'a ticked box can always be unticked');
  boxes[0].checked = false; CW.limitPins({ querySelectorAll: () => boxes }); assert.equal(boxes[5].disabled, false);
  const html = CW.settingsHtml(['a'], null);
  assert.match(html, /title="Pin: always gets a row/); assert.match(html, /title="Mute:/); assert.match(html, /title="Hide:/); assert.doesNotMatch(html, /<h4>Containers<\/h4>/);
  assert.match(html, /data-reset="cpu"/); assert.match(html, /data-reset="mem"/);
});

test('sort direction: every sort works both ways, starts in its natural direction, and ties fall back to the other figure and the name', () => {
  const { CW } = load(), now = Date.parse('2026-11-30T20:00:00Z'), at = (iso) => ({ Running: true, StartedAt: iso });
  const list = [c('a', at('2026-11-30T19:00:00Z')), c('b', at('2026-11-30T19:50:00Z')), c('c', at('2026-11-20T00:00:00Z')), c('d', at('2026-11-30T19:50:00Z'))];
  const res = [{ name: 'a', cpu: 5, memory: 3e8, memoryPercent: 1 }, { name: 'b', cpu: 1, memory: 1e8, memoryPercent: 1 }, { name: 'c', cpu: 9, memory: 2e8, memoryPercent: 1 }, { name: 'd', cpu: 5, memory: 4e8, memoryPercent: 1 }];
  const order = (prefs) => JSON.stringify(CW.summarize(list, res, prefs, {}, now).rows.map((r) => r.name));
  assert.equal(order({ sort: 'cpu' }), JSON.stringify(['c', 'd', 'a', 'b']), 'CPU: biggest first, a tie goes to the bigger memory');
  assert.equal(order({ sort: 'cpu', dir: 'asc' }), JSON.stringify(['b', 'd', 'a', 'c']), 'reversed: smallest first, the tie rule is unchanged');
  assert.equal(order({ sort: 'memory' }), JSON.stringify(['d', 'a', 'c', 'b'])); assert.equal(order({ sort: 'memory', dir: 'asc' }), JSON.stringify(['b', 'c', 'a', 'd']));
  assert.equal(order({ sort: 'name' }), JSON.stringify(['a', 'b', 'c', 'd'])); assert.equal(order({ sort: 'name', dir: 'desc' }), JSON.stringify(['d', 'c', 'b', 'a']));
  assert.equal(order({ sort: 'uptime' }), JSON.stringify(['b', 'd', 'a', 'c']), 'Uptime ascending: shortest first, so the newest on top'); assert.equal(order({ sort: 'uptime', dir: 'desc' }), JSON.stringify(['c', 'a', 'b', 'd']), 'descending: longest first');
  assert.equal(CW.prefs({ sort: 'cpu' }).dir, 'desc'); assert.equal(CW.prefs({ sort: 'name' }).dir, 'asc'); assert.equal(CW.prefs({ sort: 'name', dir: 'nonsense' }).dir, 'asc');
});

test('sort control: clicking the active one reverses it, another is picked in its natural direction, and the choice is read back', () => {
  const { CW } = load();
  const arrows = [{ innerHTML: '' }, { innerHTML: '' }], hidden = { value: 'desc' };
  const root = { querySelector: (q) => (q === 'input[data-sortdir]' ? hidden : null), querySelectorAll: (q) => (q === '.cw-arrow' ? arrows : []) };
  assert.equal(CW.clickSort(root, { checked: true, value: 'cpu' }), true, 'it only reversed'); assert.equal(hidden.value, 'asc'); assert.equal(arrows[0].innerHTML, '&#9650;');
  assert.equal(CW.clickSort(root, { checked: true, value: 'cpu' }), true); assert.equal(hidden.value, 'desc'); assert.equal(arrows[1].innerHTML, '&#9660;');
  assert.equal(CW.clickSort(root, { checked: false, value: 'name' }), false, 'picking another changes the radio, which saves'); assert.equal(hidden.value, 'asc');
  assert.equal(CW.clickSort(root, { checked: false, value: 'memory' }), false); assert.equal(hidden.value, 'desc');
  const fake = (sel) => ({ 'input[name=cw-sort]:checked': [{ value: 'uptime' }], 'input[data-sortdir]': [{ value: 'desc' }] }[sel] || []);
  const r = CW.readSettings({ querySelectorAll: fake }, null); assert.equal(r.sort, 'uptime'); assert.equal(r.dir, 'desc');
});

test('memory is usage less the inactive file cache (what docker stats shows), not the raw cgroup usage that counts the page cache', () => {
  const { CW } = load(), MB = 1048576;
  const stats = { id1: { memory_stats: { usage: 10240 * MB, stats: { total_inactive_file: 9577 * MB } } }, id2: { memory_stats: { usage: 100 * MB, stats: {} } } };
  const list = [{ name: 'jellyfin', id: 'id1' }, { name: 'plain', id: 'id2' }, { name: 'nostats', id: 'id3' }];
  const res = [{ name: 'jellyfin', cpu: 1, memory: 10240 * MB, memoryPercent: 80 }, { name: 'plain', memory: 100 * MB, memoryPercent: 1 }, { name: 'nostats', memory: 5 * MB, memoryPercent: 0.1 }];
  const out = CW.adjust(res, list, stats);
  assert.equal(Math.round(out[0].memory / MB), 663); assert.ok(Math.abs(out[0].memoryPercent - 80 * 663 / 10240) < 0.01);
  assert.equal(out[1].memory, 100 * MB, 'no cache figure: usage as is'); assert.equal(JSON.stringify(out[2]), JSON.stringify(res[2]), 'no stats for it: left alone');
  assert.equal(res[0].memory, 10240 * MB, 'the input is not changed');
  const J = JSON.stringify; assert.equal(J(CW.adjust(res, list, {})), J(res)); assert.equal(J(CW.adjust(res, list, undefined)), J(res)); assert.equal(J(CW.adjust(undefined, list, stats)), '[]');
  assert.equal(CW.workingSet({ memory_stats: { usage: 5, stats: { total_inactive_file: 9 } } }), 0, 'never negative');
});

test('image updates: Container Manager\'s upgradable images flag their running containers, counted once per image, with a blue note and no change of status color', () => {
  const { CW } = load();
  const images = [{ repository: 'jgraph/drawio', tags: ['latest'], upgradable: true }, { repository: 'redis', tags: ['8'], upgradable: true }, { repository: 'grafana/grafana', tags: ['latest'], upgradable: false }];
  const cc = (name, image, State = RUN) => ({ name, State, image, up_status: '' });
  const list = [cc('draw', 'jgraph/drawio:latest'), cc('draw2', 'jgraph/drawio'), cc('graf', 'grafana/grafana:latest'), cc('rd', 'redis:8'), cc('old', 'jgraph/drawio:latest', EXIT(0))];
  const res = [{ name: 'graf', cpu: 9, memory: 9e8 }, { name: 'draw', cpu: 1, memory: 1e6 }];
  const s = CW.summarize(list, res, undefined, undefined, undefined, images);
  assert.equal(s.updates, 2, 'two images, though three running containers use them');
  const running = CW.summarize(list.slice(0, 4), res, undefined, undefined, undefined, images); assert.equal(running.tone, 'ok', 'an update is not a problem'); assert.equal(CW.headline(running), 'All 4 running');
  assert.equal(CW.updateText(s), '↑ 2 updates'); assert.equal(CW.updateText(Object.assign({}, s, { updates: 1 })), '↑ 1 update'); assert.equal(CW.updateText(CW.summarize(list, res)), '');
  const by = Object.fromEntries(s.rows.map((r) => [r.name, r])); assert.ok(by.draw.update && by.draw2.update && by.rd.update); assert.ok(!by.graf.update);
  assert.ok(!s.rows.find((r) => r.name === 'old' && r.update), 'a stopped container does not count');
  assert.equal(running.rows.map((r) => r.name).slice(0, 3).join(), 'draw,draw2,rd', 'the ones with an update are listed ahead of the busiest, by name');
  assert.match(CW.detail(by.draw, 0), /image update available/);
  const html = CW.render(s, false, null, undefined); assert.match(html, /↑ 2 updates/); assert.match(html, /Image update available/);
  assert.equal(CW.render(CW.summarize(list, res, undefined, undefined, undefined, []), false, null, undefined).includes('Image update available'), false);
  const muted = CW.summarize(list, res, { muted: ['draw', 'draw2', 'rd'] }, undefined, undefined, images); assert.equal(muted.updates, 0, 'muted ones are not counted');
  assert.equal(CW.imageKey('redis'), 'redis:latest'); assert.equal(CW.imageKey('ghcr.io/a/b@sha256:abc'), 'ghcr.io/a/b:latest'); assert.equal(CW.imageKey('localhost:5000/x'), 'localhost:5000/x:latest');
  assert.equal(CW.imageKey('docker.io/jgraph/drawio:latest'), 'jgraph/drawio:latest'); assert.equal(CW.imageKey('docker.io/library/python:3.15-slim'), 'python:3.15-slim'); assert.equal(CW.imageKey('docker.io/redis'), 'redis:latest'); assert.equal(CW.imageKey('ghcr.io/a/b:1'), 'ghcr.io/a/b:1'); assert.equal(CW.imageKey('registry-1.docker.io/library/redis:8'), 'redis:8'); assert.equal(CW.imageKey('index.docker.io/x/y'), 'x/y:latest'); assert.equal(CW.imageKey('registry.hub.docker.com/x/y:2'), 'x/y:2'); assert.equal(CW.imageKey('notdocker.io/x/y:1'), 'notdocker.io/x/y:1'); assert.equal(CW.imageKey('127.0.0.1:5050/librarian/app:latest'), '127.0.0.1:5050/librarian/app:latest');
});

test('image updates: a container whose image carries docker.io/ still matches the image list, and an unused upgradable image is not counted', () => {
  const { CW } = load();
  const images = [{ repository: 'jgraph/drawio', tags: ['latest'], upgradable: true }, { repository: 'searxng/searxng', tags: ['latest'], upgradable: true }, { repository: 'python', tags: ['3.15-slim'], upgradable: true }, { repository: 'alpine', tags: ['latest'], upgradable: true }, { repository: 'tecnativa/docker-socket-proxy', tags: ['latest'], upgradable: true }];
  const cc = (name, image) => ({ name, State: RUN, image, up_status: '' });
  const list = [cc('drawio', 'docker.io/jgraph/drawio:latest'), cc('searxng', 'docker.io/searxng/searxng:latest'), cc('lib', 'docker.io/library/python:3.15-slim'), cc('lib2', 'python:3.15-slim'), cc('proxy', 'tecnativa/docker-socket-proxy:latest')];
  const s = CW.summarize(list, [], undefined, undefined, undefined, images);
  assert.equal(s.updates, 4, 'four images in use; alpine is not used by any container, so it is not counted');
});

test('unused images: images no container uses (by tag or image id, stopped and muted ones count as users) are counted with the most they could free', () => {
  const { CW } = load();
  const GB = 1e9;
  const images = [
    { id: 'sha256:a', repository: 'jgraph/drawio', tags: ['latest'], size: GB, virtual_size: GB },
    { id: 'sha256:b', repository: 'grafana/grafana', tags: ['latest'], size: GB, virtual_size: GB },
    { id: 'sha256:c', repository: 'alpine', tags: ['latest'], size: 8e6, virtual_size: 8e6 },
    { id: 'sha256:d', repository: '127.0.0.1:5050/librarian/app', tags: ['<none>'], size: 5e8, virtual_size: 5e8 },
    { id: 'sha256:e', repository: 'old/thing', tags: ['<none>'], size: 2e8, virtual_size: 2e8 }
  ];
  const cc = (name, image, ImageID, State = RUN) => ({ name, State, image, Image: image, ImageID, up_status: '' });
  const list = [cc('draw', 'docker.io/jgraph/drawio:latest', 'sha256:a'), cc('graf', 'grafana/grafana:latest', 'sha256:b', EXIT(0)), cc('lib', 'sha256:dddd', 'sha256:d')];
  const s = CW.summarize(list, [], { muted: ['graf'], hidden: ['lib'] }, undefined, undefined, images);
  assert.equal(s.unused, 2, 'alpine and old/thing; drawio by tag, grafana (stopped, muted) by tag, the <none> image by id');
  assert.equal(s.unusedBytes, 208e6);
  assert.equal(CW.unusedText(s), '2 unused \u00b7 198 MB');
  assert.equal(CW.unusedText(Object.assign({}, s, { unused: 0 })), '');
  assert.match(CW.render(s, false, null, undefined), /2 unused/);
  assert.equal(CW.render(CW.summarize(list, [], undefined, undefined, undefined, []), false, null, undefined).includes('unused'), false);
  assert.equal(CW.summarize(list, []).unused, 0, 'no image list (the call failed), no note');
  assert.equal(s.tone, CW.summarize(list, [], { muted: ['graf'], hidden: ['lib'] }).tone);
});
