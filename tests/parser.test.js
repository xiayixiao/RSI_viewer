const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parseRun } = require('../src/model');
const trial = {
  seq_id: 1,
  accepted: false,
  hypothesis: 'A',
  agent_id: 'agent_abc',
  req_id: 'abc-r01-123',
  finished_ts: 42,
};
const record = (items, files = {}) =>
  parseRun({
    name: 'fixture',
    files: {
      'attempts.jsonl': items.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join('\n'),
      ...files,
    },
  });
test('keeps physical lines and absent measurements when the tail is truncated', () => {
  const r = record(['bad', {}, trial, trial, '{"partial"']);
  assert.equal(r.warnings.length, 4);
  assert.equal(r.trials.length, 1);
  assert.equal(r.trials[0].line, 3);
  assert.equal(r.trials[0].after_tok_s, undefined);
  assert.equal(r.trials[0].result, 'reject');
});
test('joins scheduler by request, refuses overwritten implementation, links repairs', () => {
  const newer = { ...trial, seq_id: 2, hypothesis: 'B', req_id: 'abc-r01-456' };
  const r = record([newer, trial], {
    'nested_workflows/agent_abc/round_001/implement_output.json': '{"summary":"C"}',
    'nested_workflows/agent_abc/round_001/implement_repair_1.json': '{"summary":"B"}',
    'scheduler_events.jsonl':
      '{"event":"enqueued","req_id":"abc-r01-123"}\n{"event":"enqueued","req_id":"abc-r02-789"}',
  });
  assert.equal(r.trials[0].conflict, true);
  assert.equal(r.trials[0].events.length, 1);
  assert.equal(r.trials[1].impl.summary, 'B');
  assert.equal(r.pending.length, 1);
});
test('incomplete board snapshot does not invent attempts', () => {
  const r = record([], {
    'shared_board.json': JSON.stringify({
      accepted_ledger: [{ seq_id: 3, after_tok_s: 99 }],
      accepted_count: 1,
      rejected_count: 4,
    }),
  });
  assert.equal(r.wins.length, 1);
  assert.equal(r.trials.length, 1);
  assert.equal(r.total, 5);
  assert(r.warnings.length);
});
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const records = JSON.parse(
  html.match(/<script type="application\/json" id="data">([\s\S]+?)<\/script>/)[1],
).records;
const sample = records.find((r) => r.name === 'redrsi-20261222-031529');
test('Qwen3 source evidence reconciles with the board and final report', { skip: !sample }, () => {
  const r = parseRun(sample);
  assert.equal(r.warnings.length, 0);
  assert.equal(r.trials.length, 51);
  assert.deepEqual(
    r.wins.map((x) => x.seq_id),
    [1, 7],
  );
  assert.deepEqual(
    r.wins.map((t) => t.git_commit),
    r.v.accepted_checks.map((x) => x.commit),
  );
  assert.equal(r.wins.at(-1).after_tok_s, r.verify.optimized_tok_s);
  assert.equal(r.trials.filter((x) => x.conflict).length, 9);
  assert.equal(r.trials.filter((x) => x.after_tok_s != null).length, 12);
  assert.equal(r.trials.filter((x) => x.result === 'wave').length, 19);
  assert.equal(r.trials.filter((x) => x.result === 'pre').length, 11);
  assert.equal(r.byId.get(8).impl.summary, r.byId.get(8).hypothesis);
  assert.equal(r.byId.get(7).started.source_commit, r.byId.get(1).git_commit);
  assert.equal(r.byId.get(51).result, 'error');
  assert.equal(r.pending.length, 4);
  assert.equal(r.calls.length, 192);
  assert.equal(r.locals.length, 70);
  assert.equal(r.telemetry.length, 39);
  assert.equal(r.history.length, 45);
  assert.deepEqual(
    r.assignments.filter((x) => x.match).map((x) => [x.l.seq, x.followups.map((t) => t.seq_id)]),
    [
      [26, [36, 42]],
      [43, [46]],
      [49, [51]],
    ],
  );
});
