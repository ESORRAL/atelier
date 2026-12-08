/** Pure table of the `/` commands: merge with the CLI list, aliases, filtering, and who runs what. */
import type { SlashCommand } from "../../ipc/claude";
import type { ChatMessage } from "./reduce";

/** What the app does itself instead of sending the text to the CLI. */
export type AppAction =
  | "resume" | "clear" | "model" | "permissions" | "config" | "usage" | "agents"
  | "status" | "help" | "context" | "mcp" | "memory" | "export" | "rewind";
export type Slash = SlashCommand & { run: AppAction | "send" };

// These are terminal screens: in driven mode the CLI has none of them, so the app plays them itself.
const APP: [string, AppAction, string][] = [
  ["resume", "resume", "Reprendre une session passée"],
  ["clear", "clear", "Nouvelle conversation dans le même dossier"],
  ["model", "model", "Changer de modèle et d'effort"],
  ["effort", "model", "Changer l'effort de réflexion"],
  ["permissions", "permissions", "Changer le mode de permission"],
  ["config", "config", "Ouvrir les réglages"],
  ["cost", "usage", "Voir le coût et l'usage"],
  ["usage", "usage", "Voir l'usage et le coût"],
  ["agents", "agents", "Voir les agents"],
  ["status", "status", "Afficher le panneau de la session"],
  ["help", "help", "Lister toutes les commandes"],
  ["context", "context", "Voir l'occupation du contexte"],
  ["mcp", "mcp", "Voir les serveurs MCP"],
  ["memory", "memory", "Ouvrir un fichier mémoire CLAUDE.md"],
  ["export", "export", "Copier la conversation en Markdown"],
  ["rewind", "rewind", "Restaurer les fichiers à un message précédent"],
];
const APP_BY_NAME = new Map(APP.map(([name, run, description]) => [name, { run, description }]));

// French text for the CLI commands sent as they are; skills and personal commands keep their own.
const SENT_FR: Record<string, string> = {
  compact: "Résumer la conversation pour libérer du contexte",
  init: "Créer un CLAUDE.md pour ce projet",
  review: "Relire une pull request",
};

// Terminal-only commands with no effect when the CLI is driven by the app: not offered.
const HIDDEN = new Set([
  "color", "focus", "heapdump", "vim", "terminal-setup", "theme", "statusline",
  "exit", "ide", "keybindings", "login", "logout", "doctor", "upgrade",
]);

/** The CLI's raw list (`session_info "commands"` or `commands_changed`), shape checked. */
export function asCommands(data: unknown): SlashCommand[] {
  if (!Array.isArray(data)) return [];
  return data
    .filter((c) => typeof c?.name === "string" && c.name)
    .map((c) => ({
      name: c.name.replace(/^\//, ""),
      description: typeof c.description === "string" ? c.description : "",
      argumentHint: typeof c.argumentHint === "string" ? c.argumentHint : "",
      ...(Array.isArray(c.aliases) && { aliases: c.aliases.filter((a: unknown): a is string => typeof a === "string") }),
    }));
}

/** CLI commands plus the app's own, the terminal-only ones left out, sorted by name. */
export function mergeCommands(cli: SlashCommand[]): Slash[] {
  const out = new Map<string, Slash>();
  for (const c of cli) {
    if (HIDDEN.has(c.name) || out.has(c.name)) continue;
    const app = APP_BY_NAME.get(c.name);
    out.set(c.name, { ...c, run: app?.run ?? "send", description: app?.description ?? SENT_FR[c.name] ?? c.description });
  }
  const aliases = new Set([...out.values()].flatMap((c) => c.aliases ?? []));
  for (const [name, run, description] of APP)
    if (!out.has(name) && !aliases.has(name)) out.set(name, { name, description, argumentHint: "", run });
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Commands for the query typed after `/`: name prefix, alias prefix, then name or description containing it. */
export function filterSlash(list: Slash[], query: string): Slash[] {
  const q = query.toLowerCase();
  const rank = (c: Slash) =>
    c.name.toLowerCase().startsWith(q) ? 0
      : c.aliases?.some((a) => a.toLowerCase().startsWith(q)) ? 1
        : c.name.toLowerCase().includes(q) ? 2
          : c.description.toLowerCase().includes(q) ? 3
            : -1;
  return list
    .map((c) => [rank(c), c] as const)
    .filter(([r]) => r >= 0)
    .sort((a, b) => a[0] - b[0])
    .map(([, c]) => c);
}

export type Resolved = { run: AppAction; arg: string } | { run: "send"; text: string };

/** Who runs a message: the app (its own commands, by name or alias) or the CLI (the text, maybe renamed). */
export function resolveSlash(text: string, list: Slash[]): Resolved {
  const m = /^\/(\S+)\s*([\s\S]*)$/.exec(text.trim());
  if (!m) return { run: "send", text };
  const [, name, arg] = m;
  const c = list.find((x) => x.name === name) ?? list.find((x) => x.aliases?.includes(name));
  if (c && c.run !== "send") return { run: c.run, arg };
  // Some CLI versions only ship the review as the `code-review` skill.
  if (name === "review" && !c && list.some((x) => x.name === "code-review")) return { run: "send", text: `/code-review${arg ? ` ${arg}` : ""}` };
  return { run: "send", text };
}

const COMMANDS_KEY = "atelier.commands";
/** The last list a session gave (CLI side only), for the welcome screen. */
export function knownCommands(storage: Pick<Storage, "getItem"> = localStorage): SlashCommand[] {
  try {
    return asCommands(JSON.parse(storage.getItem(COMMANDS_KEY) ?? "[]"));
  } catch {
    return [];
  }
}
export function rememberCommands(list: SlashCommand[], storage: Pick<Storage, "setItem"> = localStorage) {
  try {
    if (list.length) storage.setItem(COMMANDS_KEY, JSON.stringify(list));
  } catch {
    /* storage unavailable: the app's own commands stay */
  }
}

/** The conversation as Markdown for `/export`: text and tool names, no thinking. */
export function toMarkdown(messages: ChatMessage[]): string {
  const parts = messages.map((m) =>
    m.role === "user"
      ? `## Toi\n\n${m.text}`
      : `## Claude\n\n${m.blocks.map((b) => (b.type === "text" ? b.text : b.type === "tool" ? `_Outil : ${b.name}_` : "")).filter(Boolean).join("\n\n")}`,
  );
  return `${parts.join("\n\n")}\n`;
}

// Context rows by their stable id; an unknown id keeps the CLI's own name.
const CONTEXT_FR: Record<string, string> = {
  system_prompt: "Consigne système",
  system_tools: "Outils système",
  mcp_tools: "Outils MCP",
  mcp_instructions: "Instructions MCP",
  custom_agents: "Agents personnalisés",
  memory_files: "Fichiers mémoire",
  skills: "Skills",
  messages: "Messages",
  autocompact_buffer: "Réserve de compactage auto",
  compact_buffer: "Réserve de compactage",
  free_space: "Espace libre",
};
export type ContextView = { percentage: number; totalTokens: number; maxTokens: number; rows: { name: string; tokens: number }[] };
/** `session_info "context"` reduced to what the box shows; null when the shape is not understood. */
export function contextView(data: unknown): ContextView | null {
  const d = data as Record<string, any> | null;
  if (!d || typeof d.totalTokens !== "number" || typeof d.maxTokens !== "number") return null;
  const rows = (Array.isArray(d.categories) ? d.categories : [])
    .filter((c: any) => typeof c?.tokens === "number" && c.tokens > 0 && c.kind !== "deferred")
    .map((c: any) => ({ name: CONTEXT_FR[c.id] ?? String(c.name ?? "?"), tokens: c.tokens }));
  const percentage = typeof d.percentage === "number" ? d.percentage : d.maxTokens ? (100 * d.totalTokens) / d.maxTokens : 0;
  return { percentage, totalTokens: d.totalTokens, maxTokens: d.maxTokens, rows };
}

const MCP_STATUS: Record<string, string> = {
  connected: "Connecté",
  failed: "En échec",
  "needs-auth": "Authentification requise",
  pending: "En attente",
  disabled: "Désactivé",
};
export type McpRow = { name: string; status: string; scope: string; tools: number; error?: string };
/** `session_info "mcp"` (already filtered by the bridge) as rows. */
export function mcpRows(data: unknown): McpRow[] {
  if (!Array.isArray(data)) return [];
  return data
    .filter((s) => typeof s?.name === "string")
    .map((s) => ({
      name: s.name,
      status: MCP_STATUS[s.status] ?? String(s.status ?? "inconnu"),
      scope: typeof s.scope === "string" ? s.scope : "",
      tools: Array.isArray(s.tools) ? s.tools.length : 0,
      ...(typeof s.error === "string" && { error: s.error }),
    }));
}

/** `session_info "turns"`: the messages sent in this session, newest first. */
export function turnRows(data: unknown): { turnId: string; text: string }[] {
  if (!Array.isArray(data)) return [];
  return data.filter((t) => typeof t?.turnId === "string" && typeof t.text === "string").reverse();
}

/** French number with thousands separator: 12 400. */
export const num = (n: number) => Math.round(n).toLocaleString("fr-FR");
