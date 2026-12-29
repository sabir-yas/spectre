// Generates lib/schema.d.ts from FastAPI's OpenAPI. `--check` fails if it is out of date.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import openapiTS, { astToString } from "openapi-typescript";

const spec = execFileSync("uv", ["run", "--no-project", "python", "-c",
  "import json; from api.main import app; print(json.dumps(app.openapi()))"],
  { cwd: new URL("../..", import.meta.url), encoding: "utf8", env: { ...process.env, SPECTRE_EVAL: "1" } });
const generated = astToString(await openapiTS(JSON.parse(spec)));
const file = new URL("../lib/schema.d.ts", import.meta.url);

if (!process.argv.includes("--check")) writeFileSync(file, generated);
else if (readFileSync(file, "utf8").replaceAll("\r\n", "\n") !== generated) {
  console.error("lib/schema.d.ts is stale. Run: npm run types --prefix web");
  process.exit(1);
}
