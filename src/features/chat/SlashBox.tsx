import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { sessionInfo, sessionRewind, sessionsList, type RewindResult, type SessionEntry } from "../../ipc/claude";
import { memoryOpen } from "../../ipc/desktop";
import { contextView, mcpRows, num, turnRows, type AppAction, type Slash } from "./slash";

/** The `/` commands answered by a box (the others act right away). */
export type BoxAction = Extract<AppAction, "resume" | "help" | "context" | "mcp" | "memory" | "rewind">;
export const BOX_ACTIONS: AppAction[] = ["resume", "help", "context", "mcp", "memory", "rewind"];
/** These read the running session: not available on the welcome screen. */
export const NEEDS_SESSION: AppAction[] = ["context", "mcp", "rewind", "export", "clear"];

const TITLES: Record<BoxAction, string> = {
  resume: "Reprendre une session",
  help: "Commandes",
  context: "Contexte",
  mcp: "Serveurs MCP",
  memory: "Mémoire",
  rewind: "Restaurer les fichiers",
};
const errText = (e: unknown) => (typeof e === "string" ? e : "Une erreur est survenue.");

/** Commands that only move around the app shell; true when handled. */
export function runShell(action: AppAction): boolean {
  const tab = action === "config" ? "settings" : action === "usage" || action === "agents" ? action : null;
  if (tab) window.dispatchEvent(new CustomEvent("atelier:goto", { detail: tab }));
  else if (action === "status") window.dispatchEvent(new CustomEvent("atelier:panel"));
  return !!tab || action === "status";
}

type Props = {
  action: BoxAction;
  sessionKey: string | null;
  cwd: string;
  commands: Slash[];
  onResume: (e: SessionEntry) => void;
  onClose: () => void;
};

/** Native modal dialog (focus kept inside, Échap closes) holding the answer of one `/` command. */
export function SlashBox({ action, sessionKey, cwd, commands, onResume, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  const close = () => ref.current?.close();
  const body: Record<BoxAction, () => ReactNode> = {
    help: () => <Help commands={commands} />,
    resume: () => <Resume onPick={(e) => { onClose(); onResume(e); }} />, // the tab changes: no close event to wait for
    context: () => <Context sessionKey={sessionKey!} />,
    mcp: () => <Mcp sessionKey={sessionKey!} />,
    memory: () => <Memory cwd={cwd} onDone={close} />,
    rewind: () => <Rewind sessionKey={sessionKey!} />,
  };
  return (
    <dialog ref={ref} className="slashbox" aria-labelledby={id} onClose={onClose}>
      <div className="slashbox__head">
        <h2 id={id} className="slashbox__title">{TITLES[action]}</h2>
        <button type="button" className="btn btn--ghost" onClick={close}>Fermer</button>
      </div>
      <div className="slashbox__body">{body[action]()}</div>
    </dialog>
  );
}

/** One IPC answer: undefined while loading. */
function useLoad<T>(load: () => Promise<T>): { data?: T; error?: string } {
  const [st, set] = useState<{ data?: T; error?: string }>({});
  useEffect(() => {
    let live = true;
    load().then((data) => live && set({ data }), (e) => live && set({ error: errText(e) }));
    return () => {
      live = false;
    };
  }, []);
  return st;
}
function Loading({ error }: { error?: string }) {
  return error ? <p className="chat__error" role="alert">{error}</p> : <p className="muted" role="status">Chargement…</p>;
}

function Help({ commands }: { commands: Slash[] }) {
  return (
    <>
      <p className="muted">Tape « / » dans le message pour filtrer cette liste.</p>
      <dl className="slashbox__list">
        {commands.map((c) => (
          <div key={c.name} className="slashbox__row">
            <dt className="slashbox__name">/{c.name}{c.argumentHint && <span className="slashbox__hint"> {c.argumentHint}</span>}</dt>
            <dd className="slashbox__desc">{c.description || "—"}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

function Resume({ onPick }: { onPick: (e: SessionEntry) => void }) {
  const { data, error } = useLoad(sessionsList);
  if (!data) return <Loading error={error} />;
  if (!data.length) return <p className="muted">Aucune session passée.</p>;
  return (
    <ul className="slashbox__list">
      {data.map((e) => (
        <li key={e.key}>
          <button type="button" className="session-row" onClick={() => onPick(e)}>
            <span className="session-row__title">{e.title || e.key}</span>
            <span className="session-row__meta">{e.cwd}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Context({ sessionKey }: { sessionKey: string }) {
  const { data, error } = useLoad(() => sessionInfo(sessionKey, "context"));
  if (data === undefined) return <Loading error={error} />;
  const v = contextView(data);
  if (!v) return <p className="muted">Le CLI n'a pas donné l'occupation du contexte.</p>;
  return (
    <>
      <p>
        <strong>{Math.round(v.percentage)} %</strong> du contexte utilisé · {num(v.totalTokens)} sur {num(v.maxTokens)} tokens
      </p>
      <dl className="slashbox__list">
        {v.rows.map((r) => (
          <div key={r.name} className="slashbox__row slashbox__row--line">
            <dt>{r.name}</dt>
            <dd className="slashbox__num">{num(r.tokens)} tokens</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

function Mcp({ sessionKey }: { sessionKey: string }) {
  const { data, error } = useLoad(() => sessionInfo(sessionKey, "mcp"));
  if (data === undefined) return <Loading error={error} />;
  const rows = mcpRows(data);
  if (!rows.length) return <p className="muted">Aucun serveur MCP pour cette session.</p>;
  return (
    <ul className="slashbox__list">
      {rows.map((r) => (
        <li key={r.name} className="slashbox__row">
          <span className="slashbox__name">{r.name}</span>
          <span className="slashbox__desc">
            {r.status}{r.scope && ` · ${r.scope}`} · {r.tools} outil{r.tools > 1 ? "s" : ""}
          </span>
          {r.error && <span className="slashbox__desc">{r.error}</span>}
        </li>
      ))}
    </ul>
  );
}

function Memory({ cwd, onDone }: { cwd: string; onDone: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const open = (scope: "user" | "project") => memoryOpen(scope, cwd).then(onDone, (e) => setError(errText(e)));
  return (
    <>
      <p className="muted">Le fichier s'ouvre dans ton éditeur.</p>
      <div className="slashbox__actions">
        <button type="button" className="btn" onClick={() => open("user")} title="~/.claude/CLAUDE.md">Mémoire personnelle</button>
        <button type="button" className="btn" onClick={() => open("project")} disabled={!cwd} title={cwd ? `${cwd}/CLAUDE.md` : undefined}>
          Mémoire du projet
        </button>
      </div>
      {error && <p className="chat__error" role="alert">{error}</p>}
    </>
  );
}

function Rewind({ sessionKey }: { sessionKey: string }) {
  const { data, error } = useLoad(() => sessionInfo(sessionKey, "turns"));
  const [turn, setTurn] = useState<{ turnId: string; text: string } | null>(null);
  const [result, setResult] = useState<RewindResult | null>(null);
  const [busy, setBusy] = useState(false);
  const note = <p className="muted">Seuls les fichiers reviennent en arrière : la conversation reste telle quelle.</p>;
  if (data === undefined) return <Loading error={error} />;
  if (result)
    return result.canRewind ? (
      <>
        <p role="status" tabIndex={-1} autoFocus>Fichiers restaurés. La conversation n'a pas changé.</p>
        {result.filesChanged?.length ? (
          <ul className="slashbox__list">{result.filesChanged.map((f) => <li key={f} className="slashbox__name">{f}</li>)}</ul>
        ) : (
          <p className="muted">Aucun fichier n'avait changé depuis ce message.</p>
        )}
      </>
    ) : (
      <p className="chat__error" role="alert" tabIndex={-1} autoFocus>Impossible de restaurer les fichiers : {result.error ?? "raison inconnue"}.</p>
    );
  if (turn)
    return (
      <>
        {note}
        <p>Remettre les fichiers dans l'état où ils étaient à ce message ?</p>
        <blockquote className="slashbox__quote">{turn.text}</blockquote>
        <div className="slashbox__actions">
          <button
            type="button"
            className="btn btn--primary"
            autoFocus
            disabled={busy}
            onClick={() => {
              setBusy(true);
              sessionRewind(sessionKey, turn.turnId).then(setResult, (e) => setResult({ canRewind: false, error: errText(e) }));
            }}
          >
            Restaurer les fichiers
          </button>
          <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => setTurn(null)}>Retour</button>
        </div>
      </>
    );
  const turns = turnRows(data);
  return (
    <>
      {note}
      {turns.length ? (
        <ul className="slashbox__list">
          {turns.map((t) => (
            <li key={t.turnId}>
              <button type="button" className="session-row" onClick={() => setTurn(t)}>
                <span className="session-row__title">{t.text}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">Aucun message envoyé dans cette session : rien à restaurer.</p>
      )}
    </>
  );
}
