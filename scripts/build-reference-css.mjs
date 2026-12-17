import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
const require = createRequire(import.meta.resolve("vite"));
const postcss = require("postcss");
const root = "public/prototypes/assets/";
const groups = [
  ["03-execution/prototype.css", ""],
  ["05-tasks/tasks.css", ".tasks-page"],
  ["05-tasks/workbench-01.css", ".tasks-page"],
  ["07-projects/projects.css", ".projects-page"],
  ["04-configuration/configuration.css", ".configuration-page"],
  ["06-models/models.css", ".models-page"],
  ["08-reports/reports.css", ".reports-page"],
  ["09-knowledge/knowledge.css", ".knowledge-page"],
  ["09-knowledge/regulations.css", ".knowledge-page"],
  ["10-system/system.css", ".system-page"],
  ["03-execution/case-execution.css", ".execution-page"],
  ["03-execution/stage-details.css", ".execution-page"],
  ["03-execution/simulation-media.css", ".execution-page"],
  ["shared/project-scope.css", ""],
  ["shared/bright-theme.css", ""],
  ["shared/navigation-glass.css", ""],
  ["shared/typography.css", ""],
];
function split(selector) {
  const out = [];
  let level = 0,
    quote = "",
    start = 0;
  for (let i = 0; i < selector.length; i++) {
    const c = selector[i];
    if (quote) {
      if (c === quote && selector[i - 1] !== "\\") quote = "";
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === "(" || c === "[") level++;
    else if (c === ")" || c === "]") level--;
    else if (c === "," && level === 0) {
      out.push(selector.slice(start, i));
      start = i + 1;
    }
  }
  out.push(selector.slice(start));
  return out;
}
let output =
  "/* Scoped copies of supplied prototype styles. Generated; source HTML and JS are never mounted. */\n";
for (const [file, klass] of groups) {
  const path = root + file,
    ast = postcss.parse(readFileSync(path, "utf8")),
    scope = ".native-ui" + klass;
  ast.walkRules((rule) => {
    if (rule.parent.type === "atrule" && /keyframes/.test(rule.parent.name))
      return;
    rule.selector = split(rule.selector)
      .map((raw) => {
        let s = raw.trim();
        if (s === ":root") return scope;
        if (
          /^\.(tasks-page|models-page|configuration-page|projects-page|knowledge-page|reports-page|system-page|execution-page)(?=[.# :>]|$)/.test(
            s,
          )
        )
          return ".native-ui" + s;
        if (/^(html|body)(?=[\s.#:[>]|$)/.test(s)) {
          s = s.replace(/^(html|body)/, scope);
          return s.replace(/\bbody\b/g, scope);
        }
        return scope + " " + s;
      })
      .join(",");
  });
  ast.walkDecls((decl) => {
    decl.important = false;
    decl.value = decl.value.replace(
      /url\((['"]?)(?!data:|https?:|\/|#)([^)'"]+)\1\)/g,
      (_m, q, asset) =>
        "url(" +
        q +
        "/prototypes/assets/" +
        new URL(asset, "http://assets/" + file).pathname.slice(1) +
        q +
        ")",
    );
  });
  output += "\n/* " + file + " */\n" + ast.toString();
}
mkdirSync("src/styles/reference", { recursive: true });
writeFileSync("src/styles/reference/prototype.css", output);
console.log(
  "Generated scoped reference styles from " + groups.length + " files",
);
