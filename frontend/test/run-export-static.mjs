import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));

function resolvePython() {
  if (process.env.PYTHON) return process.env.PYTHON;
  for (const rel of ["../../.venv/Scripts/python.exe", "../../.venv/bin/python"]) {
    const candidate = fileURLToPath(new URL(rel, import.meta.url));
    if (existsSync(candidate)) return candidate;
  }
  if (spawnSync("python3", ["--version"], { encoding: "utf-8" }).status === 0) return "python3";
  return "python";
}

const pyExe = resolvePython();
const res = spawnSync(pyExe, ["scripts/export_static.py"], {
  cwd: REPO_ROOT,
  stdio: "inherit",
});
if (res.error) {
  console.error(res.error.message);
  process.exit(1);
}
process.exit(res.status ?? 1);
