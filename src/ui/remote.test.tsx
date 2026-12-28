import assert from "node:assert/strict";
import { test } from "node:test";

import { act, useCallback, useState } from "react";

import { renderWithLocale } from "../test/render.tsx";
import { useLoad, type Load } from "./remote.ts";

interface Named {
  readonly name: string;
}

/** A reader whose answers arrive when the test says so. */
async function reader() {
  const waiting: ((value: Named) => void)[] = [];
  const read = () => new Promise<Named>((resolve) => { waiting.push(resolve); });
  const shown: Load<Named>[] = [];
  const now = () => {
    const last = shown.at(-1);
    assert.ok(last !== undefined);
    return last;
  };
  function Reader({ id }: { readonly id: string }) {
    // Another id is another read, as for a page of an address.
    shown.push(useLoad(useCallback(() => read().then((value) => ({ ...value, id })), [id])));
    return null;
  }
  let go: (id: string) => void = () => undefined;
  function Page() {
    const [id, setId] = useState("a");
    go = setId;
    return <Reader id={id} />;
  }
  const view = await renderWithLocale(<Page />, "en");
  const answer = async (name: string) => {
    await act(async () => { waiting.shift()?.({ name }); await Promise.resolve(); });
  };
  return { ...view, now, answer, go: (id: string) => { act(() => { go(id); }); } };
}

void test("a read that was on its way does not take the place of what was saved after it", async () => {
  const { now, answer, unmount } = await reader();
  await answer("first");
  act(() => { now().reload(); });
  act(() => { now().replace({ name: "saved" }); });
  await answer("older");
  assert.deepEqual(now().value, { name: "saved" });
  act(() => { now().reload(); });
  await answer("newer");
  assert.equal(now().value?.name, "newer");
  unmount();
});

void test("a value that was saved for other inputs does not stop the read of these", async () => {
  const { now, answer, go, unmount } = await reader();
  await answer("first");
  const { replace } = now();
  go("b");
  act(() => { replace({ name: "saved for a" }); });
  assert.equal(now().value, null);
  await answer("second");
  assert.equal(now().value?.name, "second");
  act(() => { replace({ name: "saved for a" }); });
  assert.equal(now().value?.name, "second");
  unmount();
});
