import type { ModelInfo } from "../../ipc/claude";

/** "Aucune confirmation": asked once when it is switched on, never again for what Claude does afterwards. */
export const BYPASS = "bypassPermissions";
export const confirmBypass = () =>
  window.confirm(
    "Aucune confirmation : Claude pourra modifier, supprimer ou envoyer n'importe quoi sans rien te demander, " +
      "y compris sur la consigne cachée d'une page web ou d'une note qu'il lit.\n\nActiver ce mode ?",
  );

/** Reasoning effort levels of Claude Code (`effort`), weakest first; "" = the model's own. Session-only. */
export const EFFORT_LEVELS = ["low", "medium", "high", "xhigh", "max"];

/** Levels a model accepts: its `supportedEffortLevels` when the SDK gives them, none when it says it has no effort. */
export function effortsOf(m: ModelInfo | undefined): string[] {
  if (!m || m.supportsEffort === false) return [];
  const own = m.supportedEffortLevels;
  return Array.isArray(own) ? EFFORT_LEVELS.filter((l) => own.includes(l)) : EFFORT_LEVELS;
}

/** The models by name: the SDK's « Default (recommended) » entry is left out. */
export const menuModels = (list: ModelInfo[]) =>
  list.filter((m) => typeof m?.value === "string" && typeof m.displayName === "string" && m.value !== "default" && !/^default\b/i.test(m.displayName));

/** Text of the closed menu: « Opus 5.5 · high ». */
export function modelText(models: ModelInfo[], model: string, effort: string): string {
  const name = models.find((m) => m.value === model)?.displayName || model || "Modèle";
  return effort ? `${name} · ${effort}` : name;
}

/** Offered before any session ever answered (the same aliases as Réglages). */
export const FALLBACK_MODELS: ModelInfo[] = [
  { value: "opus", displayName: "Opus" },
  { value: "sonnet", displayName: "Sonnet" },
  { value: "haiku", displayName: "Haiku" },
  { value: "fable", displayName: "Fable" },
];
const MODELS_KEY = "atelier.models";

/** The last model list a session gave, else the fallback. */
export function knownModels(storage: Pick<Storage, "getItem"> = localStorage): ModelInfo[] {
  try {
    const list = menuModels(JSON.parse(storage.getItem(MODELS_KEY) ?? "[]"));
    return list.length ? list : FALLBACK_MODELS;
  } catch {
    return FALLBACK_MODELS;
  }
}
export function rememberModels(list: ModelInfo[], storage: Pick<Storage, "setItem"> = localStorage) {
  const keep = menuModels(list).map(({ value, displayName, supportsEffort, supportedEffortLevels }) => ({ value, displayName, supportsEffort, supportedEffortLevels }));
  try {
    if (keep.length) storage.setItem(MODELS_KEY, JSON.stringify(keep));
  } catch {
    /* storage unavailable: the fallback list stays */
  }
}
