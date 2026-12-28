import assert from "node:assert/strict";
import { test } from "node:test";

import { answer, codeOf, fakeApi, offlineApi, record, type Seen } from "../test/api.ts";
import { reportActions } from "./reports.ts";
import { isFailure } from "./outcome.ts";

const pending = { count: 2, total_minor: -300 };
const QUERY = { tab: "trends", year: "2099", dimension: "category", key: "varias", years: 1 } as const;

type Bodies = Readonly<Record<string, unknown>>;

function engine(bodies: Bodies, seen: Seen[] = []) {
  return reportActions(record(fakeApi((request) => {
    const { pathname, searchParams } = new URL(request.url);
    const key = searchParams.get("key");
    const body = bodies[key === null ? pathname : `${pathname}#${key}`] ?? bodies[pathname];
    return body === undefined ? answer(404, { code: "not_found" }) : answer(200, body);
  }), seen));
}

const ANNUAL = "/api/v1/reports/annual";
const TREND = "/api/v1/reports/trends";
const TAGS = "/api/v1/reports/tags";
const CATEGORIES = "/api/v1/categories";
const MEMBERS = "/api/v1/members";

void test("the annual history comes with the categories for its colours", async () => {
  const page = await engine({ [ANNUAL]: { pending, years: [] }, [CATEGORIES]: { items: [] } }).annual();
  assert.deepEqual(page, { report: { pendingCount: 2, pendingMinor: -300, years: [] }, categories: [] });
  assert.equal(codeOf(await engine({ [CATEGORIES]: { items: [] } }).annual()), "not_found");
  assert.equal(codeOf(await engine({ [ANNUAL]: { pending, years: [] } }).annual()), "not_found");
});

void test("a trend asks for the days of its years", async () => {
  const seen: Seen[] = [];
  await engine({ [TREND]: { pending, points: [] } }, seen).trend({ ...QUERY, years: 3 });
  assert.deepEqual(seen[0]?.query, { from: "2097-01-01", to: "2099-12-31", dimension: "category", key: "varias" });
});

void test("a merchant is asked for as the ledger keeps it", async () => {
  const seen: Seen[] = [];
  const actions = engine({ [TREND]: { pending, points: [] } }, seen);
  await actions.trend({ ...QUERY, dimension: "merchant", key: "  café  do joão " });
  await actions.trend({ ...QUERY, dimension: "tag", key: "Férias" });
  assert.deepEqual(seen.map(({ query }) => (query as { readonly key: string }).key), ["CAFE DO JOAO", "Férias"]);
});

void test("a tag gets the id that the list of lines filters by", async () => {
  const row = { kind: "trip", total_minor: 100, first: "2099-04-01", last: "2099-04-02" };
  const bodies = { [TAGS]: { pending, tags: [{ ...row, name: "a" }, { ...row, name: "b" }] }, "/api/v1/tags": { items: [{ id: "g1", name: "a", kind: "trip" }] } };
  const page = await engine(bodies).tags("2099");
  assert.ok(!isFailure(page));
  assert.deepEqual(page.tags.map(({ name, id }) => [name, id]), [["a", "g1"], ["b", ""]]);
  assert.equal(codeOf(await engine({ "/api/v1/tags": { items: [] } }).tags("2099")), "not_found");
  assert.equal(codeOf(await engine({ [TAGS]: bodies[TAGS] }).tags("2099")), "not_found");
});

void test("a tag after the first page of tags has its id too", async () => {
  const actions = reportActions(fakeApi((request) => {
    const url = new URL(request.url);
    if (url.pathname === TAGS) {
      return answer(200, { pending, tags: [{ kind: "trip", total_minor: 100, first: "2099-04-01", last: "2099-04-02", name: "b" }] });
    }
    return answer(200, url.searchParams.get("cursor") === null ? { items: [{ id: "g1", name: "a", kind: "trip" }], next_cursor: "2" } : { items: [{ id: "g2", name: "b", kind: "trip" }] });
  }));
  const page = await actions.tags("2099");
  assert.deepEqual(isFailure(page) ? [] : page.tags.map(({ id }) => id), ["g2"]);
});

void test("the beneficiaries are the sum of a trend for each member, the largest first", async () => {
  const seen: Seen[] = [];
  const members = { items: [{ id: "m1", display_name: "Membro Um" }, { id: "m2", display_name: "Membro Dois" }, { id: "m3", display_name: "Membro Três" }, {}] };
  const points = (...amounts: readonly number[]) => ({ pending, points: amounts.map((amount_minor, index) => ({ period: `2099-0${String(index + 1)}`, amount_minor })) });
  const actions = engine({ [MEMBERS]: members, [`${TREND}#m1`]: points(100, 50), [`${TREND}#m2`]: points(400), [`${TREND}#m3`]: points(0) }, seen);
  assert.deepEqual(await actions.people("2099"), {
    pendingCount: 2,
    pendingMinor: -300,
    people: [{ id: "m2", name: "Membro Dois", totalMinor: 400 }, { id: "m1", name: "Membro Um", totalMinor: 150 }],
  });
  assert.equal(seen.filter((call) => call.path === TREND).length, 3);
  assert.deepEqual(await engine({ [MEMBERS]: { items: [] } }).people("2099"), { pendingCount: 0, pendingMinor: 0, people: [] });
});

void test("one series that fails makes the list of beneficiaries fail, because its total would be wrong", async () => {
  const members = { items: [{ id: "m1", display_name: "Membro Um" }, { id: "m2", display_name: "Membro Dois" }] };
  assert.equal(codeOf(await engine({ [MEMBERS]: members, [`${TREND}#m1`]: { pending, points: [] } }).people("2099")), "not_found");
  assert.equal(codeOf(await engine({ [MEMBERS]: {} }).people("2099")), "invalid_body");
});

void test("the names of the series come from the catalogue", async () => {
  const actions = reportActions(offlineApi());
  assert.equal(codeOf(await actions.catalog()), "offline");
  assert.equal(codeOf(await actions.subcategories("c1")), "offline");
});
