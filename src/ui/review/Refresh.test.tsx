import assert from "node:assert/strict";
import { mock, test } from "node:test";

import { act } from "react";

import { refused, type Failure } from "../../api/outcome.ts";
import { actions, categories, change, finish, inbox, plain, press, scopes } from "../../test/review.tsx";
import { textByTestId } from "../../test/render.tsx";

/** A queue whose engine answers in turn whether it is still working, the last answer again and again. */
async function open(answers: readonly (boolean | Failure)[]) {
  let turn = 0;
  let loads = 0;
  mock.timers.enable({ apis: ["setTimeout"] });
  const view = await inbox(actions({
    load: () => {
      loads += 1;
      const lines = [plain("line"), plain("other")];
      return Promise.resolve({ cards: loads === 1 ? lines : lines.toReversed(), scopes, categories });
    },
    refreshing: () => {
      const found = answers[Math.min(turn, answers.length - 1)] ?? false;
      turn += 1;
      return Promise.resolve(typeof found === "boolean" ? { waiting: found } : found);
    },
  }));
  await finish();
  return {
    ...view,
    loads: () => loads,
    wait: async (turns = 1) => {
      for (let at = 0; at < turns; at += 1) {
        act(() => { mock.timers.tick(2000); });
        await finish();
      }
    },
    close: () => {
      view.unmount();
      mock.timers.reset();
    },
  };
}

function note(host: ParentNode): string {
  return host.querySelector("[data-testid='review-refresh']")?.textContent ?? "";
}

void test("the rows are read again when the proposals are ready, and the card stays", async () => {
  const view = await open([true, true, false]);
  assert.equal(note(view.host), "Working out proposals…");
  assert.equal(textByTestId(view.host, "review-place"), "1 of 2");
  await view.wait();
  assert.equal(view.loads(), 1);
  await view.wait();
  assert.deepEqual([note(view.host), view.loads()], ["", 2]);
  assert.equal(textByTestId(view.host, "review-place"), "2 of 2");
  view.close();
});

void test("an edit on the screen waits for the person to ask for the new proposals", async () => {
  const view = await open([true, false]);
  change(view.host, "review-category-0", "lazer");
  await view.wait();
  assert.deepEqual([note(view.host), view.loads()], ["There are new proposals.", 1]);
  press(view.host, "review-refresh-read");
  await finish();
  assert.deepEqual([note(view.host), view.loads()], ["", 2]);
  assert.equal(view.host.querySelector<HTMLSelectElement>("[data-testid='review-category-0']")?.value, "lazer");
  view.close();
});

void test("a refresh that takes too long, or is lost, leaves a button", async () => {
  const slow = await open([true]);
  await slow.wait(30);
  assert.equal(note(slow.host), "The proposals are still being worked out.");
  slow.close();
  const lost = await open([true, refused(503, "database_unavailable")]);
  await lost.wait();
  assert.equal(note(lost.host), "The proposals are still being worked out.");
  lost.close();
  const quiet = await open([refused(503, "database_unavailable")]);
  assert.equal(note(quiet.host), "");
  quiet.close();
});
