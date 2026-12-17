import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import worker from "../src/index.js";

function testDatabase() {
  const db = new DatabaseSync(":memory:");
  return {
    prepare(sql) {
      const query = args => ({
        bind: (...values) => query(values),
        first: async () => db.prepare(sql).get(...args) ?? null,
        run: () => db.prepare(sql).run(...args)
      });
      return query([]);
    },
    async batch(queries) {
      db.exec("BEGIN");
      try {
        for (const query of queries) query.run();
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    }
  };
}

test("published prompts are authorized, immutable and pinned to each experiment", async (t) => {
  const origin = "https://fieldwork.test";
  const secret = "test-admin-key-for-local-use-only-123";
  const env = { ALLOWED_ORIGIN: origin, PROMPT_ADMIN_KEY: secret, PROMPTS_DB: testDatabase(), OPENAI_API_KEY: "test-model-key" };
  const requests = [];
  t.mock.method(globalThis, "fetch", async (_url, options) => {
    requests.push(JSON.parse(options.body));
    return Response.json({ choices: [{ message: { content: "测试回复" } }] });
  });
  const settings = "/api/prompt-settings";
  const task = { condition: "AC", stage: "问题定义", taskPrompt: "设计一道题", participantInput: "被试想法" };
  const call = (path, method, body, key, source = origin) => worker.fetch(new Request(`https://worker.test${path}`, {
    method,
    headers: { Origin: source, ...(key ? { Authorization: `Bearer ${key}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  }), env);

  assert.equal((await call(settings, "GET")).status, 401);
  assert.equal((await call(settings, "GET", undefined, secret, "https://elsewhere.test")).status, 403);
  const initial = await (await call(settings, "GET", undefined, secret)).json();
  assert.equal(initial.version, 1);
  assert.ok(initial.prompts.AC.format.includes("AI的创造性贡献"));
  const firstSession = await (await call("/api/prompt-session", "POST")).json();
  assert.equal(firstSession.version, 1);

  const draft = { role: "新版独立指令", format: "新版回复格式" };
  assert.equal((await call(`${settings}/test`, "POST", { ...task, draft })).status, 401);
  assert.equal((await call(`${settings}/test`, "POST", { ...task, draft }, secret)).status, 200);
  assert.match(requests.at(-1).messages[0].content, /新版回复格式/);
  assert.deepEqual(requests.at(-1).messages[1], { role: "user", content: task.participantInput });
  assert.equal((await (await call(settings, "GET", undefined, secret)).json()).version, 1);

  const publish = { baseVersion: 1, prompts: { ...initial.prompts, AC: draft } };
  assert.equal((await call(`${settings}/publish`, "POST", publish)).status, 401);
  const newRelease = await (await call(`${settings}/publish`, "POST", publish, secret)).json();
  assert.equal(newRelease.version, 2);
  assert.equal((await call(`${settings}/publish`, "POST", publish, secret)).status, 409);
  const secondSession = await (await call("/api/prompt-session", "POST")).json();
  assert.equal(secondSession.version, 2);
  assert.equal((await call("/api/ai", "POST", { ...task, sessionId: crypto.randomUUID() })).status, 404);

  const oldReply = await (await call("/api/ai", "POST", { ...task, sessionId: firstSession.sessionId })).json();
  assert.equal(oldReply.version, 1);
  assert.match(requests.at(-1).messages[0].content, /AI的创造性贡献/);
  const newReply = await (await call("/api/ai", "POST", { ...task, sessionId: secondSession.sessionId })).json();
  assert.equal(newReply.version, 2);
  assert.match(requests.at(-1).messages[0].content, /新版独立指令/);
  assert.match(requests.at(-1).messages[0].content, /当前题目：设计一道题/);
  const legacyReply = await (await call("/api/ai", "POST", task)).json();
  assert.equal(legacyReply.version, 1);
});
