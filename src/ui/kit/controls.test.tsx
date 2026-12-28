import assert from "node:assert/strict";
import { test } from "node:test";

import { act, useState } from "react";

import { renderWithLocale } from "../../test/render.tsx";
import { allByRole, byRole, click, press } from "../../test/roles.ts";
import { Button } from "./Button.tsx";
import { Menu } from "./Menu.tsx";
import { Switch } from "./Switch.tsx";

const LABEL = "Ações de Renda";
const UP = "Subir";
const COPY = "Duplicar";
const BESIDE = "Outra coisa";
const ON = "Ligada: Renda";

async function menu() {
  const done: string[] = [];
  const view = await renderWithLocale(
    <>
      <Menu label={LABEL}>
        {(then) => (
          <>
            <Button onClick={() => { done.push(UP); }}>{UP}</Button>
            <Button onClick={then(() => { done.push(`${COPY} ${String(document.activeElement === trigger())}`); })}>{COPY}</Button>
          </>
        )}
      </Menu>
      <Button>{BESIDE}</Button>
    </>,
    "pt-PT",
  );
  const trigger = () => byRole(view.host, "button", LABEL);
  return { ...view, done, trigger, isOpen: () => trigger().getAttribute("aria-expanded") === "true" };
}

void test("a menu shows its actions, and one that is repeated leaves it open", async () => {
  const view = await menu();
  assert.equal(view.isOpen(), false);
  assert.equal(allByRole(view.host, "button", UP).length, 0);
  await click(view.trigger());
  assert.ok(document.getElementById(view.trigger().getAttribute("aria-controls") ?? "") !== null);
  await click(byRole(view.host, "button", UP));
  await click(byRole(view.host, "button", UP));
  assert.equal(view.isOpen(), true);
  await click(byRole(view.host, "button", COPY));
  assert.equal(view.isOpen(), false);
  assert.deepEqual(view.done, [UP, UP, `${COPY} true`], "the button has the focus again before the action runs");
  view.unmount();
});

void test("Esc, a press beside it, and leaving it close a menu", async () => {
  const view = await menu();
  await click(view.trigger());
  const up = byRole(view.host, "button", UP);
  up.focus();
  await press(up, "Escape");
  assert.equal(view.isOpen(), false);
  assert.ok(document.activeElement === view.trigger());
  await press(view.trigger(), "Escape");
  await click(view.trigger());
  const send = async (target: Element) => {
    await act(async () => {
      target.dispatchEvent(new window.Event("pointerdown", { bubbles: true }));
      await Promise.resolve();
    });
  };
  await send(byRole(view.host, "button", COPY));
  assert.equal(view.isOpen(), true);
  await send(byRole(view.host, "button", BESIDE));
  assert.equal(view.isOpen(), false);
  await click(view.trigger());
  byRole(view.host, "button", UP).focus();
  await act(async () => {
    byRole(view.host, "button", COPY).focus();
    await Promise.resolve();
  });
  assert.equal(view.isOpen(), true);
  await act(async () => {
    byRole(view.host, "button", BESIDE).focus();
    await Promise.resolve();
  });
  assert.equal(view.isOpen(), false);
  assert.ok(document.activeElement === byRole(view.host, "button", BESIDE), "the focus stays where the person went");
  view.unmount();
});

function Turned({ busy = false }: { readonly busy?: boolean }) {
  const [on, setOn] = useState(false);
  return <Switch label={ON} on={on} busy={busy} onChange={setOn} />;
}

void test("a switch says its state, and does nothing while it is busy", async () => {
  const view = await renderWithLocale(<Turned />, "pt-PT");
  const button = byRole(view.host, "switch", ON);
  assert.equal(button.getAttribute("aria-checked"), "false");
  await click(button);
  assert.equal(button.getAttribute("aria-checked"), "true");
  await click(button);
  assert.equal(button.getAttribute("aria-checked"), "false");
  view.unmount();
  const busy = await renderWithLocale(<Turned busy />, "pt-PT");
  const waiting = byRole(busy.host, "switch", ON);
  assert.equal(waiting.getAttribute("aria-disabled"), "true");
  await click(waiting);
  assert.equal(waiting.getAttribute("aria-checked"), "false");
  busy.unmount();
});
