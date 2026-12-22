"""Bundle the local, read-only RSI viewer and selected runs, with no dependencies."""
import argparse
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE / "src"
# Also read by the browser importer. No engine trees, credentials, or worker logs.
PATTERN = (r"(?:shared_board\.json|verdict\.json|search_protocol\.json|task_notes\.json|"
           r"baseline_measurements\.json|workflow_evolution_state\.json|profile_report_\d+\.json|"
           r"(?:scheduler_events|attempts|evolution_telemetry|scenario_experience)\.jsonl|"
           r"deliverable/(?:VERIFICATION_REPORT\.json|engine\.patch)|llm_calls/[\w.-]+\.json|"
           r"nested_workflows/[\w.-]+/round_\d+/(?:investigate/investigation_report|"
           r"analyze_output|implement_output|implement_repair_\d+|abstained)\.json)")
BOARD_FIELDS = ("status stop_reason started_ts wall_sec model_name gpu_name topology_summary "
                "baseline_tok_s current_best_tok_s cumulative_speedup_pct base_commit current_commit "
                "baseline_ms current_best_ms accepted_count rejected_count accepted_ledger rejected_recent "
                "fleet_events workflow_evolution gpu_lock consecutive_gpu_no_gain").split()


def collect(folder):
    data = {}
    for glob in ("*.json*", "deliverable/*", "llm_calls/*.json",
                 "nested_workflows/*/round_*/*.json", "nested_workflows/*/round_*/investigate/*.json"):
        for path in sorted(folder.glob(glob)):
            key = path.relative_to(folder).as_posix()
            if not re.fullmatch(PATTERN, key) or not path.is_file() or path.resolve() != path:
                continue
            text = path.read_text(encoding="utf-8-sig", errors="replace")
            if key == "shared_board.json":
                try:
                    board = json.loads(text)
                    text = json.dumps({k: board[k] for k in BOARD_FIELDS if k in board},
                                      ensure_ascii=False, separators=(",", ":"))
                except (ValueError, TypeError, KeyError):
                    text = "invalid"
            data[key] = text
    return data


def runs(root):
    root = root.resolve()
    if not root.is_dir():
        raise ValueError(f"目录不存在 {root}")
    def valid(path):
        return any((path / name).is_file() for name in
                   ("shared_board.json", "attempts.jsonl", "verdict.json"))
    folders = [root] if valid(root) else [
        p for p in root.iterdir() if not p.is_symlink() and p.is_dir() and valid(p)]
    latest = (root / "latest").resolve()
    folders.sort(key=lambda p: (p == latest, (p / "attempts.jsonl").is_file(), p.name), reverse=True)
    return [{"name": p.name, "files": collect(p)} for p in folders]


def render(records):
    """Render a snapshot for either the local server or an offline file."""
    def read(name):
        return (SRC / name).read_text(encoding="utf8")
    html = read("page.html").replace("/*STYLE*/", read("style.css"))
    js = "\n".join(read(name) for name in ("model.js", "ui.js", "charts.js", "views.js", "app.js"))
    html = html.replace("/*SCRIPT*/", js)
    payload = json.dumps(dict(records=records, pattern=PATTERN, board=BOARD_FIELDS), ensure_ascii=False)
    return html.replace("<!--DATA-->", payload.replace("<", r"\u003c"))


def build(root, output):
    records = runs(root)
    html = render(records)
    if output.suffix.lower() != ".html":
        raise ValueError("输出文件应为 .html")
    output.write_text(html, encoding="utf8")
    print(f"{len(records)} 组记录 → {output.resolve()}")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("directory", nargs="?", type=Path, default=HERE.parent / "redrsi-serve/runs")
    cli.add_argument("-o", "--output", type=Path, default=HERE / "index.html")
    args = cli.parse_args()
    build(args.directory, args.output)
