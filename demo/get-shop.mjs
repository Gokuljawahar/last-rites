// Fetches the demo shop, full history included, to .work/shop.
import { existsSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
if (existsSync(".work/shop")) console.log(".work/shop is already there");
else { mkdirSync(".work", { recursive: true }); execFileSync("git", ["clone", "-q", "https://github.com/Gokuljawahar/last-rites-demo-shop.git", ".work/shop"], { stdio: "inherit" }); console.log("Demo shop ready in .work/shop"); }
