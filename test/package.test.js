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
  assert.equal((CW.render(s, false).match(/<div style="display:flex;align-items:center;gap:8px;height:22px/g) || []).length, 1, 'only the containers with data are listed');
});

test('nothing is fetched from outside DSM and the widget has no service', () => {
  const js = read('container-widget.js');
  assert.doesNotMatch(js, /https?:\/\/|cdn\./i); assert.match(js, /\/webapi\/entry\.cgi/);
  assert.match(fs.readFileSync(path.join(APP, '..', '..', 'Makefile'), 'utf8'), /STARTABLE = no/);
});
