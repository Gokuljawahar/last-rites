// Fetches the demo shop, full history included, to .work/shop, at the commit the stored evidence was gathered on.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const { sha } = JSON.parse(readFileSync("evidence/run-1/run.json", "utf8"));
if (existsSync(".work/shop")) console.log(".work/shop is already there");
else {
  mkdirSync(".work", { recursive: true });
  execFileSync("git", ["clone", "-q", "https://github.com/Gokuljawahar/last-rites-demo-shop.git", ".work/shop"], { stdio: "inherit" });
  execFileSync("git", ["-C", ".work/shop", "-c", "advice.detachedHead=false", "checkout", "-q", sha], { stdio: "inherit" });
  console.log(`Demo shop ready in .work/shop at ${sha.slice(0, 8)}`);
}
