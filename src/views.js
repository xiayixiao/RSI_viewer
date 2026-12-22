function table(items, compare = true) {
  if (!items.length) return empty('没有符合条件的记录');
  return `<div class="scroll"><table><thead><tr>${compare ? '<th></th>' : ''}<th>轮次</th><th>完成时间</th><th>Agent</th><th>技术方案</th><th>评测耗时</th><th>实测 tok/s</th><th>相对增益</th><th>决策</th><th></th></tr></thead>
    <tbody>${items
      .map(
        (t) => `<tr data-action="trial:${t.seq_id}">
      ${compare ? `<td><input aria-label="对比 R${t.seq_id}" type="checkbox" data-compare="${t.seq_id}" ${chosen.includes(t.seq_id) ? 'checked' : ''}></td>` : ''}
      <td>${btn('trial:' + t.seq_id, 'R' + t.seq_id, 'link')}</td><td>${elapsed(t.finished_ts)}</td>
      <td title="${esc(t.agent_id)}">${esc(shortId(t.agent_id))}</td>
      <td class="hyp" title="${esc(t.hypothesis)}"><b>${esc(t.topic)}</b><small>${esc(t.title)}</small></td>
      <td>${sec(t.gpu_eval_sec)}</td><td>${fmt(t.after_tok_s)}</td>
      <td class="${t.speedup_pct > 0 ? 'pos' : ''}">${num(t.after_tok_s) ? pct(t.speedup_pct) : '—'}</td><td>${pill(t)}</td><td>${icon('right', 14)}</td>
    </tr>`,
      )
      .join('')}</tbody></table></div>`;
}
function filtered() {
  const q = filters.query.trim().toLowerCase();
  return run.trials.filter(
    (t) =>
      (!filters.role || t.role === filters.role) &&
      (!filters.agent || t.agent_id === filters.agent) &&
      (!filters.topic || filters.topic === t.topic) &&
      (!filters.result || filters.result === t.result) &&
      (/^r\d+$/.test(q) ? 'r' + t.seq_id === q : t.search.includes(q)),
  );
}
function filterBody() {
  const items = filtered();
  return `<div class="between resultCount"><span>显示 ${items.length} / ${run.trials.length} 条 · 时间自搜索开始计</span>
    <div class="row">${chosen.length ? btn('clear', '清空', 'link') : ''}${btn('compare', icon('compare', 15) + '对比轮次 (' + chosen.length + '/2)', 'outline small')}${btn('csv', icon('export', 15) + '导出 CSV', 'outline small')}</div></div>${table(items)}`;
}
function records() {
  const pairs = (xs) => xs.map((x) => [x, x]);
  return section(
    '迭代记录',
    `<div class="filters"><label class="search">${icon('search')}<input type="search" id="query" value="${esc(filters.query)}" placeholder="搜索轮次、代码、提交、失败原因" aria-label="搜索"></label>
    ${select('role', [['', '全部角色'], ...pairs(run.roles)], filters.role, '角色')}
    ${select('agent', [['', '全部 Agent'], ...run.agents.map((id) => [id, shortId(id)])], filters.agent, 'Agent')}
    ${select('topic', [['', '全部技术方向'], ...pairs(unique(run.trials.map((t) => t.topic)))], filters.topic, '技术方向')}
    ${select('result', [['', '全部决策'], ...Object.entries(results).filter(([k]) => run.trials.some((t) => t.result === k))], filters.result, '决策')}
    ${btn('reset', '重置', 'link')}</div><div id="results">${filterBody()}</div>`,
  );
}
const fields = [
  ['决策', pill],
  ['Agent', (t) => esc(t.agent_id)],
  ['方案', (t) => esc(t.title)],
  ['实施方式', (t) => esc(t.apply_mode)],
  ['提交时版本', (t) => esc(t.enqueue?.source_commit || '—')],
  ['排队', (t) => sec(t.wait)],
  ['GPU 评测', (t) => sec(t.gpu_eval_sec)],
  ['短输入探测 · ms', (t) => fmt(t.tel.probe_ms)],
  ['MatchedWave · ms', (t) => fmt(t.tel.wave_ms)],
  ['全量耗时 · ms', (t) => fmt(t.after_ms)],
  ['当时最优 · tok/s', (t) => fmt(t.before_tok_s)],
  ['候选 · tok/s', (t) => fmt(t.after_tok_s)],
  ['相对增益', (t) => (num(t.after_tok_s) ? pct(t.speedup_pct) : '—')],
  ['数值检查', (t) => esc(t.tel.accuracy_check || '—')],
  ['提交 / 拒绝原因', (t) => esc(t.git_commit || t.reject_reason || '—')],
];
function compareView() {
  const pair = chosen.map((n) => run.byId.get(n));
  return `<table class="compare"><thead><tr><th>指标</th>${pair.map((t) => '<th>' + roundLink(t) + '</th>').join('')}</tr></thead><tbody>
    ${fields.map(([name, fn]) => '<tr><td>' + name + '</td>' + pair.map((t) => '<td>' + fn(t) + '</td>').join('') + '</tr>').join('')}</tbody></table>`;
}
function workflowView(local) {
  const docs = local.docs,
    invest = docs.investigation_report,
    impl = docs.implement_output;
  return `<p>${esc(invest?.decision?.summary || invest?.stop_reason || '无调查摘要')}</p>
    ${docs.analyze_output?.mode ? '<p class="note">分析模式 · ' + esc(docs.analyze_output.mode) + '</p>' : ''}
    ${impl?.mechanism ? `<h4>实现机制</h4><p>${esc(impl.mechanism)}</p>` : ''}
    ${list(impl?.fleet_actions).length ? fold('协作提议', code(impl.fleet_actions)) : ''}
    <div class="files">${local.paths.map((p) => sourceLink(p, p.split('/').pop())).join('')}</div>`;
}
function decision(t) {
  if (t.accepted)
    return (
      '全量吞吐从 ' +
      fmt(t.before_tok_s) +
      ' 提升至 ' +
      fmt(t.after_tok_s) +
      ' tok/s，更新基线至 ' +
      esc(t.git_commit || '新版本') +
      '。'
    );
  if (t.result === 'full') {
    const threshold = t.reject_reason.match(/<\s*(\+?[\d.]+%)/)?.[1];
    return (
      '全量增益 ' +
      pct(t.speedup_pct) +
      (threshold ? '，低于采纳门槛 ' + esc(threshold) : '，未达到采纳门槛') +
      '。保留原基线。'
    );
  }
  return (
    {
      pre: '请求在预检阶段被拦截，未进入 GPU 评测。',
      test: '单元测试未通过，不能据此判断吞吐收益。',
      swap: '热替换失败，未取得完整测量。',
      wave: 'MatchedWave 初筛未通过，没有全量吞吐结果。',
      error: '运行被中断或发生异常，请查看原始原因。',
    }[t.result] || results[t.result]
  );
}
function trialView(t) {
  const { trials, byId, source } = run,
    idx = trials.indexOf(t),
    a = t.tel,
    r = t.req;
  const versions = trials.filter((x) => x.seq_id < t.seq_id && x.accepted);
  const prior = versions.at(-1);
  const prev = prior?.git_commit || run.b.base_commit;
  const matches = trials.filter((x) => x.topic === t.topic && x !== t);
  const raw = t.line
    ? source.get(t.file).find((x) => x.line === t.line)?.data
    : list(run.b[t.accepted ? 'accepted_ledger' : 'rejected_recent']).find((x) => x.seq_id === t.seq_id);
  const mutations = [
    'launch_updates',
    'env_updates',
    'prefill_launch_updates',
    'decode_launch_updates',
  ].filter((k) => Object.keys(obj(r[k])).length);
  const edits = list(r.edits).length ? r.edits : r.search_code ? [r] : [];
  const phase = Object.entries(obj(a.phases_sec));
  return `<div class="between">${pill(t)}<div class="row">${idx ? btn('trial:' + trials[idx - 1].seq_id, icon('left', 14) + '上一轮', 'outline small') : ''}
    ${trials[idx + 1] ? btn('trial:' + trials[idx + 1].seq_id, '下一轮' + icon('right', 14), 'outline small') : ''}</div></div>
    <h3>${esc(t.hypothesis || t.title)}</h3><small>${esc(t.agent_id)} · 本地轮次 ${t.localNum ?? '—'} · ${elapsed(t.finished_ts)} / ${clock(t.finished_ts)} UTC</small>
    <div class="callout ${t.accepted ? 'good' : ''}">${decision(t)}${t.reject_reason ? code(t.reject_reason) : ''}</div>
    <h4>基线与测量</h4>${kv([
      [
        '评测前基线',
        (prior ? roundLink(prior) + ' ' : '') +
          esc(prev || '—') +
          ' · ' +
          fmt(t.before_tok_s) +
          ' tok/s',
      ],
      ['候选吞吐', fmt(t.after_tok_s) + ' tok/s'],
      ['全量延迟', fmt(t.after_ms) + ' ms'],
      ['短输入探测', fmt(a.probe_ms) + ' ms'],
      ['MatchedWave', fmt(a.wave_ms) + ' ms'],
      ['对照波次', fmt(a.best_wave_ms) + ' ms'],
      ['数值检查', esc(a.accuracy_check || '未记录')],
      ['应用方式', esc(t.apply_mode)],
    ])}
    <h4>请求与执行</h4>${kv([
      ['请求 ID', esc(t.req_id || '—')],
      ['入队源版本', esc(t.enqueue?.source_commit || '—')],
      ['排队等待', sec(t.wait)],
      ['评测耗时', sec(t.gpu_eval_sec)],
      [
        '调度开始 → 完成',
        t.started
          ? elapsed(t.started.ts) +
            ' → ' +
            elapsed(t.finished_ts) +
            ' · ' +
            sec(t.finished_ts - t.started.ts)
          : '—',
      ],
      ['评测层级', esc(r.resolved_eval_tier || '—')],
    ])}
    ${phase.length ? fold('分阶段耗时', phase.map(([k, v]) => `<div class="phase"><small>${esc(k)}</small><div class="track"><div style="width:${(100 * v) / (sum(phase.map((p) => p[1])) || 1)}%"></div></div>${fmt(v, 3)} s</div>`).join('')) : ''}
    ${t.events.length ? fold('调度日志 · scheduler_events.jsonl', code(t.events)) : ''}
    <h4>调查与实现</h4>
    ${t.impl && t.impl !== t.local?.docs.implement_output ? '<p class="callout">最终请求匹配同轮修复版本。初稿与修复文件均可在下方核查。</p><p>' + esc(t.impl.mechanism) + '</p>' : ''}
    ${t.local ? workflowView(t.local) : `<p class="note">${t.conflict ? '同名本地轮次的实现摘要不匹配，可能已被重启后的记录覆盖。已断开关联。' : '没有可核对的本地实现记录。'} 以下以全局请求为准。</p>`}
    ${mutations.map((k) => fold('参数更新 · ' + k, code(r[k]), true)).join('')}
    ${edits.map((e) => fold(icon('code') + ' ' + esc(e.symbol_name || e.file_path), `<p>${esc(e.file_path)}</p><small>替换前</small>${code(e.search_code)}<small>替换后</small>${code(e.replace_code)}`)).join('')}
    ${r.unit_test_code ? fold('单元测试 / 验证计划', code(r.unit_test_code)) : ''}
    ${matches.length ? '<h4>同方向尝试 · ' + esc(t.topic) + '</h4><div class="row wrapline">' + matches.map(roundLink).join('') + '</div>' : ''}
    <h4>记录来源</h4>
    ${t.accepted && run.protocol.quality_scope ? '<p class="note">数值检查范围 · ' + esc(run.protocol.quality_scope) + '</p>' : ''}
    ${t.journal ? fold('共享日志 · task_notes.json', code(t.journal)) : ''}
    ${fold(t.file + (t.line ? ' · 第 ' + t.line + ' 行' : ''), code(raw))}
    ${btn('mark:' + t.seq_id, icon('compare') + (chosen.includes(t.seq_id) ? '移出对比' : '加入对比'), 'outline bottom')}`;
}
const steps = ['性能剖析', '调查分析', '实现提案', '预检修复', '独占评测', '决策回写'];
function collaboration() {
  const { calls, locals, scheduler, pending, agents, trials } = run;
  const pipeline = steps
    .map((s, i) => `<div><small>0${i + 1}</small>${s}</div>`)
    .join(icon('right', 14));
  const cards = agents
    .map((id, i) => {
      const group = trials.filter((t) => t.agent_id === id),
        l = locals.filter((x) => x.agent === id),
        c = calls.filter((x) => x.agent_id === id);
      return btn(
        'agent:' + i,
        `<div class="between"><b>${esc(shortId(id))}</b>${icon('right', 14)}</div>
      <small>${l.length} 本地目录 · ${c.length} 次调用 · ${group.length} 次提交</small><div class="row wrapline">${group.map((t) => `<i class="mark ${t.result}"></i>`).join('')}</div>`,
        'agentCard',
      );
    })
    .join('');
  return (
    section(
      '并行工作流',
      `<div class="pipeline">${pipeline}</div>
    <p>各 Agent 并行读取剖析结果和共享任务笔记。分析与实现可以合并，预检失败可在同轮修复。调度器串行验证候选，采纳后更新基线并共享线索，拒绝则保留原版本。</p>
    <div class="facts">${[
      ['本地轮次目录', locals.length],
      ['LLM 返回', calls.length],
      ['候选入队', scheduler.filter((e) => e.event === 'enqueued').length],
      ['开始调度', scheduler.filter((e) => e.event === 'started').length],
      ['未见尝试结果', pending.length],
    ]
      .map(([s, n]) => `<span>${s} <b>${n}</b></span>`)
      .join('')}</div>`,
    ) +
    lanes(true) +
    fleetMatrix() +
    section(
      '成员工作记录',
      `<div class="agentGrid">${cards}</div>
    ${pending.length ? fold('仅见入队、无尝试结果 · ' + pending.length, code(pending)) : ''}
    ${fold('调度器原始事件', code(scheduler))}`,
      sourceLink('workflow_evolution_state.json', '工作流状态'),
    ) +
    section('协调与分工', missions())
  );
}
function missions() {
  const actions = run.assignments;
  if (!actions.length) return empty('未见分工提议');
  return (
    '<p class="note">看板只保留近期成员事件及原因的前 160 个字符。按动作、目标和保留原文唯一匹配。后续轮次按该 ID 在任期间的请求创建时间关联。</p>' +
    actions
      .map(({ a, l, match, followups }) => {
        const index = run.agents.indexOf(match?.agent_id);
        const label = match ? elapsed(match.ts) + ' · 看板匹配 ' + esc(match.agent_id) : '仅见提议';
        const link = index >= 0 ? btn('agent:' + index, label, 'link') : '<small>' + label + '</small>';
        return `<div class="event"><div>${l.seq ? roundLink(run.byId.get(l.seq)) : '本地 ' + l.n}</div>
        <div><b>${esc(shortId(l.agent))} → ${a.op === 'spawn' ? '增派' : '移除'} ${esc(a.agent_id || a.role)}</b>
        ${link}<p>${esc(a.mission || a.reason)}</p>
        ${followups?.length ? '<div class="row wrapline">后续尝试 ' + followups.map(roundLink).join('') + '</div>' : ''}</div></div>`;
      })
      .join('')
  );
}
function agentView(id) {
  const trials = run.trials.filter((t) => t.agent_id === id),
    calls = run.calls.filter((c) => c.agent_id === id);
  const locals = run.locals.filter((x) => x.agent === id);
  return `<h3>${role(run.agentRole(id))}</h3><p>${calls.length} 次调用 · ${fmt(sum(calls.map((c) => c.usage?.total_tokens)), 0)} tokens · ${trials.length} 次全局尝试</p>
    <div class="row wrapline">${trials.map(roundLink).join('')}</div><h4>本地工作流</h4>
    <p class="note">本地编号可在重启后复用。这里只展示留存目录，按实现摘要与全局请求匹配。弃权文件也可能来自同名目录的早期尝试。</p>
    ${locals
      .map((l) =>
        fold(
          '本地 ' +
            pad(l.n) +
            ' · ' +
            (l.seq ? 'R' + l.seq : '未关联') +
            ' · ' +
            esc(l.docs.implement_output?.summary || l.docs.investigation_report?.status || '未完成'),
          (l.seq ? roundLink(run.byId.get(l.seq)) : '') + workflowView(l),
        ),
      )
      .join('')}
    ${fold('LLM 调用记录 · ' + calls.length, calls.map((c) => '<p>' + sourceLink(c.path, elapsed(c.ts) + ' · ' + c.usage?.total_tokens + ' tokens · ' + c.finish_reason) + '</p>').join(''))}
    ${fold('角色调整记录', code(run.history.filter((e) => e.agent_id === id)))}`;
}
function eventList() {
  return (
    run.history
      .filter((e) => !eventFilter || e.kind === eventFilter)
      .map((e) => {
        const t = run.wins.find((t) => t.git_commit && t.git_commit === e.commit);
        return `<div class="event"><time>${elapsed(e.ts)}<small>${e.generation ? 'Gen ' + esc(e.generation) : '看板'}</small></time>
    <div><b>${esc(eventNames[e.kind] || e.kind)} · ${esc(e.agent_id)}</b> ${t ? roundLink(t) : ''}<p>${esc(e.detail)}</p></div></div>`;
      })
      .join('') || empty('没有工作流事件')
  );
}
function evolutionView() {
  const { trials, wins, notes, profiles, workflow } = run;
  const topics = unique(trials.map((t) => t.topic));
  const distribution = Object.entries(results)
    .map(([k, label]) => {
      const count = trials.filter((t) => t.result === k).length;
      return count
        ? btn(
            'result:' + k,
            `<span>${label}</span><div class="track"><div class="${k}" style="width:${(count / trials.length) * 100}%"></div></div><b>${count}</b>`,
            'distribution',
          )
        : '';
    })
    .join('');
  const topicsHTML = topics
    .map((topic, i) => {
      const group = trials.filter((t) => t.topic === topic);
      return `<div class="thread">${btn('topic:' + i, esc(topic) + icon('right', 13), 'link')}<div class="row wrapline">${group.map(roundLink).join('')}</div></div>`;
    })
    .join('');
  const notesHTML = ['confirmed_facts', 'open_clues']
    .map(
      (k, i) =>
        `<h4>${i ? '待验证线索' : '采纳事实'}</h4>${(Array.isArray(notes[k]) ? notes[k] : []).map((v) => '<p>' + esc(v) + '</p>').join('')}`,
    )
    .join('');
  const historyFilter = select(
    'eventKind',
    [['', '全部事件'], ...unique(run.history.map((e) => e.kind)).map((k) => [k, eventNames[k] || k])],
    eventFilter,
    '事件类型',
  );
  return (
    insights() +
    `<div class="topGrid">${section('技术方向与尝试路径', '<p class="note">按修改符号和启动参数归组。同组表示技术方向相近，点击轮次核对具体改动。</p>' + topicsHTML)}
    <div>${section('决策分布', distribution || empty('暂无记录'))}${section('基线更新', wins.map((t) => btn('trial:' + t.seq_id, `<b>R${t.seq_id} · ${esc(t.git_commit)}</b><p>${esc(t.title)} · ${pct(t.speedup_pct)}</p>`, 'commit')).join('') || empty('没有采纳记录'))}</div></div>
    ${section('工作流演进', `<div class="eventList" id="events">${eventList()}</div>`, historyFilter)}
    ${section('共享记忆', notesHTML + fold('演进约束', code(workflow.evolved_guardrails || [])) + fold('场景经验 · ' + run.experience.length, code(run.experience)), sourceLink('task_notes.json', '共享笔记'))}
    ${
      profiles.length
        ? section(
            '热点快照',
            '<p class="note">占比以记录到的设备事件耗时之和为分母，不能直接推断端到端加速。</p><div class="profileGrid">' +
              profiles
                .map(
                  (p) =>
                    '<div>' +
                    sourceLink(p.path) +
                    list(p.hotspots)
                      .slice(0, 5)
                      .map(
                        (h) =>
                          `<div class="between hotspot"><span title="${esc(h.kernel)}">${esc(h.kernel)}</span><b>${fmt(h.share_pct)}%</b></div>`,
                      )
                      .join('') +
                    '</div>',
                )
                .join('') +
              '</div>',
          )
        : ''
    }`
  );
}

// Show observations only at recorded times. Rows are snapshots, not inferred lifetimes.
function fleetMatrix() {
  const { telemetry } = run;
  const samples = telemetry.filter((x) => Array.isArray(x.active_specialist_roles) && num(x.ts));
  if (!samples.length) return '';
  const roles = unique(samples.flatMap((x) => x.active_specialist_roles));
  const counts = (r) => samples.map((s) => s.active_specialist_roles.filter((x) => x === r).length);
  const top = roles.slice().sort((a, b) => Math.max(...counts(b)) - Math.max(...counts(a)))[0];
  if (!top) return '';
  const peak = Math.max(...counts(top));
  const tick = (s, i) =>
    i === 0 || i === samples.length - 1 || (i % 6 === 0 && i < samples.length - 2) ? elapsed(s.ts) : '';
  return section(
    '专家角色变化',
    `<p>共 ${samples.length} 个快照。${role(top)}专家由首个快照的 ${counts(top)[0]} 名变为末次的 ${counts(top).at(-1)} 名，峰值 ${peak} 名。</p>
    <div class="scroll"><div class="matrix" style="--cols:${samples.length}">
      <b>角色</b>${samples.map((s, i) => `<time>${tick(s, i)}</time>`).join('')}
      ${roles
        .map(
          (r) =>
            `<span>${role(r)}</span>` +
            counts(r)
              .map((n, i) =>
                btn(
                  'snapshot:' + i,
                  n || '',
                  'heat h' + Math.min(4, n),
                  elapsed(samples[i].ts) + ' · Gen ' + samples[i].generation + ' · ' + r + ' × ' + n,
                ),
              )
              .join(''),
        )
        .join('')}
    </div></div><p class="note">每列为一次遥测采样，按记录顺序等距排列。数字为在岗专家数，空白为 0。点击格子核对该时刻的角色、版本增益和演进代次。</p>`,
    sourceLink('evolution_telemetry.jsonl', '遥测明细'),
  );
}
function insights() {
  const { trials, wins, base, best, history } = run;
  if (!trials.length) return '';
  const blocks = [];
  const add = (name, description, links) =>
    blocks.push(
      `<article><h4>${esc(name)}</h4><p>${description}</p><div class="row wrapline">${links}</div></article>`,
    );
  const first = wins[0],
    last = wins.at(-1);
  if (first && num(first.after_tok_s) && best > base) {
    const gain = first.after_tok_s - base;
    const gen = history.find((e) => e.commit && e.commit === first.git_commit)?.generation;
    add(
      '第一次基线更新',
      `${role(first.role)}在 R${first.seq_id} 带来 ${fmt(gain)} tok/s 的提升，约占最终净增量的 ${fmt((100 * gain) / (best - base), 1)}%。${gen ? 'Gen ' + esc(gen) + ' 将新基线写入共享线索。' : ''}`,
      roundLink(first) + esc(first.title),
    );
  }
  const near = trials.find((t) => t.result === 'full' && t.speedup_pct > 0);
  if (near)
    add(
      '吞吐增加仍被拒绝',
      `R${near.seq_id} 的全测结果为 ${fmt(near.after_tok_s)} tok/s。${decision(near)}`,
      roundLink(near) + esc(near.topic),
    );
  const guard = history.find((e) => e.kind === 'hot_swap_guardrail_added');
  if (guard) {
    const swaps = trials.filter((t) => t.agent_id === guard.agent_id && t.result === 'swap');
    add(
      '热替换规则调整',
      `Gen ${esc(guard.generation)} 记录了新的热替换约束。${esc(guard.detail)}`,
      swaps.map(roundLink).join('') + sourceLink('workflow_evolution_state.json', '查看规则'),
    );
  }
  if (last && trials.at(-1).seq_id > last.seq_id) {
    const after = trials.filter((t) => t.seq_id > last.seq_id);
    const also = after.filter((t) => t.topic === last.topic);
    const gen = history.find((e) => e.commit && e.commit === last.git_commit)?.generation;
    add(
      '最后一次采纳之后',
      `R${last.seq_id} 在 ${elapsed(last.finished_ts)} 达到 ${fmt(last.after_tok_s)} tok/s。${gen ? 'Gen ' + esc(gen) + ' 再次共享基线。' : ''}其后 ${after.length} 条尝试中，${after.filter((t) => num(t.after_tok_s)).length} 条有全量结果，${also.length} 条继续探索同一方向。`,
      [last, ...also].map(roundLink).join(''),
    );
  }
  return blocks.length
    ? section(
        '关键决策回顾',
        '<div class="insightGrid">' + blocks.join('') + '</div>',
        sourceLink('verdict.json', '最终结论'),
      )
    : '';
}
