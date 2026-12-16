"""情境的排列順序（情境設定的清單照這個編序號，首頁也是同一個順序）：
先做的在上面、新增的接在最後。有「建立時間」之前就存在的舊情境沒有這一格，照代號排在最前面，
之後有人打開來存也不會補上（補了就會跳到最後面，後面的序號全部跟著變）。
只在本機跑 Python，不連網路、不用金鑰。"""

import json
import subprocess
import sys
import unittest

import _util

PROBE = r'''
import json, pathlib, sys
sys.path.insert(0, ".")
import server

base = json.loads(sorted(pathlib.Path("scenarios").glob("*.json"))[0].read_text(encoding="utf-8-sig"))  # 測試用的範例情境

def item(sid, created=None):
    d = dict(base, id=sid)
    if created is not None:
        d["created"] = created
    return (sid + ".json", json.dumps(d, ensure_ascii=False), sid)

server._builtin_items = lambda: [item("builtin-one"), item("builtin-two")]
# 存放的地方一律照代號排好才交出來（storage.py 的 list_custom）
server._custom_items = lambda: sorted([
    item("custom-ffffff"),                           # 舊的：沒有建立時間
    item("custom-000001", "2026-12-20T00:00:00Z"),   # 最後才做的，代號卻最小
    item("custom-eeeeee", "2026-12-17T08:00:00Z"),
    item("custom-bbbbbb", "2026-12-17T08:00:00Z"),   # 同一秒做的：照代號
    item("custom-aaaaaa"),                           # 舊的
    item("custom-cccccc", 20261218),                 # 格式不對：當成沒有
    item("builtin-two", "2026-12-18T00:00:00Z"),     # 改過的內建情境：留在內建原本的位置
])
src = server.scenario_sources()
print(json.dumps({"order": list(src), "kinds": [v[2] for v in src.values()], "raw": list(server.load_raw_scenarios())}))
'''


class OrderTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dir = _util.copy_project()
        r = subprocess.run([sys.executable, "-c", PROBE], cwd=str(cls.dir), env=_util.clean_env({}), capture_output=True, timeout=60)
        if r.returncode != 0:
            raise AssertionError(r.stderr.decode("utf-8", "replace")[-1500:])
        cls.out = json.loads(r.stdout.decode("utf-8").strip().splitlines()[-1])

    def test_old_ones_first_then_by_creation_time(self):
        self.assertEqual(self.out["order"], [
            "builtin-one", "builtin-two",                       # 內建的在最前面，被改過也不換位置
            "custom-aaaaaa", "custom-cccccc", "custom-ffffff",  # 沒有建立時間的：照代號
            "custom-bbbbbb", "custom-eeeeee",                   # 同一秒：照代號
            "custom-000001",                                    # 最後做的排最後，不看代號
        ])
        self.assertEqual(self.out["kinds"], ["builtin", "modified"] + ["custom"] * 6)
        self.assertEqual(self.out["raw"], self.out["order"])  # 首頁和通話用的那一份也是同一個順序


if __name__ == "__main__":
    unittest.main()
