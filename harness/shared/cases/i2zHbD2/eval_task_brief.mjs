
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { blankBrief, applyUpdate, locate, coverage, promptText, stubText } from './package/lib/task-brief.mjs';
import { reachabilityGuard } from './package/lib/rules.mjs';

const CASE_DIR = path.dirname(fileURLToPath(import.meta.url));
const results = {
  timestamp: new Date().toISOString(),
  case: "i2zHbD2",
  tested_module: "dsh-deep-ptc-mode@2.6.2",
  assertions_passed: 0,
  evidence: {}
};

// --- Test 1: Task Brief Initialization ---
console.log("=== Test 1: Task Brief Initialization ===");
let brief = blankBrief();
assert.equal(brief.items.length, 0, "Initial brief must have 0 items");
assert.equal(brief.messages.length, 0, "Initial brief must have 0 messages");
results.assertions_passed += 2;
results.evidence.test1_init = { itemsCount: brief.items.length, status: "ok" };

// --- Test 2: Core User Action - ApplyUpdate with Verbatim Quotes ---
console.log("=== Test 2: Core User Action - ApplyUpdate with Verbatim Quotes ===");
const userText = "我们正在为模块 i2zHbD2 编写数据处理流程。请先解析输入的 CSV 数据并输出为 JSON 格式；硬性限制是单批次不能超过 1000 行，且遇到非法字符时立即报错退出；验收标准是以 500 行的样例文件进行端到端测试，产出有效的 json 文件。";
const userMessage = {
  seq: 1,
  ref: "m1",
  role: "user",
  text: userText,
  turn: 1
};
brief.messages.push(userMessage);

const updatePayload = {
  action: "update",
  items: [
    {
      section: "goal",
      text: "解析输入的 CSV 数据并输出为 JSON 格式",
      quote: "请先解析输入的 CSV 数据并输出为 JSON 格式",
      from: "m1"
    },
    {
      section: "constraint",
      text: "单批次处理上限 1000 行，遇非法字符报错退出",
      quote: "单批次不能超过 1000 行，且遇到非法字符时立即报错退出",
      from: "m1"
    },
    {
      section: "acceptance",
      text: "以 500 行样例文件端到端测试并输出有效 JSON",
      quote: "以 500 行的样例文件进行端到端测试，产出有效的 json 文件",
      from: "m1"
    }
  ]
};

const updateRes = applyUpdate(brief, updatePayload, 1);
assert.equal(updateRes.rejected.length, 0, "Valid quotes must not be rejected");
assert.deepEqual(updateRes.changes.added, ["G1", "C1", "A1"], "Must add G1, C1, A1");

brief = updateRes.brief;
assert.equal(brief.items.length, 3, "Brief must contain 3 items");
assert.equal(brief.items[0].basis, "user", "G1 basis must be 'user'");
assert.equal(brief.items[1].basis, "user", "C1 basis must be 'user'");
assert.equal(brief.items[2].basis, "user", "A1 basis must be 'user'");
assert.equal(brief.items[0].from, "m1", "G1 source must be 'm1'");

const cov = coverage(userMessage, brief.items);
assert.equal(cov.total, 6, "Total clauses in userMessage must be 6");
assert.equal(cov.covered, 5, "Covered clauses must be 5");
assert.deepEqual(cov.unfiled, ["我们正在为模块 i2zHbD2 编写数据处理流程。"], "Unfiled background text must be exact");

results.assertions_passed += 10;
results.evidence.test2_update = {
  added: updateRes.changes.added,
  rejected: updateRes.rejected,
  changeText: updateRes.text,
  items: brief.items.map(i => ({ id: i.id, section: i.section, text: i.text, quote: i.quote, basis: i.basis })),
  coverage: cov
};
console.log("[PASS] Added items G1, C1, A1 with basis='user'; coverage 5/6 verified.");

// --- Test 3: Failure Branch - Fabricated Quote Rejection ---
console.log("=== Test 3: Failure Branch - Fabricated Quote Rejection ===");
const fabricatedPayload = {
  action: "update",
  items: [
    {
      section: "constraint",
      text: "数据必须持久化写入本地 SQLite 数据库",
      quote: "必须持久化写入本地 SQLite 数据库",
      from: "m1"
    }
  ]
};
const failRes = applyUpdate(brief, fabricatedPayload, 2);
assert.equal(failRes.changes.added.length, 0, "Fabricated item must NOT be added");
assert.equal(failRes.rejected.length, 1, "Must reject exactly 1 item");
assert.ok(failRes.rejected[0].includes("is not in m1; copy the words exactly"), "Error must diagnose quote mismatch");
assert.equal(failRes.brief.items.length, 3, "Brief items count must stay 3 without pollution");

results.assertions_passed += 4;
results.evidence.test3_failure_branch = {
  attemptedQuote: "必须持久化写入本地 SQLite 数据库",
  rejectedEntries: failRes.rejected,
  newBriefItemsCount: failRes.brief.items.length,
  rejectedSuccessfully: true
};
console.log("[PASS] Fabricated quote strictly rejected with actionable diagnostic.");

// --- Test 4: Stub & Context Representation ---
console.log("=== Test 4: Stub & Context Representation ===");
const deepPtcPromptContext = promptText(brief);
const condensedStub = stubText(brief, userMessage);

assert.ok(!condensedStub.includes("turn undefined"), "Stub must not contain 'turn undefined'");
assert.ok(condensedStub.includes("turn 1"), "Stub must specify 'turn 1'");
assert.ok(condensedStub.includes("G1 C1 A1"), "Stub must enumerate G1 C1 A1");
assert.ok(condensedStub.includes("«我们正在为模块 i2zHbD2 编写数据处理流程。»"), "Stub must retain unfiled text verbatim");

results.assertions_passed += 4;
results.evidence.test4_comparison = {
  generalBaselineText: userText,
  generalBaselineLength: userText.length,
  deepPtcPromptTextLength: deepPtcPromptContext.length,
  deepPtcItemsCount: brief.items.length,
  condensedStub: condensedStub,
  turnNumberVerified: true
};
console.log("[PASS] Condensed stub correctly formats turn 1 and unfiled text verbatim.");

// --- Test 5: Reachability Guard - Sleep Interception ---
console.log("=== Test 5: Reachability Guard - Sleep Interception ===");
const guard = reachabilityGuard({ foregroundSeconds: 30, maxQuestionSeconds: 300, maxPollsPerProgram: 3 });

const exec1 = { name: "bash", arguments: { command: "sleep 30" } };
const res1 = guard(exec1);
assert.ok(typeof res1 === "string" && res1.includes("refuses a 30 s foreground pause"), "Must reject bash sleep 30");

const exec2 = { name: "pwsh", arguments: { command: "Start-Sleep -Seconds 10" } };
const res2 = guard(exec2);
assert.ok(typeof res2 === "string" && res2.includes("refuses a 10 s foreground pause"), "Must reject pwsh Start-Sleep 10");

const exec3 = { name: "bash", arguments: { command: "ls -la" } };
const res3 = guard(exec3);
assert.equal(res3, undefined, "Normal command must be allowed");

const exec4 = { name: "bash", arguments: { command: "sleep 30", run_in_background: true } };
const res4 = guard(exec4);
assert.equal(res4, undefined, "Background pause must be allowed");

results.assertions_passed += 4;
results.evidence.test5_reachability_guard = {
  foreground_sleep_30_rejected: true,
  powershell_sleep_10_rejected: true,
  normal_command_allowed: true,
  background_sleep_allowed: true,
  denialMessage: res1
};
console.log("[PASS] Reachability guard pause limits and background bypass verified.");

// Save updated evidence
const evidencePath = path.join(CASE_DIR, "task_brief_assertions_evidence.json");
fs.writeFileSync(evidencePath, JSON.stringify(results, null, 2), "utf8");
console.log(`\n[SUCCESS] All ${results.assertions_passed} assertions passed! Evidence written to ${path.basename(evidencePath)}`);

