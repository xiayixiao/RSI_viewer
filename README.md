# RSI Record Reader

[打开离线回顾工具](index.html) · [Qwen3-0.6B 实验复盘](REVIEW.md)

## 本地网页服务

在 `Record_reader` 目录运行 `python3 serve.py`，然后打开 [http://127.0.0.1:8787/](http://127.0.0.1:8787/)。刷新页面即可重新读取 `../redrsi-serve/runs`。服务仅监听本机回环地址。前台运行时按 Ctrl+C 停止。可用 `python3 serve.py /path/to/runs --port 8788` 更换目录和端口。

若浏览器在另一台电脑，可在该电脑执行 `ssh -N -L 8787:127.0.0.1:8787 用户名@部署主机`，连接期间用相同网址访问。

## 离线模式

用近期版本的 Chrome、Edge、Firefox 或 Safari 直接打开 `index.html`。无需启动服务、下载前端依赖或使用 GPU。这个文件是构建时的快照，不会自动追踪运行目录。点击模型名可以切换实验，默认选中构建时的 `runs/latest` 指向的真实目录，同级演示数据单独标记。

## 建议阅读路径

1. **实验总览**中切换轮次或时间。绿色阶梯只跟随采纳，紫点表示全量测得的候选。选择「放大全测」查看细小波动。逐轮色带覆盖所有有明细的尝试。点击图中标记、色块或里程碑进入详情。
2. **回放实验**按搜索时钟推动图表和泳道。可拖动进度条、调速、暂停和逐次跳转。顶部汇总与右侧里程碑保留整场数据，底栏展示当前已采纳吞吐和最近完成的决策。点进详情会暂停回放。
3. **迭代记录**支持轮次、请求 ID、提交、符号、代码片段和原因检索。输入 R7 精确定位，勾选两行对比。可将当前筛选导出为 CSV。详情的「记录来源」保留物理行号。缺失的测量以横线表示。
4. **Agent 协作**中，点击 ID 查看嵌套调查、分析、实现、修复、弃权及调用文件，点击泳道定位候选。专家角色矩阵以遥测为列，点击查原始快照。「协调与分工」区分分工提议和已核实的成员变动。
5. **决策演进**按技术方向串联跨角色的尝试。点击方向或拒绝类别筛选全部相关轮次。查看 Gen 事件筛选、共享记忆和热点快照。详细结论、最终补丁、验证报告可从「原始记录」查看。

## 载入和重建

临时载入可点击「载入记录」，选择一次运行的目录。浏览器会请求选择目录内文件，只在本地读取匹配的文件。大目录中若有引擎工作树，建议使用下面的打包方式以省去浏览器枚举文件的时间。导入同名目录会替换页面内的同名快照，刷新页面恢复原始内嵌数据。

持久化更新使用 Python 3.9+ 标准库。在 `Record_reader` 中运行以下命令。第一条按默认路径重新生成本目录的 `index.html`，第二、三条分别打包单次运行和多个运行。输出路径存在时会覆盖。

```bash
python3 reader.py
python3 reader.py ../redrsi-serve/runs/latest -o qwen.html
python3 reader.py /path/to/runs -o archive.html
```

打包器仅访问列明的实验文件，跳过运行目录内的软链接、引擎工作树、参考包、服务日志和环境文件。HTML 内含源代码片段、运行路径、提案和验证数据。共享前请审核这些内容。程序不会执行实验记录中的代码，也不会向外部发送文件。

## 数据口径

| 来源 | 用途和限制 |
| --- | --- |
| attempts.jsonl | 每行含 attempt 和 request，按 seq_id 排序和去重。也接受扁平的尝试对象。错误行保留告警，重复轮次取首条。 |
| shared_board.json、verdict.json | 优先使用看板汇总，缺失时回退到结论或已解析记录。看板仅打包必要字段。accepted_ledger、rejected_recent 可补缺，无法恢复未保留的早期拒绝。 |
| search_protocol.json、baseline_measurements.json | 优先按 search_started_ts 计算相对时间，缺失时使用启动时间或首个完成时间。回放需要完整的尝试时间戳。绝对日期为 UTC。 |
| scheduler_events.jsonl | 按 req_id 串联入队、开始、结束。等待优先取 started.queue_wait_sec。泳道从调度开始延续至尝试完成，可能含恢复和冷启动时间。GPU 评测列取 gpu_eval_sec。 |
| nested_workflows | 请求 ID 的 -rNN- 给出本地轮次，结合 Agent ID 和实现或修复文件的 summary 精确匹配。目录可能被覆盖，未匹配的本地文件只在成员视图独立展示。 |
| llm_calls | 按 agent_id 和返回时间展示。缺少请求外键，不强制归入某轮。 |
| workflow_evolution_state.json、evolution_telemetry.jsonl、fleet_events | Gen 为工作流代次。成员变动合并相同 ID、方向且相距小于一秒的自动调整和看板事件。分工执行核对使用操作、角色或 ID 及看板保留的前 160 个字符，仅接受双向唯一匹配，未核实不等于未执行。 |
| task_notes.json、scenario_experience.jsonl | 前者按全局 round 回链，后者作独立经验记录。均可能只覆盖部分尝试。 |
| profile_report_*.json、deliverable | 展示设备事件热点、最终验证报告和 engine.patch。设备事件占比与端到端时间占比不同。 |

## 扩展与验证

`reader.py` 定义输入路径白名单、看板字段和静态打包逻辑。浏览器导入复用内嵌白名单。`src/model.js` 负责解析关联、分类及技术方向规则。新增引擎时可在 outcome 和 topic 中补充规则，未知方向回退到角色。技术方向是阅读辅助，不证明改动间存在依赖。`src/charts.js` 绘图，`src/views.js` 和 `src/ui.js` 生成视图，`src/app.js` 处理交互。修改源码后执行打包命令。

```bash
python3 reader.py
python3 -m unittest discover -s tests
node --test tests/parser.test.js
```

Node.js 仅供解析测试使用，建议版本 20 或更高。缺少目标实验时会跳过对应的快照核对测试。
