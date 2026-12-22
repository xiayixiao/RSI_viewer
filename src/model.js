'use strict';
const list = (x) => (Array.isArray(x) ? x.filter((i) => i && typeof i === 'object') : []);
const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
const num = (x) => Number.isFinite(x);
const timestamp = (x) => num(x) && x > 0 && x < 8.64e12;
const unique = (xs) => [...new Set(xs.filter(Boolean))];
const sum = (xs) => xs.reduce((s, x) => s + (num(x) ? x : 0), 0);
const roleOf = (id) =>
  String(id || 'unknown')
    .replace(/^agent_/, '')
    .replace(/(_[0-9]+|_boost)+$/, '');
const results = {
  win: '已采纳',
  full: '全测未达标',
  wave: '初筛未通过',
  pre: '预检拦截',
  test: '单测失败',
  swap: '热替换失败',
  error: '运行异常',
  reject: '其他拒绝',
  unknown: '结果未知',
};
function outcome(t) {
  if (t.accepted === true) return 'win';
  const s = String(t.reject_reason || '');
  if (/^pre/.test(t.apply_mode)) return 'pre';
  if (/unit_test/.test(t.apply_mode) || /unit test failed/i.test(s)) return 'test';
  if (/hot code swap failed/i.test(s)) return 'swap';
  if (/exception|rolled back/i.test(s)) return 'error';
  if (/MatchedWave|Rung-1/i.test(s)) return 'wave';
  if (/insufficient full-bench/i.test(s)) return 'full';
  return t.accepted === false ? 'reject' : 'unknown';
}
// Keep a technical thread together even when another specialist picks it up.
function topic(t) {
  const r = t.req,
    { launch_updates: u = {} } = r;
  const target = [
    ...Object.keys(u || {}),
    ...list(r.edits).map((x) => x.symbol_name),
    r.symbol_name,
    t.target_scope,
  ].join(' ');
  const families = [
    [/BlockHashToBlockMap/i, '前缀缓存管理'],
    [/max_num_batched_tokens|max_num_seqs|scheduled_tokens/i, '批处理与调度预算'],
    [/cudagraph|cuda_graph|compilation_config/i, 'CUDA Graph 与编译'],
    [/qk_norm_rope/i, 'Q/K 归一化与 RoPE'],
    [/make_copy_and_call/, '静态缓冲区复制'],
    [/SiluAndMul|silu_mul/i, 'SwiGLU 激活'],
    [/rmsnorm|rms_add/i, '残差与 RMSNorm'],
    [/EmbeddingMethod/, '词表投影与嵌入'],
    [/Qwen2MLP|Qwen3DecoderLayer|qwen_down|Qwen3Attention|qwen3_o_proj/i, '注意力与 MLP 投影'],
    [/kv_cache|flashatt|flashinfer|attention_backend/i, '注意力后端与 KV 缓存'],
  ];
  return families.find(([re]) => re.test(target))?.[1] || String(t.role || '其他');
}
function headline(t) {
  const n = t.req.launch_updates?.max_num_batched_tokens;
  if (num(n)) {
    const from = String(t.hypothesis).match(/from (\d+) to/i)?.[1];
    return '批处理 Token 预算' + (from ? ' ' + from + ' → ' : '调整至 ') + n;
  }
  if (/^fuse.*Q\/K RMSNorm.*RoPE/i.test(t.hypothesis)) return '融合 Q/K RMSNorm 与 RoPE';
  return t.hypothesis || t.target_scope || t.apply_mode || '未记录方案';
}
const eventNames = {
  fleet_auto_prune: '自动裁减',
  fleet_auto_backfill: '自动补位',
  fleet_starvation_boost: '空闲增援',
  hot_swap_guardrail_added: '增加热替换约束',
  milestone_synergy_evolved: '共享新基线',
  spawn: '新增成员',
  remove: '移除成员',
};
function parseRun({ name, files }) {
  const warnings = [],
    source = new Map();
  for (const [file, raw] of Object.entries(files)) {
    if (file.endsWith('.patch')) {
      source.set(file, raw);
      continue;
    }
    if (file.endsWith('.jsonl')) {
      const lines = [];
      raw.split(/\r?\n/).forEach((line, i) => {
        if (!line.trim()) return;
        try {
          const data = JSON.parse(line);
          if (obj(data) !== data) throw Error();
          lines.push({ line: i + 1, data });
        } catch {
          warnings.push(file + ':' + (i + 1) + ' 无效记录，已跳过');
        }
      });
      source.set(file, lines);
    } else {
      try {
        const data = JSON.parse(raw);
        if (obj(data) !== data) throw Error();
        source.set(file, data);
      } catch {
        warnings.push(file + ' 无法解析，已跳过');
      }
    }
  }
  const get = (f) => source.get(f) || {},
    rows = (f) => (source.get(f + '.jsonl') || []).map((x) => x.data);
  const b = get('shared_board.json'),
    v = get('verdict.json'),
    protocol = get('search_protocol.json'),
    notes = get('task_notes.json'),
    workflow = source.get('workflow_evolution_state.json') || b.workflow_evolution || {},
    verify = get('deliverable/VERIFICATION_REPORT.json');
  const byId = new Map(),
    byReq = new Map(),
    locals = new Map(),
    calls = [],
    profiles = [];
  function add(raw, req, file, line) {
    const t = { ...raw, req: obj(req), file, line };
    if (!Number.isInteger(t.seq_id) || t.seq_id <= 0) {
      warnings.push(file + ':' + line + ' 缺少有效 seq_id');
      return;
    }
    if (byId.has(t.seq_id)) {
      if (line) warnings.push('R' + t.seq_id + ' 重复，保留首条');
      return;
    }
    t.agent_id = String(t.agent_id || t.req.agent_id || 'unknown');
    t.role = String(t.role || roleOf(t.agent_id));
    t.req_id = t.req_id || t.req.req_id;
    t.tel = obj(t.eval_telemetry);
    t.after_tok_s = t.after_tok_s ?? t.tel.full_tok_s;
    if (!timestamp(t.finished_ts)) t.finished_ts = null;
    t.reject_reason = String(t.reject_reason || '');
    if (typeof t.accepted !== 'boolean') t.accepted = null;
    t.local = null;
    t.impl = null;
    t.conflict = false;
    t.result = outcome(t);
    t.topic = topic(t);
    t.title = headline(t);
    t.localNum = Number(String(t.req_id).match(/-r(\d+)-/)?.[1]) || null;
    t.events = [];
    byId.set(t.seq_id, t);
    if (t.req_id) byReq.set(t.req_id, t);
  }
  for (const { line, data } of source.get('attempts.jsonl') || [])
    add(data.attempt || data, data.request, 'attempts.jsonl', line);
  for (const [key, accepted] of [
    ['accepted_ledger', true],
    ['rejected_recent', false],
  ]) {
    for (const raw of list(b[key])) add({ ...raw, accepted }, null, 'shared_board.json', null);
  }
  const trials = [...byId.values()].sort((x, y) => x.seq_id - y.seq_id);
  const wins = trials.filter((t) => t.accepted);
  const total = sum([b.accepted_count ?? v.accepted_trials, b.rejected_count ?? v.rejected_trials]);
  if (total && total !== trials.length)
    warnings.push('汇总为 ' + total + ' 次，仅解析到 ' + trials.length + ' 条明细，图表仅呈现可用记录');
  if (trials.some((x) => !x.line)) warnings.push('部分记录取自共享看板快照，可能缺少早期拒绝和时间信息');
  const scheduler = rows('scheduler_events');
  for (const e of scheduler) byReq.get(e.req_id)?.events.push(e);
  const pending = scheduler.filter((e) => e.event === 'enqueued' && !byReq.has(e.req_id));
  for (const [path, d] of source) {
    if (path.startsWith('llm_calls/')) calls.push({ ...d, path });
    if (path.startsWith('profile_report_')) profiles.push({ ...d, path });
    const m = path.match(/^nested_workflows\/([^/]+)\/round_(\d+)\/(?:investigate\/)?([^/]+).json$/);
    if (!m) continue;
    const key = m[1] + '/' + Number(m[2]);
    if (!locals.has(key)) locals.set(key, { agent: m[1], n: Number(m[2]), docs: {}, paths: [] });
    const local = locals.get(key);
    local.docs[m[3]] = d;
    local.paths.push(path);
  }
  profiles.sort((a, b) => a.path.localeCompare(b.path));
  calls.sort((a, b) => a.ts - b.ts);
  for (const t of trials) {
    const local = locals.get(t.agent_id + '/' + t.localNum);
    if (local) {
      // A restarted worker can overwrite the same round_NNN directory.
      const impl = Object.entries(local.docs).find(
        ([k, d]) => k.startsWith('implement_') && d.summary && d.summary === t.hypothesis,
      );
      if (impl) {
        t.local = local;
        t.impl = impl[1];
        local.seq = t.seq_id;
      } else t.conflict = true;
    }
    t.started = t.events.find((e) => e.event === 'started');
    t.enqueue = t.events.find((e) => e.event === 'enqueued');
    t.wait = t.started?.queue_wait_sec ?? t.tel.queue_wait_sec;
    t.journal = list(notes.round_journal).find((x) => x.round === t.seq_id);
    t.search = [
      t.req_id,
      'R' + t.seq_id,
      t.topic,
      t.hypothesis,
      t.title,
      t.target_scope,
      t.agent_id,
      t.apply_mode,
      t.git_commit,
      t.reject_reason,
      t.impl?.mechanism,
      JSON.stringify(t.req),
    ]
      .join(' ')
      .toLowerCase();
  }
  const evolution = list(workflow.evolution_events);
  const fleet = list(b.fleet_events);
  const history = [
    ...evolution,
    ...fleet
      .filter(
        (f) =>
          !evolution.some(
            (e) =>
              e.agent_id === f.agent_id &&
              Math.abs(e.ts - f.ts) < 1 &&
              (f.op === 'remove'
                ? e.kind === 'fleet_auto_prune'
                : ['fleet_auto_backfill', 'fleet_starvation_boost'].includes(e.kind)),
          ),
      )
      .map((f) => ({ ...f, kind: f.op, detail: f.reason })),
  ].sort((a, b) => a.ts - b.ts);
  const start =
    [protocol.search_started_ts, b.started_ts, trials.find((t) => t.finished_ts)?.finished_ts].find(
      timestamp,
    ) || 0;
  const end = [...trials, ...scheduler].reduce(
    (time, t) => {
      const value = t.finished_ts ?? t.ts;
      return timestamp(value) ? Math.max(time, value) : time;
    },
    Math.max(start + 1, timestamp(b.started_ts) && num(b.wall_sec) ? b.started_ts + b.wall_sec : 0),
  );
  const base = b.baseline_tok_s ?? v.baseline_tok_s ?? trials[0]?.before_tok_s;
  const best = b.current_best_tok_s ?? v.best_tok_s ?? wins.at(-1)?.after_tok_s ?? base;
  const gain =
    b.cumulative_speedup_pct ??
    v.cumulative_speedup_pct ??
    (base && best ? (best / base - 1) * 100 : null);
  const model =
    b.model_name ||
    String(v.model_path || '')
      .split('/')
      .pop() ||
    name;
  const agents = unique([
    ...trials.map((t) => t.agent_id),
    ...calls.map((c) => c.agent_id),
    ...[...locals.values()].map((x) => x.agent),
    ...scheduler.map((e) => e.agent_id),
  ]);
  const agentRole = (id) => trials.find((t) => t.agent_id === id)?.role || roleOf(id);
  return {
    name,
    source,
    b,
    v,
    verify,
    protocol,
    notes,
    workflow,
    warnings,
    trials,
    wins,
    byId,
    base,
    best,
    gain,
    total,
    model,
    agentRole,
    agents,
    locals: [...locals.values()].sort((a, b) => a.agent.localeCompare(b.agent) || a.n - b.n),
    calls,
    scheduler,
    pending,
    profiles,
    evolution,
    fleet,
    assignments: linkAssignments([...locals.values()], fleet, trials),
    history,
    start,
    end,
    span: end - start,
    roles: unique(agents.map(agentRole)),
    telemetry: rows('evolution_telemetry'),
    experience: rows('scenario_experience'),
  };
}
if (typeof module !== 'undefined') module.exports = { parseRun };

// SharedOptimizationBoard.record_fleet_event persists only reason[:160].
// Match the retained prefix in both directions so repeated proposals stay unassigned.
function linkAssignments(locals, fleet, trials) {
  const actions = locals.flatMap((l) =>
    list(l.docs.implement_output?.fleet_actions).map((a) => ({ a, l })),
  );
  function same({ a }, e) {
    const message = a.mission || a.reason;
    const compatible = a.agent_id ? a.agent_id === e.agent_id : a.role && a.role === e.role;
    return (
      message && compatible && e.op === a.op && e.reason === [...String(message)].slice(0, 160).join('')
    );
  }
  for (const item of actions) {
    const matches = fleet.filter((e) => same(item, e));
    if (matches.length !== 1 || actions.filter((x) => same(x, matches[0])).length !== 1) continue;
    const event = matches[0];
    item.match = event;
    if (event.op !== 'spawn') continue;
    const next = fleet.find((e) => e.agent_id === event.agent_id && e.ts > event.ts);
    item.followups = trials.filter(
      (t) =>
        t.agent_id === event.agent_id &&
        t.req.created_ts >= event.ts &&
        (!next || t.req.created_ts < next.ts),
    );
  }
  return actions;
}
