"""客戶講話要像真人（使用者回饋：開場白一口氣講 82 個字、15 秒，回話一次問兩三個問題）：
1. 「客戶第一句話」太長，存檔和 AI 草稿都會提醒（不擋）；字數不算標點，代稱算 3 個字。
2. AI 寫情境用的範例自己要守規則：開場白夠短、「問到才說」的回答只寫重點。
3. 通話規則（每個情境共用）有寫到長度、一次一個問題、不照念設定。
全部只在本機算，不連任何服務。"""

import json
import re
import subprocess
import sys
import unittest

import _util

LONG = "喂，{業務稱呼}嗎？我張老闆啦。我剛收進來6萬美元貨款，看你們這檔年化18%多很誘人，但我做生意隨時要週轉，這如果臨時要解約拿回錢方便嗎？還有股票跌了會不會害我接刀套牢？"
SHORT = "喂，{業務稱呼}嗎？我張老闆啦。欸，你們那個十八趴的，我想問一下。"

PROBE = r'''
import json, sys
sys.path.insert(0, ".")
import server
long_line, short_line = json.loads(sys.argv[1])
ex = server.sanitize_scenario(server.DRAFT_EXAMPLE, strict=False)
out = {
    "good": server.OPENING_GOOD, "warn": server.OPENING_WARN,
    "len": [server.opening_len(s) for s in (long_line, short_line, "喂？", "", "喂，{業務稱呼}嗎？")],
    "example_len": server.opening_len(server.DRAFT_EXAMPLE["opening_line"]),
    "example_warnings": server.scenario_warnings(ex),
    "long_warnings": server.scenario_warnings(dict(ex, opening_line=long_line)),
    "short_warnings": server.scenario_warnings(dict(ex, opening_line=short_line)),
    "reveal": server.DRAFT_EXAMPLE["server_only"]["reveal_rules"],
    "draft_prompt": server.DRAFT_PROMPT,
    "customer_prompt": server.customer_system_prompt(ex),
    "live": server.live_setup(ex)["systemInstruction"]["parts"][0]["text"],
    "facts": server.reveal_facts("業務問期限 → 直接回答：十年後才會用到。業務問預備金 → 回答: 有半年。"),
}
print(json.dumps(out, ensure_ascii=False))
'''


class TalkLengthTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dir = _util.copy_project()
        r = subprocess.run([sys.executable, "-c", PROBE, json.dumps([LONG, SHORT])], cwd=str(cls.dir), env=_util.clean_env({}), capture_output=True, timeout=60)
        if r.returncode != 0:
            raise AssertionError(r.stderr.decode("utf-8", "replace")[-1500:])
        cls.out = json.loads(r.stdout.decode("utf-8"))

    def test_opening_length_counts_what_is_spoken(self):
        long_n, short_n, hello, empty, greet = self.out["len"]
        self.assertEqual((hello, empty), (1, 0))
        self.assertEqual(greet, 5)  # 喂 + 代稱 3 個字 + 嗎
        self.assertGreater(long_n, 60)
        self.assertLessEqual(short_n, self.out["good"])

    def test_long_opening_gets_a_reminder_but_short_does_not(self):
        self.assertEqual(self.out["short_warnings"], [])
        warn = [w for w in self.out["long_warnings"] if "客戶第一句話" in w]
        self.assertEqual(len(warn), 1, self.out["long_warnings"])
        self.assertIn(str(self.out["len"][0]), warn[0])  # 講得出現在幾個字

    def test_the_example_follows_its_own_rules(self):
        self.assertLessEqual(self.out["example_len"], self.out["good"])
        self.assertLessEqual(self.out["good"], self.out["warn"])
        self.assertEqual(self.out["example_warnings"], [])
        answers = re.findall(r"回答：([^。]+)", self.out["reveal"])
        self.assertGreaterEqual(len(answers), 3)
        self.assertTrue(all(len(a) <= 20 for a in answers), answers)  # 只寫重點，不寫成整句台詞

    def test_draft_prompt_tells_the_ai_the_limit(self):
        p = self.out["draft_prompt"]
        self.assertNotIn("{opening_good}", p)
        self.assertIn(f"{self.out['good']} 個字以內", p)
        self.assertIn("{業務稱呼}", p)  # 代稱照舊留給 AI 用

    def test_call_rules_ask_for_short_turns(self):
        p = self.out["customer_prompt"]
        for must in ("10 到 25 個字", "一次最多問一個問題", "不要照著念"):
            self.assertIn(must, p)
        self.assertNotRegex(p, r"\{[^{}\n]{1,20}\}")  # 代稱都換掉了，沒有留下大括號
        self.assertIn(p, self.out["live"])  # 語音通話用的是同一套規則
        self.assertIn("每次開口只講一句", self.out["live"][len(p):])  # 語音通話最後再提醒一次

    def test_reveal_rules_are_given_as_facts_not_lines(self):
        """存的是「→ 回答：一整句話」，AI 會照念；交給 AI 時標成事實，存的資料不動。"""
        self.assertEqual(self.out["facts"], "業務問期限 → 事實是：十年後才會用到。業務問預備金 → 事實是：有半年。")
        self.assertIn("回答：", self.out["reveal"])  # 範例（存的格式）照舊
        p = self.out["customer_prompt"]
        self.assertNotIn("回答：", p)
        self.assertIn("事實是：半年後結婚要用", p)
        self.assertIn("不是台詞", p[p.index("【被問到什麼就回答什麼"):p.index("【你的反應方式】")])


if __name__ == "__main__":
    unittest.main()
