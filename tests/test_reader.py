import json
import tempfile
import unittest
from pathlib import Path

import reader


class ReaderTests(unittest.TestCase):
    def test_collection(self):
        with tempfile.TemporaryDirectory() as root:
            folder = Path(root) / "run"
            folder.mkdir()
            (folder / "shared_board.json").write_text(
                json.dumps({"model_name": "test", "other": "omitted"}))
            (folder / "daemon.log").write_text("ignore")
            (folder / "attempts.jsonl").write_text('{"value":"</script>"}')
            (folder / "verdict.json").symlink_to(folder / "daemon.log")
            (Path(root) / "latest").symlink_to(folder)
            records = reader.runs(Path(root))
            self.assertEqual(len(records), 1)
            self.assertEqual(records[0]["name"], "run")
            self.assertEqual(set(records[0]["files"]), {"shared_board.json", "attempts.jsonl"})
            self.assertNotIn("omitted", records[0]["files"]["shared_board.json"])
            output = Path(root) / "offline.html"
            reader.build(folder, output)
            self.assertIn(r"\u003c/script>", output.read_text())
            self.assertEqual(output.read_text().count("</script>"), 2)

    def test_missing_input(self):
        with self.assertRaises(ValueError):
            reader.runs(Path("definitely-missing-rsi-folder"))
