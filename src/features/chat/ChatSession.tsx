import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type RefObject } from "react";
import {
  permissionRespond,
  sessionClose,
  sessionHistory,
  sessionInfo,
  sessionInterrupt,
  sessionModels,
  sessionSend,
  sessionSetEffort,
  sessionSetModel,
  sessionSetPermissionMode,
  sessionStart,
  settingsGet,
  type ImageIn,
  type ModelInfo,
  type SessionEntry,
  type SessionEvent,
  type PermissionMode,
} from "../../ipc/claude";
import { PermissionHost } from "../../ui/PermissionDialog";
import { MessageView } from "./MessageView";
import { matchModel } from "./logic";
import { Composer } from "./Composer";
import { Menu } from "./Menu";
import { ModelMenu } from "./ModelMenu";
import { initialState, reduce } from "./reduce";
import { pendingCount, type Launch, type SessionTab } from "./sessions";
import { BYPASS, confirmBypass, knownModels, menuModels, rememberModels } from "./models";
import type { ChatInfo } from "./Chat";
import { asCommands, knownCommands, mergeCommands, rememberCommands, toMarkdown, type AppAction } from "./slash";
import { BOX_ACTIONS, runShell, SlashBox, type BoxAction } from "./SlashBox";

const STATE_LABEL: Record<string, string> = {
  starting: "Démarrage…",
  idle: "Prêt",
  running: "Claude écrit",
  waiting_permission: "En attente d'une autorisation",
  closed: "Session terminée",
  crashed: "Session interrompue",
};
export const MODES: [PermissionMode, string][] = [
  ["default", "Manuel"],
  ["acceptEdits", "Accepter les modifs"],
  ["plan", "Plan"],
  ["auto", "Automatique"],
  ["bypassPermissions", "Aucune confirmation"],
];
export const errText = (e: unknown) => (typeof e === "string" ? e : "Une erreur est survenue.");

type Props = {
  id: number;
  cwd: string;
  resume: SessionEntry | null;
  firstMessage: string | null; // typed on the welcome screen: sent as soon as the session is ready
  launch: Launch | null; // model, effort, mode and pictures chosen next to it
  active: boolean; // shown: owns the top-bar slot, the right panel and the permission dialog
  onStatus: (id: number, patch: Partial<Pick<SessionTab, "key" | "title" | "state" | "pending">>) => void;
  onStartError: (id: number, message: string) => void;
  onInfo?: (info: ChatInfo) => void;
  onEvent?: (key: string, e: SessionEvent) => void;
  interruptRef: RefObject<(() => void) | null>;
  recent: string[]; // working folders offered by « + »
  // Another working folder: the CLI cannot move a running session, so an empty one restarts there, else a new one opens.
  onMove: (id: number, dir: string, launch: Launch, empty: boolean) => void;
  onResume: (e: SessionEntry) => void; // `/resume`
};

/** One Claude session: its own reducer, channel and permission queue. Stays mounted while hidden. */
export function ChatSession({ id, cwd, resume, firstMessage, launch, active, onStatus, onStartError, onInfo, onEvent, interruptRef, recent, onMove, onResume }: Props) {
  const [s, dispatch] = useReducer(reduce, initialState);
  const [key, setKey] = useState<string | null>(null);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [chosenModel, setChosenModel] = useState<string | null>(null); // local choice wins over s.model
  const costBase = resume?.costUsd ?? 0; // index cost at resume; the SDK total restarts at 0
  const [mode, setMode] = useState<PermissionMode>(launch?.mode ?? "default");
  const [effort, setEffort] = useState<string>(launch?.effort ?? ""); // "" = the model's own default
  const [localError, setLocalError] = useState<string | null>(null);
  const keyRef = useRef<string | null>(null);
  const early = useRef<SessionEvent[]>([]); // events received before the key is known
  const queue = useRef<SessionEvent[]>([]);
  const frame = useRef(0);
  const alive = useRef(true);
  const started = useRef(false);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const follow = useRef(true);
  const [box, setBox] = useState<BoxAction | null>(null);
  const openModel = useRef<(() => void) | null>(null);
  const openMode = useRef<(() => void) | null>(null);
  const askedCommands = useRef(false);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  // Token buffer flushed at most once per frame (DESIGN.md §5.2).
  const handle = useCallback((e: SessionEvent) => {
    if (!alive.current) return;
    if (keyRef.current) onEventRef.current?.(keyRef.current, e);
    else early.current.push(e);
    queue.current.push(e);
    if (!frame.current) {
      frame.current = requestAnimationFrame(() => {
        frame.current = 0;
        queue.current.splice(0).forEach(dispatch);
      });
    }
  }, []);

  const start = async () => {
    try {
      // Re-read so defaults saved in Réglages apply to this new session.
      const settings = await settingsGet().catch(() => null);
      if (resume) {
        const past = await sessionHistory(resume.key);
        // Pending permission requests of a past session are obsolete.
        past.filter((e) => e.kind === "sdk" || e.kind === "user").forEach(dispatch);
        dispatch({ kind: "zero_cost" });
      }
      const pm = launch?.mode ?? settings?.defaultPermissionMode ?? "default";
      setMode(pm);
      const model = resume?.model ?? launch?.model ?? settings?.defaultModel ?? null;
      const k = await sessionStart(cwd, model, pm, resume?.claudeSessionId ?? null, handle, launch?.effort ?? null);
      if (!alive.current) {
        sessionClose(k).catch(() => {}); // the tab was closed while starting
        return;
      }
      keyRef.current = k;
      setKey(k);
      early.current.splice(0).forEach((e) => onEventRef.current?.(k, e));
    } catch (e) {
      if (alive.current) onStartError(id, errText(e));
    }
  };

  // Start once (StrictMode replays effects, refs survive); closing the tab unmounts and closes the session.
  useEffect(() => {
    alive.current = true;
    if (!started.current) {
      started.current = true;
      start();
    }
    return () => {
      alive.current = false;
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      if (keyRef.current) sessionClose(keyRef.current).catch(() => {});
    };
  }, []);

  // Models are loaded as soon as a key exists.
  useEffect(() => {
    // Retried at each state change: the bridge may not answer while still starting.
    if (key && !models.length)
      sessionModels(key).then((list) => {
        rememberModels(list); // offered before the next session answers
        setModels(menuModels(list));
      }, () => {});
  }, [key, s.sessionState, models.length]);

  // The full `/` list (descriptions, skills, personal commands) once the session is ready; retried after a failure.
  useEffect(() => {
    if (!key || s.sessionState !== "idle" || askedCommands.current) return;
    askedCommands.current = true;
    sessionInfo(key, "commands").then(
      (d) => {
        const list = asCommands(d);
        if (list.length) dispatch({ kind: "commands", commands: list });
      },
      () => (askedCommands.current = false),
    );
  }, [key, s.sessionState]);
  useEffect(() => {
    if (s.commands.some((c) => c.description)) rememberCommands(s.commands); // offered on the welcome screen
  }, [s.commands]);
  const commands = useMemo(() => mergeCommands(s.commands.length ? s.commands : knownCommands()), [s.commands]);

  // Auto-follow unless the user scrolled up by more than 48 px; also when the tab is shown again.
  useEffect(() => {
    const el = log.current;
    if (active && el && follow.current) el.scrollTop = el.scrollHeight;
  }, [s.messages, active]);

  // Shown again: focus goes to the composer, unless a permission dialog takes it.
  const pending = pendingCount(s.permissions);
  const hasPermission = pending > 0;
  useEffect(() => {
    if (active && !hasPermission) input.current?.focus();
  }, [active]);

  const firstUser = s.messages.find((m) => m.role === "user");
  const title = firstUser?.role === "user" ? firstUser.text : undefined;
  useEffect(() => {
    onStatus(id, { key, state: s.sessionState, pending, ...(title ? { title } : {}) });
  }, [onStatus, id, key, s.sessionState, pending, title]);

  const sendText = (text: string, images: ImageIn[] = []) => {
    if (!key) return;
    setLocalError(null);
    follow.current = true;
    sessionSend(key, text, images).catch((e) => setLocalError(errText(e)));
  };
  const pendingFirst = useRef(firstMessage);
  // The message typed on the welcome screen goes out once, when the bridge first reports idle.
  useEffect(() => {
    if (pendingFirst.current && key && s.sessionState === "idle") {
      const text = pendingFirst.current;
      pendingFirst.current = null;
      sendText(text, launch?.images);
    }
  }, [key, s.sessionState]);
  const interrupt = () => key && sessionInterrupt(key).catch((e) => setLocalError(errText(e)));
  if (active) interruptRef.current = interrupt;

  useEffect(() => {
    if (active) onInfo?.({ key, cwd, model: s.model, costUsd: costBase + s.costUsd, state: s.sessionState ? STATE_LABEL[s.sessionState] : null, working: s.sessionState === "running" });
  }, [active, onInfo, key, cwd, s.model, s.costUsd, costBase, s.sessionState]);
  const busy = s.sessionState === "running" || s.sessionState === "waiting_permission";
  const empty = s.messages.length === 0 && !pendingFirst.current && !resume;

  const last = s.messages[s.messages.length - 1];
  const runningTool =
    last?.role === "assistant" ? [...last.blocks].reverse().find((b) => b.type === "tool" && b.status === "running") : undefined;
  const announce =
    s.sessionState === "idle" && last?.role === "assistant" && last.status !== "running"
      ? "Réponse terminée"
      : runningTool?.type === "tool"
        ? `Outil ${runningTool.name} en cours`
        : s.sessionState === "running"
          ? "Claude écrit"
          : "";
  // A new state event ends the previous local error too.
  useEffect(() => setLocalError(null), [s.sessionState]);
  const shownModels = models.length ? models : knownModels(); // the last known list until this session answers
  const modelValue = chosenModel ?? matchModel(s.model, shownModels) ?? s.model ?? launch?.model ?? "";
  const error = localError ?? s.error;

  // `/` commands the app runs itself (slash.ts); a returned text shows under the field.
  const runCommand = (action: AppAction): string | void | Promise<string | void> => {
    if (runShell(action)) return;
    // Closing or rewinding under a running turn would cut the work, or mix restored and new files.
    if (busy && (action === "clear" || action === "rewind")) return "Claude travaille : arrête-le (Échap) avant /clear ou /rewind.";
    if (BOX_ACTIONS.includes(action)) {
      if (!key && action !== "resume" && action !== "help" && action !== "memory") return "La session démarre encore.";
      return setBox(action as BoxAction);
    }
    if (action === "model") return openModel.current?.();
    if (action === "permissions") return key ? openMode.current?.() : "La session démarre encore.";
    if (action === "clear") return onMove(id, cwd, { model: modelValue || null, effort: effort || null, mode, images: [] }, true);
    if (action === "export") {
      if (!s.messages.length) return "La conversation est vide.";
      return navigator.clipboard.writeText(toMarkdown(s.messages)).then(
        () => "Conversation copiée en Markdown.",
        () => "Impossible d'écrire dans le presse-papiers.",
      );
    }
  };

  const bar = (
    <>
      <span className="tmenu__group">
        <ModelMenu
          openRef={openModel}
          models={shownModels}
          model={modelValue}
          effort={effort}
          disabled={!key}
          onSelect={(m, e) => {
            if (!key) return;
            if (m !== modelValue) {
              const prev = chosenModel;
              setChosenModel(m);
              sessionSetModel(key, m).catch((x) => {
                setChosenModel(prev);
                setLocalError(errText(x));
              });
            }
            if (e !== effort) {
              const prev = effort;
              setEffort(e);
              sessionSetEffort(key, e || null).catch((x) => {
                setEffort(prev);
                setLocalError(errText(x));
              });
            }
          }}
        />
        {key && (
          <Menu
            openRef={openMode}
            label="Mode de permission"
            text={MODES.find(([v]) => v === mode)?.[1] ?? ""}
            items={MODES.map(([value, label]) => ({ value, label }))}
            value={mode}
            onSelect={(v) => {
              if (v === BYPASS && !confirmBypass()) return;
              const prev = mode;
              setMode(v as PermissionMode);
              sessionSetPermissionMode(key, v as PermissionMode).catch((x) => {
                setMode(prev);
                setLocalError(errText(x));
              });
            }}
          />
        )}
      </span>
    </>
  );

  return (
    <div className="chat__session" hidden={!active}>
      <div
        ref={log}
        className="chat__log"
        role="log"
        aria-live="off"
        aria-label="Conversation"
        tabIndex={0}
        onScroll={(e) => {
          const el = e.currentTarget;
          follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
        }}
      >
        <div className="chat__column">
          {s.messages.length === 0 && <p className="chat__empty">Dis bonjour à Claude pour commencer.</p>}
          {s.messages.map((m) => (
            <MessageView key={m.id} message={m} />
          ))}
        </div>
      </div>
      <div className="chat__composer">
        <Composer
          id={String(id)}
          cwd={cwd}
          folders={recent}
          folderNote={
            empty
              ? "La conversation est vide : elle repart dans le dossier choisi."
              : "Claude ne change pas de dossier en cours de route : le dossier choisi ouvre une nouvelle conversation."
          }
          onFolder={(dir) => onMove(id, dir, { model: modelValue || null, effort: effort || null, mode, images: [] }, empty)}
          commands={commands}
          onCommand={runCommand}
          ready={!!key && s.sessionState === "idle"}
          busy={busy}
          onSend={sendText}
          onInterrupt={interrupt}
          inputRef={input}
          bar={bar}
        />
      </div>

      {error && <p className="chat__error" role="alert">{error}</p>}
      {/* Closed while a permission is asked: the native modal would sit above the permission dialog. */}
      {active && box && !hasPermission && (
        <SlashBox
          action={box}
          sessionKey={key}
          cwd={cwd}
          commands={commands}
          onResume={onResume}
          onClose={() => {
            setBox(null);
            input.current?.focus();
          }}
        />
      )}
      <div className="sr-only" role="status">{announce}</div>
      {/* A hidden session keeps its queue; the dialog appears when its tab is shown (no focus theft). */}
      {active && (
        <PermissionHost
          requests={s.permissions}
          cwd={cwd}
          onDecide={(requestId, decision, message) => {
            if (!key) return;
            const req = s.permissions.find((p) => p.requestId === requestId);
            if (!req) return;
            // Removed before the call: hiding the tab mid-call must not show the request again.
            dispatch({ kind: "permission_done", requestId });
            if (req.cancelled) return;
            permissionRespond(key, requestId, decision as "allow_once" | "allow_always" | "deny", message).catch((e) => {
              dispatch(req); // not answered: back in the queue
              setLocalError(errText(e));
            });
          }}
        />
      )}
    </div>
  );
}
