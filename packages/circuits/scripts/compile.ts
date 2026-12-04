// Compile credit.circom -> build/credit.r1cs, build/credit_js/credit.wasm, build/credit.sym
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { paths } from "./paths.js";

mkdirSync(paths.build, { recursive: true });
const circom = process.platform === "win32" ? "circom.exe" : "circom";
const args = [
  paths.circuit,
  "--r1cs",
  "--wasm",
  "--sym",
  "--O2",
  "-l",
  resolve(paths.root, "node_modules"),
  "-o",
  paths.build,
];
console.log(`$ ${circom} ${args.join(" ")}`);
execFileSync(circom, args, { stdio: "inherit" });
