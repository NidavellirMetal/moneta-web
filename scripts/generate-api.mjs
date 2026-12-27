/**
 * Generate the client types from the vendored contract.
 *
 * `Json` is any JSON value, and refers to itself. TypeScript refuses that inside
 * an interface (TS2502), so it becomes `unknown`: a reader has to check it anyway.
 * A binary field is a file, not a text.
 */
import { readFile, writeFile } from "node:fs/promises";

import openapiTS, { astToString, COMMENT_HEADER } from "openapi-typescript";
import ts from "typescript";

const SOURCE = new URL("../vendor/moneta/openapi.json", import.meta.url);
const TARGET = new URL("../src/generated/schema.ts", import.meta.url);
const ANY_JSON = "#/components/schemas/Json";

const nodes = await openapiTS(JSON.parse(await readFile(SOURCE, "utf8")), {
  transform: (schema, { path }) => {
    if (path === ANY_JSON) {
      return ts.factory.createKeywordTypeNode(ts.SyntaxKind.UnknownKeyword);
    }
    return schema.format === "binary" ? ts.factory.createTypeReferenceNode("File") : undefined;
  },
});
await writeFile(TARGET, `${COMMENT_HEADER}${astToString(nodes)}`);
