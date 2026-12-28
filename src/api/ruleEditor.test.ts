import assert from "node:assert/strict";
import { test } from "node:test";

import {
  createRule,
  editorActions,
  loadRule,
  readReport,
  saveRule,
  testRule,
  validateRule,
  type RuleSave,
} from "./ruleEditor.ts";
import { answer, apiReturning, codeOf, fakeApi, record, type Seen } from "../test/api.ts";

function hasGroup(value: unknown): boolean {
  return typeof value === "object" && value !== null && "group_id" in value;
}

function client(status: number, data: unknown, seen: Seen[]) {
  return record(apiReturning(status, data), seen);
}

const save: RuleSave = {
  name: "Regra teste",
  description: "",
  groupId: "",
  enabled: true,
  note: "",
  match: { all: [{ field: "description", op: "contains", value: "LOJA TESTE" }] },
  action: { type: "classify", category_code: "varias", tags: [] },
  version: 2,
  ruleId: "r1",
};

void test("the names come from the lists of the engine, and one refusal stops them", async () => {
  const asked = (fails: string) => fakeApi((request) => {
    const { pathname } = new URL(request.url);
    if (pathname.endsWith(fails)) {
      return answer(503, { code: "database_unavailable" });
    }
    return answer(200, { items: pathname.endsWith("rule-groups") ? [{ id: "g1", name: "Grupo teste", enabled: true, sort: 0 }] : [], next_cursor: null });
  });
  const catalog = await editorActions(asked("nothing")).catalog();
  assert.ok(!("code" in catalog));
  assert.deepEqual([catalog.groups[0]?.name, catalog.templates, catalog.categories], ["Grupo teste", [], []]);
  for (const part of ["categories", "split-templates", "rule-groups"]) {
    assert.equal(codeOf(await editorActions(asked(part)).catalog()), "database_unavailable", part);
  }
});

void test("an empty description takes the stored one away", async () => {
  const seen: Seen[] = [];
  await saveRule(client(200, { id: "r1", version: 3 }, seen), save);
  assert.equal((seen[0]?.body as { description: unknown }).description, "");
});

void test("create omits an empty group and patch sends the version", async () => {
  const seen: Seen[] = [];
  const created = await createRule(client(200, { id: "r1", version: 1, priority: 40 }, seen), save);
  assert.deepEqual(created, { id: "r1", version: 1, priority: 40 });
  assert.equal(hasGroup(seen[0]?.body), false);
  await createRule(client(200, { id: "r1", version: 1 }, seen), { ...save, suggestionId: "s1" });
  assert.deepEqual(seen.map(({ body }) => (body as { suggestion_id: unknown }).suggestion_id), [null, "s1"]);
  const patched = await saveRule(client(200, { id: "r1", version: 3 }, []), { ...save, groupId: "g1", description: "Nota teste", note: "Nota teste" });
  assert.deepEqual(patched, { id: "r1", version: 3, priority: null });
  const conflict = await saveRule(client(412, { code: "rule_version_conflict", rule: { id: "r1", version: 4 } }, []), save);
  assert.ok("code" in conflict);
  assert.equal(conflict.code, "rule_version_conflict");
  const broken = await createRule(client(200, {}, []), save);
  assert.ok("code" in broken);
  assert.equal(broken.code, "invalid_body");
});

void test("validate and test read the engine documents", async () => {
  const issues = await validateRule(client(422, { code: "rule_invalid", errors: [{ pointer: "/match" }, { pointer: 1 }, null] }, []), save.match, save.action);
  assert.deepEqual(issues, { issues: ["/match"] });
  assert.equal(await validateRule(client(200, { valid: true }, []), save.match, save.action), null);
  const bare = await validateRule(client(422, { code: "rule_invalid" }, []), save.match, save.action);
  assert.equal(codeOf(bare), "rule_invalid");
  const scan = await testRule(client(200, {
    matched_count: 2,
    changes_count: 1,
    pending_matched_count: 1,
    sample: [
      { id: "s1", description_norm: "LOJA TESTE", amount_minor: 10, manual: true, scope_change: false, linked: false },
      { id: 1 },
      { id: "s2", description_norm: "LOJA TESTE", amount_minor: null },
    ],
  }, []), { match: save.match, action: save.action, period: "12m", limit: 20 });
  assert.ok(!("code" in scan));
  assert.equal(scan.matched, 2);
  assert.equal(scan.sample[0]?.description, "LOJA TESTE");
  assert.equal(scan.truncated, false);
  for (const [found, tried] of [[{ matched: true, decided: true }, "decided"], [{ matched: true, decided: false }, "matched"], [{ matched: false }, "no"]] as const) {
    const adhoc = await testRule(client(200, { ad_hoc: found }, []), { match: save.match, action: save.action, limit: 1 });
    assert.equal("tried" in adhoc ? adhoc.tried : "", tried);
  }
  const partly = readReport({ matched_count: 1, changes_count: 0, pending_matched_count: 0, truncated: true, sample: [{ id: "s1", description_norm: "LOJA", amount_minor: 10, shadowed_by: { rule_id: "r2", name: "Outra regra" } }] });
  assert.deepEqual([partly?.truncated, partly?.sample[0]?.shadowedBy], [true, "Outra regra"]);
  const refused = await testRule(client(422, { code: "rule_invalid" }, []), { match: save.match, action: save.action, limit: 1 });
  assert.equal(codeOf(refused), "rule_invalid");
  const blank = await testRule(client(200, {}, []), { match: save.match, action: save.action, limit: 1 });
  assert.equal(codeOf(blank), "invalid_body");
  assert.equal(readReport(null), null);
  const loaded = await loadRule(client(200, { id: "r1", version: 1 }, []), "r1");
  assert.ok("rule" in loaded);
  const missing = await loadRule(client(404, { code: "not_found" }, []), "r1");
  assert.equal(codeOf(missing), "not_found");
});
