import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { server } from "./server.mjs";

let endpoint;
before(async () => {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  endpoint = `http://127.0.0.1:${server.address().port}/api/triage`;
});
after(() => new Promise(resolve => server.close(resolve)));

async function post(body) {
  const res = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body });
  return [res.status, await res.json()];
}

test("Битый JSON, пустая строка и неверные типы отклоняются", async () => {
  for (const body of ["", "{", "null", "{}", '{"text":false}', '{"text":""}', '{"text":"  "}']) {
    assert.deepEqual(await post(body), [400, { status: "invalid_input" }], body);
  }
});

test("Для обычных заявок возвращаются тема и непустой черновик", async () => {
  for (const [text, topic] of [["Доставка", "delivery"], ["Какая цена?", "pricing"], ["Здравствуйте", "other"]]) {
    const [code, data] = await post(JSON.stringify({ text }));
    assert.equal(code, 200);
    assert.equal(data.status, "ready");
    assert.equal(data.topic, topic);
    assert.match(data.draft, /\S/);
  }
});

for (const marker of ["timeout", "error", "bad-json", "bad-topic", "empty-draft"]) {
  test(`После успешной заявки [${marker}] возвращает ручной разбор без черновика`, async () => {
    assert.equal((await post(JSON.stringify({ text: "Доставка" })))[1].status, "ready");
    const start = performance.now();
    assert.deepEqual(await post(JSON.stringify({ text: `[${marker}]` })), [200, {
      status: "manual_review", topic: null, draft: null,
    }]);
    if (marker === "timeout") assert.ok(performance.now() - start < 1000, "Не ждать штатного ответа имитатора через 1200 мс");
  });
}