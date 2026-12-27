import assert from "node:assert/strict";
import { test } from "node:test";

import { createI18n } from "../i18n/index.ts";
import { errorText } from "../i18n/messages.ts";

void test("problem codes use the errors namespace", async () => {
  const pt = await createI18n("pt-PT");
  const en = await createI18n("en");
  assert.equal(errorText(pt, "locked"), pt.t("errors:locked"));
  assert.equal(errorText(pt, "missing"), pt.t("errors:unknown"));
  assert.notEqual(errorText(pt, "locked"), errorText(en, "locked"));
});

void test("a failure gives the advice to try again once, with or without a wait", async () => {
  const said = [
    { instance: await createI18n("en"), advice: /try again/gi },
    { instance: await createI18n("pt-PT"), advice: /tente de novo/gi },
  ];
  for (const { instance, advice } of said) {
    for (const code of ["busy", "internal_error", "parser_unavailable"]) {
      for (const failure of [{ code, status: 503 }, { code, status: 503, retryAfter: 5 }, { code, status: 503, retryAfter: 90 }]) {
        const text = errorText(instance, failure);
        assert.equal(text.match(advice)?.length, 1, text);
      }
    }
    assert.equal(errorText(instance, "locked"), instance.t("errors:locked"));
  }
});

void test("a name keeps its own characters inside a sentence", async () => {
  const pt = await createI18n("pt-PT");
  assert.ok(pt.t("kit.filter.remove", { label: "D'EXEMPLO & FILHOS 1/2" }).includes("D'EXEMPLO & FILHOS 1/2"));
});
