import { expect, test } from "vitest";
import { effortsOf, FALLBACK_MODELS, knownModels, menuModels, modelText, rememberModels } from "./models";

const list = [
  { value: "default", displayName: "Default (recommended)" },
  { value: "opus", displayName: "Opus 5.5", supportedEffortLevels: ["low", "high", "max"] },
  { value: "haiku", displayName: "Haiku", supportsEffort: false },
  { value: "sonnet", displayName: "Sonnet" },
];

test("menuModels drops the default entry", () => {
  expect(menuModels(list).map((m) => m.value)).toEqual(["opus", "haiku", "sonnet"]);
});

test("effortsOf follows supportedEffortLevels, in order", () => {
  expect(effortsOf(list[1])).toEqual(["low", "high", "max"]);
  expect(effortsOf(list[2])).toEqual([]);
  expect(effortsOf(list[3])).toEqual(["low", "medium", "high", "xhigh", "max"]);
  expect(effortsOf(undefined)).toEqual([]);
});

test("modelText shows name and effort", () => {
  expect(modelText(list, "opus", "high")).toBe("Opus 5.5 · high");
  expect(modelText(list, "opus", "")).toBe("Opus 5.5");
  expect(modelText(list, "", "")).toBe("Modèle");
});

test("knownModels: the last list, else the fallback, never throws", () => {
  const box = new Map<string, string>();
  const storage = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) };
  expect(knownModels(storage)).toBe(FALLBACK_MODELS);
  rememberModels(list, storage);
  expect(knownModels(storage).map((m) => m.value)).toEqual(["opus", "haiku", "sonnet"]);
  box.set("atelier.models", "{oops");
  expect(knownModels(storage)).toBe(FALLBACK_MODELS);
  expect(knownModels({ getItem: () => { throw new Error("denied"); } })).toBe(FALLBACK_MODELS);
});
