const $ = (id) => document.getElementById(id);
const esc = (x) =>
  String(x ?? '').replace(
    /[&<>"']/g,
    (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m],
  );
const fmt = (v, n = 2) =>
  num(v) ? v.toLocaleString('en-US', { minimumFractionDigits: n, maximumFractionDigits: n }) : '—';
const pct = (v, n = 2) => (num(v) ? (v > 0 ? '+' : '') + fmt(v, n) + '%' : '—');
const sec = (v) => (num(v) ? fmt(v, 1) + ' s' : '—');
const pad = (v) => String(v).padStart(2, '0');
const clock = (v) => (timestamp(v) ? new Date(v * 1000).toISOString().slice(11, 19) : '—');
const mmss = (v) =>
  num(v) ? pad(Math.floor(Math.max(v, 0) / 60)) + ':' + pad(Math.floor(Math.max(v, 0)) % 60) : '—';
const elapsed = (v) => (timestamp(v) ? mmss(v - run.start) : '—');
const shortId = (id) => String(id || '').replace(/^agent_/, '');
const roleNames = {
  global_coordinator: '全局协调',
  model_layer: '模型层',
  comm_compile: '通信与编译',
  kernel_attn: '注意力内核',
  kernel_norm: '归一化内核',
  spec_graph: '计算图',
  schedule: '调度器',
  kernel_moe: 'MoE 内核',
};
const role = (r) => esc(Object.hasOwn(roleNames, r) ? roleNames[r] : r);
const paths = {
  overview: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  rows: 'M8 5h13M8 12h13M8 19h13 M3 5h.5M3 12h.5M3 19h.5',
  people:
    'M15 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M12 7.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0 M16 4a3.5 3.5 0 0 1 0 7 M18 15q4 1 4 5',
  branch: 'M6 3v12m3 3a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M21 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M18 9q0 6-9 8',
  folder: 'M3 18V5q0-1 1-1h6l2 3h7q1 0 1 1v2 M3 19l3-8h16l-3 9H4q-1 0-1-1',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 16v-5 M12 7.5h.01',
  down: 'm6 9 6 6 6-6',
  right: 'm9 5 7 7-7 7',
  left: 'm15 5-7 7 7 7',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  date: 'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4m10-4v4M3 10h18',
  gpu: 'M5 5h14v14H5z M9 9h6v6H9z M9 2v3m6-3v3m-6 14v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
  box: 'M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5M12 12v10',
  time: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 6v6l4 2',
  play: 'M6 4l13 8-13 8z',
  pause: 'M8 5v14 M16 5v14',
  export: 'M12 3v12m-5-5 5 5 5-5 M4 15v4q0 2 2 2h12q2 0 2-2v-4',
  speed: 'M2 18a10 10 0 1 1 20 0 M12 15l5-6 M6 11l1 1 M12 6v2',
  rise: 'M2 17l7-7 4 4 8-9 M14 5h7v7',
  loop: 'M3 11a9 9 0 0 1 15-6l3 3m0-5v5h-5 M21 13a9 9 0 0 1-15 6l-3-3m0 5v-5h5',
  signal: 'M2 12h4l4-9 4 18 4-9h4',
  chart: 'M3 3v18h18M6 15l4-5 4 3 6-8',
  flag: 'M5 21V4q3-2 7 0t7 0v10q-3 2-7 0t-7 0',
  check: 'm5 12 5 5L20 6',
  close: 'm6 6 12 12M6 18 18 6',
  file: 'M14 3H5v18h14V8h-5zM14 3l5 5M9 12h6m-6 4h6',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
  compare: 'M9 5H3v14h6M15 5h6v14h-6 M12 3v18',
  layers: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  stop: 'M5 5h14v14H5z',
  code: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  pin: 'M5 4h14v17l-7-4-7 4z',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 5 2q-2 1-2 3 M12 17h.01',
};
const icon = (i, size = 17) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${i === 'play' ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="${i === 'pause' ? 4 : 1.8}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[i]}"/></svg>`;
const logo = `<svg width="34" height="34" viewBox="0 0 36 36" fill="none"><path fill="#116863" d="M1 24 18 15l17 9-17 10z"/><path fill="#fefefe" d="M1 21 18 12l17 9-17 10z"/><path fill="#079888" d="M1 17.8 18 8l17 9.8-17 9.8z"/><path fill="white" d="M1 14.8 18 5l17 9.8-17 9.8z"/><path fill="#17b69d" d="M1 11 18 1l17 10-17 10z"/><path fill="#0a8278" d="M18 1v10L1 11zM18 11h17L18 21z"/></svg>`;
const btn = (action, label, cls = '', title = '') =>
  `<button type="button" class="${cls}" data-action="${esc(action)}" ${title ? 'title="' + esc(title) + '" aria-label="' + esc(title) + '"' : ''}>${label}</button>`;
const options = (items, val) =>
  items
    .map(([k, v]) => `<option value="${esc(k)}" ${k === val ? 'selected' : ''}>${esc(v)}</option>`)
    .join('');
const select = (id, items, val, label) =>
  `<select id="${id}" aria-label="${label}">${options(items, val)}</select>`;
const pill = (t) => `<span class="pill ${t.result}">${results[t.result]}</span>`;
const empty = (s) => `<div class="empty">${esc(s)}</div>`;
const code = (x) => `<pre>${esc(typeof x === 'string' ? x : JSON.stringify(x, null, 2))}</pre>`;
const fold = (label, html, open = false) =>
  `<details ${open ? 'open' : ''}><summary>${label}</summary>${html}</details>`;
const kv = (items) =>
  `<dl>${items.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v ?? '—'}</dd></div>`).join('')}</dl>`;
const sourceLink = (path, label) =>
  run.source.has(path) ? btn('source:' + path, icon('file', 15) + esc(label || path), 'link') : '';
const roundLink = (t) => btn('trial:' + t.seq_id, 'R' + t.seq_id, 'round ' + t.result, t.title);
const titleRow = (label, more = '') => `<div class="between title"><h2>${label}</h2>${more}</div>`;
const go = (tab, label) => btn('tab:' + tab, label + icon('arrow', 15), 'link');
const section = (label, body, more = '') =>
  `<section class="panel">${titleRow(label, more)}${body}</section>`;
const legend = (pairs) =>
  `<div class="legend">${pairs.map(([c, s]) => `<span><i class="${c}"></i>${s}</span>`).join('')}</div>`;
const tabs = [
  ['overview', '实验总览'],
  ['rows', '迭代记录'],
  ['people', 'Agent 协作'],
  ['branch', '决策演进'],
];
function header() {
  $('bar').innerHTML =
    `<div class="brand">${logo}<b>RSI</b> Record Reader</div><nav>${tabs.map(([i, s], n) => btn('tab:' + n, icon(i) + s, n === tab ? 'active' : '')).join('')}</nav>
  <div class="tools">${btn('folder', icon('folder') + '载入记录', 'outline')}${btn('help', icon('help', 20), 'bare', '使用说明')}</div>`;
}
function intro() {
  const { b, v, name, model, protocol, warnings } = run,
    budget = protocol.search_budget_minutes ?? v.max_minutes;
  const state = b.status || v.status,
    status =
      state === 'stopped_error'
        ? '异常结束'
        : state === 'running'
          ? '运行中'
          : state?.startsWith?.('stopped')
            ? '已结束'
            : state || '快照';
  const date = timestamp(b.started_ts)
    ? new Date(b.started_ts * 1000).toISOString().slice(0, 10) + '  ' + clock(b.started_ts) + ' UTC'
    : name;
  const engine = v.engine || run.verify.engine_kind;
  const meta = [
    ['date', date],
    ['gpu', b.topology_summary || v.hardware || b.gpu_name],
    ['box', engine === 'vllm' ? 'vLLM' : engine],
    ['time', budget ? '搜索预算 ' + budget + ' min' : b.wall_sec ? '运行 ' + mmss(b.wall_sec) : ''],
  ].filter((x) => x[1]);
  return `<div class="between intro"><div><div class="row">${btn('runs', esc(model) + icon('down', 19), 'model', name + ' · 切换实验')}<span class="status ${state === 'stopped_error' ? 'bad' : ''}">${esc(status)}</span>${name.startsWith('demo-') ? '<span class="pill pre">演示数据</span>' : ''}</div>
  <div class="meta">${meta.map(([i, t]) => `<span>${icon(i, 15)}${esc(t)}</span>`).join('')}</div></div>
  <div class="row">${btn('archive', icon('file') + '原始记录', 'outline')}${run.trials.length && run.trials.every((t) => t.finished_ts) ? btn('play', icon('play', 16) + '回放实验', 'primary') : ''}</div></div>
  ${warnings.length ? `<div class="warning">${esc(warnings[0])} ${btn('archive', '查看详情', 'link')}</div>` : ''}`;
}
function metrics() {
  const { base, best, gain, trials, wins, b, v, total } = run,
    busy = b.gpu_lock?.gpu_busy_ratio_pct ?? v.gpu_busy_ratio_pct;
  const card = (
    i,
    label,
    value,
    unit,
    extra,
    cls,
  ) => `<div class="card metric"><div class="row"><span class="tile ${cls}">${icon(i, 18)}</span>${label}</div>
    <div class="measure"><strong>${value}</strong> ${unit}${extra}</div></div>`;
  return `<div class="metrics">${card('speed', '基线吞吐量', fmt(base), 'tok/s', '', 'blue')}
    ${card('rise', '最佳吞吐量', fmt(best), 'tok/s', num(gain) ? `<span class="change">${pct(gain)}</span>` : '', 'green')}
    ${card('loop', '迭代总数', total || trials.length, '', `<span class="smallstat"><b>${esc(b.accepted_count ?? v.accepted_trials ?? wins.length)}</b> 采纳 <em></em> ${esc(b.rejected_count ?? v.rejected_trials ?? trials.filter((t) => t.accepted === false).length)} 拒绝</span>`, 'purple')}
    ${card('gpu', 'GPU 锁占用率', fmt(busy, 1) + (num(busy) ? '%' : ''), '', num(busy) ? `<div class="track"><div style="width:${Math.min(100, Math.max(0, busy))}%"></div></div>` : '', 'orange')}</div>`;
}
function milestones() {
  const { b, wins, base, v, protocol } = run;
  const item = (i, title, sub, time, action, cls = '') =>
    btn(
      action,
      `<span class="circle ${cls}">${icon(i, 15)}</span>
    <div><div class="between"><b>${title}</b><time>${time}</time></div><small>${sub}</small></div>`,
      'milestone',
    );
  return section(
    '关键里程碑',
    `<div class="milestones">${num(base) ? item('flag', '锁定基线', fmt(base) + ' tok/s  ·  ' + esc(b.base_commit || protocol.baseline_commit), '00:00', 'baseline') : ''}
    ${wins.map((t) => item('check', `<span>R${t.seq_id}</span> ${esc(t.title)}`, fmt(t.after_tok_s) + ' tok/s <strong>' + pct(t.speedup_pct) + '</strong>', elapsed(t.finished_ts), 'trial:' + t.seq_id, 'green')).join('')}
    ${item(
      'stop',
      /max_minutes/.test(b.stop_reason || v.stop_reason)
        ? '达到搜索时间上限'
        : b.status === 'stopped_error'
          ? '控制器中断'
          : '记录末尾',
      run.wins.length
        ? '保留 ' + wins.length + ' 项优化  ·  ' + esc(b.current_commit || wins.at(-1).git_commit)
        : esc(b.stop_reason || '暂无采纳记录'),
      b.wall_sec ? elapsed(run.end) : '—',
      'verdict',
    )}</div>`,
    go(3, '查看演进'),
  );
}
