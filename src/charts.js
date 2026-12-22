function overview() {
  if (!run.trials.length)
    return (
      metrics() +
      section(
        '实验状态',
        `<p>${esc(run.b.stop_reason || run.v.stop_reason || '没有可用的迭代明细')}</p>${sourceLink('shared_board.json')}`,
      )
    );
  return (
    metrics() +
    `<div class="topGrid">${section(
      '吞吐量演进',
      `<div class="between legends">${legend([['step', '已采纳最优'], ['dot', '全量实测'], ...(zoom ? [] : [['dash', '初始基线']])])}<div class="row"><small>tok/s</small>${run.wins.length ? btn('zoom', icon('search', 13) + (zoom ? '恢复基线' : '放大全测'), 'link') : ''}</div></div>
    <div id="plot"></div><div class="chartFooter">${legend([
      ['win', '采纳'],
      ['full', '全测未达标'],
      ['wave', '初筛未过'],
      ['pre', '预检拦截'],
      ['error', '测试 / 运行失败'],
    ])}</div>`,
      `<div class="seg">${['按轮次', '按时间'].map((s, i) => btn('axis:' + i, s, i === axis ? 'on' : '')).join('')}</div>`,
    )}
    ${milestones()}</div>` +
    lanes(false) +
    section('迭代记录', table(run.trials.slice(0, 6), false), go(1, '全部记录'))
  );
}
const safeColor = { win: '#079983', wave: '#819be3', full: '#5666c6', pre: '#ecb35e', error: '#dc8084' };
const tone = (t) => safeColor[t.result] || safeColor.error;
function plot() {
  const el = $('plot');
  if (!el) return;
  const { trials, base, span, start } = run,
    w = el.clientWidth,
    h = 262,
    l = 49,
    r = w - 15,
    top = 22,
    bt = 183;
  const full = trials.filter((t) => num(t.after_tok_s));
  if (!full.length || !num(base)) {
    el.innerHTML = empty('没有可比较的全量测量');
    return;
  }
  const vals = [...(zoom ? [] : [base]), ...full.map((x) => x.after_tok_s)],
    lo = Math.min(...vals),
    hi = Math.max(...vals);
  const rough = Math.max(0.01, (hi - lo) / 4),
    mag = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((x) => x * mag >= rough) * mag;
  const min = Math.floor(lo / step) * step,
    max = Math.max(min + step, Math.ceil(hi / step) * step);
  const y = (v) => bt - ((Math.max(min, Math.min(max, v)) - min) / (max - min)) * (bt - top);
  const last = trials.at(-1).seq_id,
    timed = axis && trials.every((t) => t.finished_ts);
  const x = (t) =>
    l + (r - l) * (timed && t.finished_ts ? (t.finished_ts - start) / span : t.seq_id / (last + 0.35));
  const label = (a, b, s, anchor = 'middle', extra = '') =>
    `<text x="${a}" y="${b}" text-anchor="${anchor}" ${extra}>${s}</text>`;
  const line = (a, b, c, d, extra = '') => `<path d="M${a} ${b} L${c} ${d}" ${extra}/>`;
  let grid = '',
    ticks = '',
    flags = '',
    bars = '',
    points = '',
    path = `M${l} ${y(base)}`;
  for (let v = min; v <= max + step * 0.01; v += step) {
    grid +=
      label(l - 10, y(v) + 4, fmt(v, step < 1 ? 2 : 0), 'end') +
      line(l, y(v), r, y(v), 'stroke="#e7ecf1" stroke-dasharray="4 4"');
  }
  const count = timed ? (w < 520 ? 4 : 6) : Math.min(last, w < 520 ? 3 : 5);
  for (let i = 0; i <= count; i++) {
    let n = i === count ? last : Math.round((i * last) / count);
    if (!timed && last >= count * 6 && i !== count) n = Math.round((i * last) / count / 5) * 5;

    ticks += label(
      timed ? l + ((r - l) * i) / count : x({ seq_id: n }),
      253,
      timed ? mmss((span * i) / count) : n ? 'R' + n : zoom ? '轮次' : '基线',
      i === count ? 'end' : 'middle',
    );
  }
  const barWidth = Math.min(
    22,
    Math.max(1, (r - l) / (timed ? Math.max(last, span / 22) : last + 1) - 3),
  );
  let prevRight = 0,
    hasStart = !zoom;
  for (const t of trials) {
    const X = x(t),
      Y = y(t.after_tok_s),
      action = `data-action="trial:${t.seq_id}" data-trial="${t.seq_id}"`;
    if (t.accepted && num(t.after_tok_s)) {
      path = hasStart ? path + ` H${X} V${Y}` : `M${X} ${Y}`;
      hasStart = true;
      const bottom = Y < top + (zoom ? 98 : 46),
        tagY = bottom ? Y + (zoom ? 49 : 35) : Y - 38;
      const tagX = Math.min(r - 20, Math.max(X, l + 20, prevRight + 25));
      if (tagX > prevRight + 18 && trials.length <= 300) {
        flags += `<g ${action}>${line(X, Y, tagX, tagY, 'stroke="#60bcb0" stroke-dasharray="3 3"')}<rect x="${tagX - 18}" y="${tagY - 11}" width="36" height="22" rx="6" fill="#098c7d"/>${label(tagX, tagY + 4, 'R' + t.seq_id, 'middle', 'class="white"')}</g>`;
        prevRight = tagX + 18;
      }
    }
    if (num(t.after_tok_s))
      points += `<circle ${action} cx="${X}" cy="${Y}" r="${t.accepted ? 5 : 3.9}" fill="${t.accepted ? '#058d7d' : '#7074db'}" stroke="white" stroke-width="1.6"/>`;
    bars += `<rect ${action} x="${X - barWidth / 2}" y="210" width="${barWidth}" height="18" rx="2.5" fill="${tone(t)}"/>`;
  }
  path += ` H${r}`;
  const probes = full.map((t) => x(t) + ',' + y(t.after_tok_s)).join(' ');
  const hover = trials
    .map((t, i) => {
      const a = i ? (x(trials[i - 1]) + x(t)) / 2 : l,
        b = i + 1 < trials.length ? (x(trials[i + 1]) + x(t)) / 2 : r + 5;
      return `<rect x="${a}" y="0" width="${Math.max(0, b - a)}" height="235" fill="transparent" data-action="trial:${t.seq_id}" data-trial="${t.seq_id}"/>`;
    })
    .join('');
  el.innerHTML = `<svg width="100%" height="${h}" role="img" aria-label="最优吞吐量阶梯线和单轮决策色带">
    <defs><linearGradient id="wash" x2="0" y2="1"><stop stop-color="#16b59f" stop-opacity=".15"/><stop offset="1" stop-color="#16b59f" stop-opacity=".015"/></linearGradient></defs>
    ${grid}<path d="${path} V${bt} H${zoom ? x(run.wins[0]) : l}Z" fill="url(#wash)"/>
    ${zoom ? '' : line(l, y(base), r, y(base), 'stroke="#8995a5" stroke-dasharray="5 4"')}
    <polyline points="${probes}" stroke="#969be7" fill="none" stroke-width="1.4" stroke-dasharray="4 3"/>
    <path d="${path}" stroke="#079988" fill="none" stroke-width="2.7" stroke-linejoin="round"/>
    ${label(l - 10, 223, '决策', 'end')}${ticks}${bars}${hover}${flags}${points}
    <path id="guideline" stroke="#83919f" stroke-dasharray="3 4" pointer-events="none"/>
    </svg>`;
  el.onpointermove = (e) => {
    const t = run.byId.get(+e.target.dataset.trial);
    $('guideline')?.setAttribute('d', t ? `M${x(t)} 5V233` : '');
  };
  el.onpointerleave = () => $('guideline')?.setAttribute('d', '');
}
const roleColors = ['#15998c', '#7074d7', '#467ed2', '#d29a4b', '#cb7594', '#39a3bf', '#9b79c6'];
function lanes(expanded) {
  const { trials, start, span, agents, roles, agentRole, calls } = run;
  const ids = expanded ? agents : roles;
  const pos = (ts) => Math.min(100, Math.max(0, (100 * (ts - start)) / span));
  const bars = (t, from, to, kind) =>
    num(from) && num(to)
      ? `<button class="slice ${kind}" style="left:${pos(from)}%;width:${Math.max(0.13, pos(to) - pos(from))}%" data-trial="${t.seq_id}" data-action="trial:${t.seq_id}" aria-label="R${t.seq_id}"></button>`
      : '';
  const ticks = Array.from({ length: 7 }, (_, i) => `<span>${mmss((span * i) / 6)}</span>`).join('');
  const rows = ids
    .map((id, index) => {
      const test = (a) => (expanded ? a === id : agentRole(a) === id),
        group = trials.filter((t) => test(t.agent_id));
      const tokens = calls.filter((c) => test(c.agent_id));
      const act = expanded ? 'agent:' + index : 'role:' + index;
      const layers = expanded ? [id] : agents.filter(test);
      return `<div class="lane">${btn(act, `<i style="background:${roleColors[roles.indexOf(agentRole(layers[0])) % 7]}"></i>${expanded ? esc(shortId(id)) : role(id)}`, 'laneName', id)}
      <div class="rail" style="--lines:${layers.length}">${layers
        .map((agent) => {
          const ts = group.filter((t) => t.agent_id === agent);
          return `<div class="trackRow">${tokens
            .filter((c) => c.agent_id === agent && num(c.ts))
            .map(
              (c) =>
                `<button aria-label="LLM 调用" title="${esc(shortId(agent))} · ${elapsed(c.ts)} · ${esc(c.usage?.total_tokens || 0)} tokens" data-action="source:${esc(c.path)}" class="call" style="left:${pos(c.ts)}%"></button>`,
            )
            .join('')}
          ${ts.map((t) => bars(t, t.enqueue?.ts, t.started?.ts, 'waiting')).join('')}
          ${ts.map((t) => bars(t, t.started?.ts || t.finished_ts, t.finished_ts, t.accepted ? 'adopt' : t.result === 'pre' ? 'block' : 'service')).join('')}</div>`;
        })
        .join('')}</div>${btn(act, group.length + ' 次', 'count')}</div>`;
    })
    .join('');
  const help = legend([
    ['llm', 'LLM 返回'],
    ['wait', '排队'],
    ['gpu', '独占评测'],
    ['win', '采纳'],
    ['pre', '预检拦截'],
  ]);
  const body =
    trials.some((t) => t.finished_ts) || calls.length
      ? `<div class="laneBox ${expanded ? 'expanded' : ''}"><div class="axis"><div>${ticks}</div></div>${rows}</div>` +
        (expanded
          ? '<p class="note">按 Agent ID 汇总，重启可能复用 ID。条形覆盖调度开始至尝试完成的墙钟时间，含恢复等开销。点击名称查看工作流，点击色块查看单轮。</p>'
          : '')
      : empty('没有带时间的调度明细');
  return section(
    expanded ? 'Agent 执行时间线' : 'Agent 协作时间线',
    body,
    `<div class="row">${help}${expanded ? '' : go(2, '协作详情')}</div>`,
  );
}
