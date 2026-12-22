const data = JSON.parse($('data').textContent);
const runs = data.records;
const resetFilters = () => ({ query: '', agent: '', role: '', topic: '', result: '' });
let zoom = false,
  tab = 0,
  axis = 0,
  run,
  filters = resetFilters(),
  chosen = [],
  eventFilter = '',
  stack = [],
  noticeTimer;
const dialog = $('dialog');
const playable = { timer: null, at: 0, rate: 30 };
function notice(s) {
  $('notice').textContent = s;
  $('notice').hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => ($('notice').hidden = true), 3300);
}
function render() {
  header();
  $('main').innerHTML = run
    ? intro() + [overview, records, collaboration, evolutionView][tab]()
    : section('选择实验记录', btn('folder', '选择 RedRSI 实验目录', 'primary'));
  if ($('plot')) plot();
}
function loadRun(i) {
  stop();
  dialog.close();
  tab = 0;
  chosen = [];
  filters = resetFilters();
  eventFilter = '';
  axis = 0;
  zoom = false;
  run = runs[i] ? parseRun(runs[i]) : null;
  document.title = (run ? run.model + ' · ' : '') + 'RSI Record Reader';
  render();
  window.scrollTo(0, 0);
}
function navigate(n) {
  stop();
  dialog.close();
  tab = n;
  render();
  window.scrollTo(0, 0);
}
function show(title, html, replace = false) {
  if (playable.timer) pause();
  if (!dialog.open) stack = [];
  else if (replace) stack.pop();
  else if (stack.length) stack.at(-1).scroll = dialog.scrollTop;
  stack.push({ title, html });
  displayDialog();
}
function displayDialog() {
  const { title, html, scroll } = stack.at(-1);
  dialog.innerHTML = `<div class="dialogTitle">${stack.length > 1 ? btn('back', icon('left'), 'bare', '返回') : ''}<h2 id="dialogTitle">${esc(title)}</h2>${btn('close', icon('close', 20), 'bare', '关闭')}</div><div class="dialogBody">${html}</div>`;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = scroll || 0;
  $('tip').hidden = true;
}
dialog.addEventListener('click', (e) => {
  if (e.target === dialog) dialog.close();
});
function archive() {
  const { warnings, source, trials } = run;
  const main = [...source.keys()].filter(
    (x) => !x.startsWith('llm_calls/') && !x.startsWith('nested_workflows/'),
  );
  show(
    '原始记录',
    `<h3>${esc(run.name)}</h3>${warnings.map((w) => '<p class="warning">' + esc(w) + '</p>').join('')}
    <p>已读 ${source.size} 个文件 · ${trials.length} 条尝试 · ${trials.filter((t) => t.conflict).length} 条本地摘要不符。共享看板仅保留回顾所需字段。</p>
    <div class="archive">${main
      .sort()
      .map((x) => sourceLink(x))
      .join('')}</div>
    <p class="note">各 Agent 的嵌套工作流和 LLM 调用可在成员工作记录中查阅。</p>${go(2, '查看协作记录')}`,
  );
}
function importRuns() {
  const input = $('folder');
  input.value = '';
  input.click();
}
$('folder').onchange = async function () {
  const groups = new Map(),
    pattern = new RegExp('^' + data.pattern + '$');
  for (const file of this.files) {
    const path = file.webkitRelativePath.split('/');
    const take = path.findIndex((p) => ['nested_workflows', 'llm_calls', 'deliverable'].includes(p));
    const start = take < 0 ? path.length - 1 : take;
    const key = path.slice(start).join('/'),
      folder = path.slice(0, start).join('/');
    if (!pattern.test(key)) continue;
    if (!groups.has(folder)) groups.set(folder, new Map());
    groups.get(folder).set(key, file);
  }
  const selected = [...groups].filter(([, m]) =>
    ['shared_board.json', 'attempts.jsonl', 'verdict.json'].some((k) => m.has(k)),
  );
  if (!selected.length)
    return notice('未找到实验文件，请选择包含 attempts.jsonl 或 shared_board.json 的目录');
  try {
    notice('正在读取本地文件…');
    const additions = [];
    for (const [name, files] of selected) {
      const record = { name: name.split('/').at(-1), files: {} };
      await Promise.all(
        [...files].map(async ([key, file]) => {
          let raw = await file.text();
          if (key === 'shared_board.json') {
            try {
              const b = JSON.parse(raw);
              raw = JSON.stringify(Object.fromEntries(data.board.map((k) => [k, b[k]])));
            } catch {
              raw = 'invalid';
            }
          }
          record.files[key] = raw;
        }),
      );
      additions.push(record);
    }
    for (const a of additions) {
      const index = runs.findIndex((r) => r.name === a.name);
      if (index >= 0) runs.splice(index, 1);
      runs.unshift(a);
    }
    loadRun(0);
    notice('已载入 ' + additions.length + ' 组记录，仅本次页面有效');
    if (additions.length > 1) chooseRun();
  } catch {
    notice('无法读取所选文件，请检查目录权限');
  }
};
function chooseRun() {
  show(
    '切换实验',
    runs
      .map(({ name, files }, i) => {
        let b = {};
        try {
          b = JSON.parse(files['shared_board.json']) || {};
        } catch {}
        return btn(
          'run:' + i,
          `<div><b>${esc(b.model_name || name)}</b><small>${esc(name)} · ${esc(b.status || '快照')}</small></div>${run.name === name ? icon('check') : icon('right')}`,
          'choose',
        );
      })
      .join('') + btn('folder', icon('folder') + '载入其他目录', 'outline bottom'),
  );
}
function csv() {
  const rows = filtered();
  if (!rows.length) return notice('当前筛选没有记录');
  const table = [
    [
      'seq_id',
      'agent_id',
      'req_id',
      'topic',
      'hypothesis',
      'result',
      'apply_mode',
      'finished_ts',
      'queue_wait_sec',
      'gpu_eval_sec',
      'before_tok_s',
      'after_tok_s',
      'speedup_pct',
      'wave_ms',
      'git_commit',
      'reject_reason',
      'source',
      'line',
    ],
    ...rows.map((t) => [
      t.seq_id,
      t.agent_id,
      t.req_id,
      t.topic,
      t.hypothesis,
      results[t.result],
      t.apply_mode,
      t.finished_ts,
      t.wait,
      t.gpu_eval_sec,
      t.before_tok_s,
      t.after_tok_s,
      num(t.after_tok_s) ? t.speedup_pct : null,
      t.tel.wave_ms,
      t.git_commit,
      t.reject_reason,
      t.file,
      t.line,
    ]),
  ];
  const escape = (v) =>
    '"' +
    (typeof v === 'string' && /^\s*[=+@-]/.test(v) ? "'" : '') +
    String(v ?? '').replaceAll('"', '""') +
    '"';
  const blob = new Blob(['\ufeff' + table.map((row) => row.map(escape).join(',')).join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = run.name + '-trials.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function toggleChoice(n) {
  if (chosen.includes(n)) chosen = chosen.filter((x) => x !== n);
  else if (chosen.length < 2) chosen.push(n);
  else notice('已选两轮，请先移除其中一轮');
  if ($('results')) $('results').innerHTML = filterBody();
}
function startPlayer() {
  if (tab !== 0) navigate(0);
  pause();
  axis = run.trials.every((t) => t.finished_ts) ? 1 : 0;
  render();
  playable.at = 0;
  $('player').innerHTML = `<div class="wrap"><div id="now"></div><div class="transport">
    ${btn('prev', icon('left'), 'bare', '上一次尝试')}${btn('pause', icon('pause', 16), 'primary', '播放或暂停')}${btn('next', icon('right'), 'bare', '下一次尝试')}
    <time id="position"></time><input id="seek" type="range" min="0" max="${run.span}" step=".01" value="0" aria-label="搜索时间">
    <time>${mmss(run.span)}</time>${select(
      'rate',
      [1, 5, 15, 30, 60, 120].map((x) => [x, x + '×']),
      playable.rate,
      '回放速度',
    )}${btn('stop', icon('close'), 'bare', '退出回放')}</div></div>`;
  document.body.classList.add('playing');
  play();
  $('plot')?.scrollIntoView({ block: 'center' });
}
function tick() {
  const ts = run.start + playable.at;
  const t = run.trials.filter((x) => x.finished_ts <= ts).at(-1),
    best = run.wins.filter((x) => x.finished_ts <= ts).at(-1)?.after_tok_s ?? run.base;
  $('position').textContent = mmss(playable.at);
  $('seek').value = playable.at;
  const active = run.trials.find((x) => x.started?.ts <= ts && x.finished_ts > ts);
  $('now').innerHTML =
    `<b>${fmt(best)} tok/s</b> ${t ? roundLink(t) + pill(t) + ' ' + esc(t.title) : '基线已锁定'}${active ? '<strong>评测中 · ' + esc(shortId(active.agent_id)) + '</strong>' : ''}`;
  const fraction = playable.at / run.span;
  document.body.style.setProperty('--progress', fraction * 100 + '%');
  const el = $('plot');
  if (el)
    el.style.setProperty(
      '--cursor',
      49 +
        (el.clientWidth - 64) *
          (axis ? fraction : (t?.seq_id || 0) / (run.trials.at(-1).seq_id + 0.35)) +
        'px',
    );
  if (playable.at >= run.span) pause();
}
function play() {
  if (playable.at >= run.span) playable.at = 0;
  document.querySelector('#player [data-action="pause"]').innerHTML = icon('pause', 16);
  tick();
  let prev = performance.now();
  playable.timer = setInterval(() => {
    const now = performance.now();
    playable.at = Math.min(run.span, playable.at + ((now - prev) * playable.rate) / 1000);
    prev = now;
    tick();
  }, 100);
}
function pause() {
  clearInterval(playable.timer);
  playable.timer = null;
  const btn = document.querySelector('#player [data-action="pause"]');
  if (btn) btn.innerHTML = icon('play', 16);
}
function stop() {
  pause();
  $('player').innerHTML = '';
  document.body.classList.remove('playing');
}
function stepRound(dir) {
  pause();
  const ts = run.start + playable.at;
  const target =
    dir > 0
      ? run.trials.find((t) => t.finished_ts > ts + 0.001)
      : run.trials.filter((t) => t.finished_ts < ts - 0.001).at(-1);
  playable.at = target ? target.finished_ts - run.start : dir > 0 ? run.span : 0;
  tick();
}
function help() {
  show(
    '阅读指南',
    `<h3>从搜索开始回看 RSI</h3><p>时间轴以 search_started_ts 为零点，缺失时使用看板启动时间或最早尝试。初始化和基线校准通常在搜索之前。日期和绝对时间使用 UTC。</p>
  <h4>如何阅读曲线</h4><p>绿色阶梯表示已采纳版本。紫点仅表示有全量吞吐结果的候选，虚线用于连接样本。彩色条对应所有已记录尝试。点击圆点、色块或里程碑可查看实施、测量与证据。按时间时并发事件可能重叠，可切回按轮次。</p>
  <h4>如何解读指标</h4><p>相对增益以评测前最优为对照，累计提升以初始基线为对照。短输入探测和 MatchedWave 用于诊断或初筛。准确性结果限于记录声明的范围。GPU 锁占用率是调度锁持有时间占比，无法表示硬件计算利用率。</p>
  <h4>如何核查关联</h4><p>全局轮次 R 使用 seq_id，调度事件通过 req_id 串联。Agent 本地轮次取自请求 ID，另核对实现摘要。Gen 是工作流演进代次。不同计数互相独立。技术方向根据符号与参数归类。</p>
  <h4>如何复用</h4><p>点击模型名切换快照。载入包含 shared_board.json 或 attempts.jsonl 的单次运行目录，文件仅在浏览器本地处理。导出的 CSV 遵循当前迭代筛选。</p>`,
  );
}
document.addEventListener('click', (e) => {
  if (e.target.matches('[data-compare]')) return;
  const target = e.target.closest('[data-action]');
  if (!target) return;
  $('tip').hidden = true;
  const [action, value] = target.dataset.action.split(':');
  const n = +value;
  switch (action) {
    case 'folder':
      importRuns();
      break;
    case 'help':
      help();
      break;
    case 'tab':
      if (run) navigate(n);
      break;
    case 'run':
      loadRun(n);
      break;
    case 'runs':
      chooseRun();
      break;
    case 'archive':
      archive();
      break;
    case 'close':
      dialog.close();
      break;
    case 'back':
      stack.pop();
      displayDialog();
      break;
    case 'snapshot':
      show(
        '角色快照',
        code(run.telemetry.filter((x) => Array.isArray(x.active_specialist_roles) && num(x.ts))[n]),
      );
      break;
    case 'zoom':
      zoom = !zoom;
      render();
      if ($('seek')) tick();
      break;
    case 'axis':
      if (n && run.trials.some((t) => !t.finished_ts)) return notice('时间记录不完整，请按轮次浏览');
      axis = n;
      render();
      if ($('seek')) tick();
      break;
    case 'trial':
      show('R' + n + ' · 迭代详情', trialView(run.byId.get(n)), target.textContent.includes('一轮'));
      break;
    case 'baseline':
      show(
        '基线与工作负载',
        kv([
          ['吞吐', fmt(run.base) + ' tok/s'],
          ['延迟', fmt(run.b.baseline_ms) + ' ms'],
          ['版本', esc(run.b.base_commit)],
        ]) +
          code(run.protocol) +
          sourceLink('baseline_measurements.json'),
      );
      break;
    case 'verdict':
      show(
        '最终结果',
        code(
          run.source.get('verdict.json') || { status: run.b.status, stop_reason: run.b.stop_reason },
        ) +
          '<div class="files">' +
          sourceLink('deliverable/VERIFICATION_REPORT.json') +
          sourceLink('deliverable/engine.patch') +
          '</div>',
      );
      break;
    case 'source':
      show(value, code(run.source.get(value)));
      break;
    case 'agent':
      show(run.agents[n], agentView(run.agents[n]));
      break;
    case 'role':
    case 'result':
    case 'topic':
      filters = resetFilters();
      filters[action] =
        action === 'role'
          ? run.roles[n]
          : action === 'topic'
            ? unique(run.trials.map((t) => t.topic))[n]
            : value;
      navigate(1);
      break;
    case 'reset':
      filters = resetFilters();
      render();
      break;
    case 'clear':
      chosen = [];
      $('results').innerHTML = filterBody();
      break;
    case 'mark':
      toggleChoice(n);
      dialog.close();
      navigate(1);
      if (chosen.length === 2) show('轮次对比', compareView());
      break;
    case 'compare':
      chosen.length === 2 ? show('轮次对比', compareView()) : notice('勾选两条迭代记录进行对比');
      break;
    case 'csv':
      csv();
      break;
    case 'play':
      startPlayer();
      break;
    case 'pause':
      playable.timer ? pause() : play();
      break;
    case 'stop':
      stop();
      break;
    case 'next':
      stepRound(1);
      break;
    case 'prev':
      stepRound(-1);
      break;
  }
});
document.addEventListener('input', (e) => {
  const el = e.target;
  if (Object.hasOwn(filters, el.id)) {
    filters[el.id] = el.value;
    $('results').innerHTML = filterBody();
  }
  if (el.dataset.compare) toggleChoice(+el.dataset.compare);
  if (el.id === 'eventKind') {
    eventFilter = el.value;
    $('events').innerHTML = eventList();
  }
  if (el.id === 'seek') {
    pause();
    playable.at = +el.value;
    tick();
  }
  if (el.id === 'rate') playable.rate = +el.value;
});
document.addEventListener('pointermove', (e) => {
  const t = run?.byId.get(+e.target.dataset.trial),
    tip = $('tip');
  if (!t || dialog.open) {
    tip.hidden = true;
    return;
  }
  tip.innerHTML = `<div class="between"><b>R${t.seq_id} · ${elapsed(t.finished_ts)}</b>${pill(t)}</div>
    <p>${esc(t.title)}</p>${esc(shortId(t.agent_id))} · ${num(t.after_tok_s) ? fmt(t.after_tok_s) + ' tok/s · ' + pct(t.speedup_pct) : sec(t.gpu_eval_sec)}`;
  tip.hidden = false;
  tip.style.left = Math.max(6, Math.min(e.clientX + 13, innerWidth - tip.offsetWidth - 10)) + 'px';
  tip.style.top =
    (e.clientY + tip.offsetHeight + 20 > innerHeight
      ? e.clientY - tip.offsetHeight - 12
      : e.clientY + 14) + 'px';
});
window.addEventListener('resize', () => {
  plot();
  if ($('seek')) tick();
});
window.addEventListener('scroll', () => ($('tip').hidden = true));
loadRun(0);
