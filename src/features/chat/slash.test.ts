import { describe, expect, it } from "vitest";
import { asCommands, contextView, filterSlash, knownCommands, mcpRows, mergeCommands, rememberCommands, resolveSlash, toMarkdown, turnRows } from "./slash";

const cli = asCommands([
  { name: "compact", description: "Clear history", argumentHint: "<instructions>" },
  { name: "usage", description: "Show usage", argumentHint: "", aliases: ["cost", "stats"] },
  { name: "clear", description: "Clear", argumentHint: "", aliases: ["reset"] },
  { name: "color", description: "Prompt bar color", argumentHint: "" },
  { name: "code-review", description: "Review a PR", argumentHint: "" },
  { name: "my-skill", description: "Does things", argumentHint: "" },
  { bad: true },
]);
const list = mergeCommands(cli);
const byName = (n: string) => list.find((c) => c.name === n);

describe("mergeCommands", () => {
  it("keeps CLI commands, adds the app's own, hides terminal-only ones", () => {
    expect(byName("my-skill")?.run).toBe("send");
    expect(byName("compact")).toMatchObject({ run: "send", description: "Résumer la conversation pour libérer du contexte", argumentHint: "<instructions>" });
    expect(byName("rewind")?.run).toBe("rewind");
    expect(byName("color")).toBeUndefined();
  });
  it("app commands win over the CLI rows of the same name and keep their aliases", () => {
    expect(byName("usage")).toMatchObject({ run: "usage", aliases: ["cost", "stats"], description: "Voir l'usage et le coût" });
    expect(byName("cost")).toBeUndefined(); // an alias of /usage, not a second row
  });
  it("is sorted and works without any CLI list", () => {
    expect(list.map((c) => c.name)).toEqual([...list.map((c) => c.name)].sort((a, b) => a.localeCompare(b)));
    expect(mergeCommands([]).map((c) => c.name)).toContain("resume");
  });
});

describe("filterSlash", () => {
  it("ranks name prefix, alias prefix, then substrings", () => {
    const names = filterSlash(list, "co").map((c) => c.name);
    expect(names.slice(0, 4)).toEqual(["code-review", "compact", "config", "context"]);
    expect(names).toContain("usage"); // alias « cost »
    expect(names.indexOf("usage")).toBeGreaterThan(names.indexOf("context"));
  });
  it("matches descriptions and returns everything for an empty query", () => {
    expect(filterSlash(list, "markdown").map((c) => c.name)).toEqual(["export"]);
    expect(filterSlash(list, "")).toHaveLength(list.length);
  });
});

describe("resolveSlash", () => {
  it("runs the app's commands, by name or alias, with their argument", () => {
    expect(resolveSlash("/context", list)).toEqual({ run: "context", arg: "" });
    expect(resolveSlash("/stats", list)).toEqual({ run: "usage", arg: "" });
    expect(resolveSlash("/reset", list)).toEqual({ run: "clear", arg: "" });
    expect(resolveSlash("/model opus", list)).toEqual({ run: "model", arg: "opus" });
  });
  it("sends the rest as typed, /review as /code-review when the CLI lacks it", () => {
    expect(resolveSlash("/compact garde les tests", list)).toEqual({ run: "send", text: "/compact garde les tests" });
    expect(resolveSlash("/my-skill", list)).toEqual({ run: "send", text: "/my-skill" });
    expect(resolveSlash("/review 12", list)).toEqual({ run: "send", text: "/code-review 12" });
    expect(resolveSlash("/review", mergeCommands(asCommands([{ name: "review" }])))).toEqual({ run: "send", text: "/review" });
    expect(resolveSlash("bonjour", list)).toEqual({ run: "send", text: "bonjour" });
  });
});

describe("storage", () => {
  it("round-trips and survives garbage", () => {
    const mem = new Map<string, string>();
    const st = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    rememberCommands(cli, st);
    expect(knownCommands(st)).toEqual(cli);
    mem.set("atelier.commands", "{");
    expect(knownCommands(st)).toEqual([]);
  });
});

describe("boxes", () => {
  it("reads the context, MCP and turns answers defensively", () => {
    expect(contextView(null)).toBeNull();
    expect(
      contextView({ totalTokens: 50, maxTokens: 200, percentage: 25, categories: [{ id: "messages", name: "Messages", tokens: 50, kind: "used" }, { id: "x", name: "Deferred", tokens: 9, kind: "deferred" }, { name: "Empty", tokens: 0 }] }),
    ).toEqual({ percentage: 25, totalTokens: 50, maxTokens: 200, rows: [{ name: "Messages", tokens: 50 }] });
    expect(mcpRows([{ name: "fs", status: "connected", scope: "user", tools: ["a", "b"] }, { nope: 1 }])).toEqual([
      { name: "fs", status: "Connecté", scope: "user", tools: 2 },
    ]);
    expect(turnRows([{ turnId: "a", text: "1" }, { turnId: "b", text: "2" }, { turnId: 3 }]).map((t) => t.turnId)).toEqual(["b", "a"]);
  });
  it("exports the conversation as Markdown", () => {
    expect(
      toMarkdown([
        { id: "u1", role: "user", text: "Salut" },
        { id: "a2", role: "assistant", live: null, status: "done", blocks: [{ type: "thinking", text: "hm" }, { type: "tool", id: "t", name: "Read", input: {}, status: "done" }, { type: "text", text: "Fait." }] },
      ]),
    ).toBe("## Toi\n\nSalut\n\n## Claude\n\n_Outil : Read_\n\nFait.\n");
  });
});
