import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Plus, X } from "@phosphor-icons/react";
import { sessionsList, settingsGet, type PermissionMode, type SessionEntry, type SessionEvent } from "../../ipc/claude";
import { pickFolder } from "../../ipc/desktop";
import { Tally, tallyLabel } from "../../ui/Tally";
import { ChatSession, MODES } from "./ChatSession";
import { BYPASS, confirmBypass, knownModels } from "./models";
import { Composer } from "./Composer";
import { Menu } from "./Menu";
import { ModelMenu } from "./ModelMenu";
import { Logo } from "../../ui/Logo";
import { knownCommands, mergeCommands, type AppAction } from "./slash";
import { BOX_ACTIONS, NEEDS_SESSION, runShell, SlashBox, type BoxAction } from "./SlashBox";
import {
  closeTab,
  cycleStep,
  folderName,
  cycleTab,
  noTabs,
  openTab,
  patchTab,
  replaceTab,
  selectTab,
  tallyOf,
  TOO_MANY_TABS,
  type Launch,
} from "./sessions";
import "./chat.css";

/** What the app shell shows about the displayed session (right panel). */
export type ChatInfo = { key: string | null; cwd: string; model: string | null; costUsd: number; state: string | null; working: boolean };
/** Imperative actions the shell's command palette can trigger. */
export type ChatControls = { newSession: () => void; interrupt: () => void; openSession: (key: string) => boolean };

const NO_INFO: ChatInfo = { key: null, cwd: "", model: null, costUsd: 0, state: null, working: false };

type ChatProps = {
  onInfo?: (info: ChatInfo) => void; // the displayed session only
  onEvent?: (key: string, e: SessionEvent) => void; // every raw event of every open session
  controlsRef?: RefObject<ChatControls | null>;
};

export default function Chat({ onInfo, onEvent, controlsRef }: ChatProps) {
  const [tabs, setTabs] = useState(noTabs);
  const [cwd, setCwd] = useState("");
  const [recent, setRecent] = useState<string[]>([]);
  const [sessions, setSessions] = useState<SessionEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  // What the next new session starts with: the defaults of Réglages until the user picks something here.
  const [model, setModel] = useState("");
  const [effort, setEffort] = useState("");
  const [mode, setMode] = useState<PermissionMode>("default");
  const root = useRef<HTMLElement>(null);
  const interruptRef = useRef<(() => void) | null>(null);
  const composerInput = useRef<HTMLTextAreaElement>(null);
  const [box, setBox] = useState<BoxAction | null>(null);
  const openModel = useRef<(() => void) | null>(null);
  const openMode = useRef<(() => void) | null>(null);

  useEffect(() => {
    settingsGet().then((st) => {
      setRecent(st.recentCwds);
      if (st.recentCwds[0]) setCwd((c) => c || st.recentCwds[0]);
      setModel(st.defaultModel ?? "");
      setMode(st.defaultPermissionMode);
    }, () => {});
  }, []);

  // The welcome screen lists past sessions: refresh it each time it is shown.
  const welcome = tabs.active === null;
  useEffect(() => {
    if (welcome) sessionsList().then(setSessions, () => {});
  }, [welcome]);
  useEffect(() => {
    if (welcome) onInfo?.(NO_INFO);
  }, [welcome, onInfo]);
  // Closing the last tab drops the focus: give it to the composer.
  useEffect(() => {
    if (welcome && document.activeElement === document.body) composerInput.current?.focus();
  }, [welcome]);

  const open = (dir: string, resume: SessionEntry | null = null, first: string | null = null, launch: Launch | null = null) => {
    const next = openTab(tabs, dir, resume, first, launch);
    // The message lives on the welcome screen: show it, or the click would seem to do nothing.
    if (!next) return setTabs((t) => selectTab(t, null)), setError(TOO_MANY_TABS);
    setError(null);
    setTabs(next);
  };
  const close = (id: number) => setTabs((t) => closeTab(t, id));
  const moveTo = (id: number, dir: string, launch: Launch, empty: boolean) => {
    if (empty) setTabs((t) => replaceTab(t, id, dir, launch));
    else open(dir, null, null, launch);
  };
  const models = useMemo(() => knownModels(), [welcome]); // re-read each time the welcome screen shows
  const commands = useMemo(() => mergeCommands(knownCommands()), [welcome]); // the last list a session gave
  const runCommand = (action: AppAction): string | void => {
    if (runShell(action)) return;
    if (NEEDS_SESSION.includes(action)) return "Commence d'abord une conversation.";
    if (BOX_ACTIONS.includes(action)) return setBox(action as BoxAction);
    if (action === "model") return openModel.current?.();
    if (action === "permissions") return openMode.current?.();
  };
  const onStatus = useCallback((id: number, patch: Parameters<typeof patchTab>[2]) => setTabs((t) => patchTab(t, id, patch)), []);
  const onStartError = useCallback((id: number, message: string) => {
    // Back to the welcome screen (the folder stays selected) only if the failing tab is on screen.
    setTabs((t) => (t.active === id ? selectTab(closeTab(t, id), null) : closeTab(t, id)));
    setError(message);
  }, []);

  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  if (controlsRef)
    controlsRef.current = {
      newSession: () => setTabs((t) => selectTab(t, null)),
      interrupt: () => !welcome && interruptRef.current?.(),
      openSession: (key) => {
        const tab = tabsRef.current.list.find((x) => x.key === key);
        if (tab) setTabs((t) => selectTab(t, tab.id));
        return !!tab;
      },
    };

  // Ctrl+Tab / Ctrl+Maj+Tab switch sessions while the Chat is on screen.
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const step = cycleStep(e);
      if (!step || !root.current || root.current.closest("[hidden]")) return;
      e.preventDefault();
      setTabs((t) => cycleTab(t, step));
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  return (
    <section ref={root} className="chat" aria-label="Chat">
      {tabs.list.length > 0 && (
        <nav className="chat-tabs" aria-label="Sessions ouvertes (Ctrl+Tab pour passer à la suivante)">
          <ul className="chat-tabs__list">
            {tabs.list.map((t) => (
              <li key={t.id} className="chat-tabs__item" data-active={t.id === tabs.active || undefined}>
                <button
                  type="button"
                  className="chat-tabs__select"
                  onAuxClick={(e) => {
                    if (e.button === 1) close(t.id); // middle click closes, like browser tabs
                  }}
                  aria-current={t.id === tabs.active ? "page" : undefined}
                  aria-label={`${t.title}, ${tallyLabel(tallyOf(t))}`}
                  title={t.cwd}
                  onClick={() => setTabs((x) => selectTab(x, t.id))}
                >
                  <Tally state={tallyOf(t)} compact />
                  <span className="chat-tabs__title">{t.title}</span>
                </button>
                <button type="button" className="chat-tabs__close" aria-label={`Fermer la session ${t.title}`} title="Fermer la session" onClick={() => close(t.id)}>
                  <X size="var(--icon-sm)" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="chat-tabs__new"
            aria-label="Ouvrir une autre session"
            aria-current={welcome ? "page" : undefined}
            title="Ouvrir une autre session"
            onClick={() => setTabs((t) => selectTab(t, null))}
          >
            <Plus size="var(--icon-sm)" aria-hidden="true" />
          </button>
        </nav>
      )}

      <div className="welcome" hidden={!welcome}>
        <div className="welcome__panel">
          <h1 className="welcome__title"><Logo size="var(--icon-lg)" /> Sur quel projet <span className="welcome__nowrap">travailles-tu&nbsp;?</span></h1>
          <Composer
            id="welcome"
            cwd={cwd}
            folders={recent}
            onFolder={setCwd}
            commands={commands}
            onCommand={runCommand}
            ready={!!cwd}
            busy={false}
            onSend={(text, images) => open(cwd, null, text, { model: model || null, effort: effort || null, mode, images })}
            onInterrupt={() => {}}
            inputRef={composerInput}
            bar={
              <span className="tmenu__group">
                <Menu
                  label="Projet"
                  text={cwd ? folderName(cwd) : "Choisir un dossier"}
                  title={cwd || "Choisir un dossier"}
                  items={[...new Set([cwd, ...recent].filter(Boolean))].map((r) => ({ value: r, label: folderName(r), title: r }))}
                  value={cwd}
                  onSelect={setCwd}
                  action={{ label: "Parcourir…", run: () => pickFolder().then((d) => d && setCwd(d), () => {}) }}
                />
                <ModelMenu
                  openRef={openModel}
                  models={models}
                  model={model}
                  effort={effort}
                  onSelect={(m, e) => {
                    setModel(m);
                    setEffort(e);
                  }}
                />
                <Menu
                  openRef={openMode}
                  label="Mode de permission"
                  text={MODES.find(([v]) => v === mode)?.[1] ?? ""}
                  items={MODES.map(([value, label]) => ({ value, label }))}
                  value={mode}
                  onSelect={(v) => (v !== BYPASS || confirmBypass()) && setMode(v as PermissionMode)}
                />
              </span>
            }
          />
          {error && <p className="chat__error" role="alert">{error}</p>}
          {welcome && box && (
            <SlashBox
              action={box}
              sessionKey={null}
              cwd={cwd}
              commands={commands}
              onResume={(e) => open(e.cwd, e)}
              onClose={() => {
                setBox(null);
                composerInput.current?.focus();
              }}
            />
          )}
          <h2 className="welcome__h2">Sessions récentes</h2>
          {sessions.length === 0 ? (
            <p className="welcome__empty">Aucune session pour l'instant. Ta première conversation apparaîtra ici.</p>
          ) : (
            <ul className="welcome__sessions">
              {sessions.map((e) => (
                <li key={e.key}>
                  <button type="button" className="session-row" onClick={() => open(e.cwd, e)}>
                    <span className="session-row__title">{e.title || e.key}</span>
                    <span className="session-row__meta">{e.cwd}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {tabs.list.map((t) => (
        <ChatSession
          key={t.id}
          id={t.id}
          cwd={t.cwd}
          resume={t.resume}
          firstMessage={t.first}
          launch={t.launch}
          active={t.id === tabs.active}
          onStatus={onStatus}
          onStartError={onStartError}
          onInfo={onInfo}
          onEvent={onEvent}
          interruptRef={interruptRef}
          recent={recent}
          onMove={moveTo}
          onResume={(e) => open(e.cwd, e)}
        />
      ))}
    </section>
  );
}
