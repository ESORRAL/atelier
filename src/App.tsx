import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { ArrowSquareOut, SidebarSimple } from "@phosphor-icons/react";
import type { SessionEvent } from "./ipc/claude";
import type { ChatControls, ChatInfo } from "./features/chat/Chat";
import { followConversation } from "./features/projects/context";
import { applyAgentEvent, type AgentStore } from "./features/agents/reduce";
import { getTheme, setTheme } from "./ui/theme";
import { BeamsBackground } from "@/components/ui/beams-background";
import { Logo } from "./ui/Logo";
import { MiniPlayer } from "./features/music/MiniPlayer";
import { MusicPanel } from "./features/music/MusicPanel";
import { Palette } from "./shell/Palette";
import { Rail } from "./shell/Rail";
import { isTabId, TABS, type TabId } from "./shell/tabs";
import { shortcutAction } from "./shell/shortcuts";
import { pauseOpenBrowser, pausePanelToggle, type PauseSite } from "./ipc/desktop";
import type { Command } from "./shell/palette";
import "./shell/shell.css";

const Chat = lazy(() => import("./features/chat/Chat"));
const Agents = lazy(() => import("./features/agents"));
const Demo = lazy(() => import("./features/demo/Demo"));

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function usePersisted<T extends string>(key: string, initial: T, valid: (v: unknown) => v is T) {
  const [v, set] = useState<T>(() => {
    const s = stored(key);
    return valid(s) ? s : initial;
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, v);
    } catch {
      /* storage unavailable: the choice just won't persist */
    }
  }, [key, v]);
  return [v, set] as const;
}
const isOpenClosed = (v: unknown): v is "open" | "closed" => v === "open" || v === "closed";

const EMPTY_INFO: ChatInfo = { key: null, cwd: "", model: null, costUsd: 0, state: null, working: false };

export default function App() {
  const [demo, setDemo] = useState(false);
  const [tab, setTab] = usePersisted<TabId>("atelier.tab", "chat", isTabId);
  const [panel, setPanel] = usePersisted("atelier.panel", window.innerWidth >= 1280 ? "open" : "closed", isOpenClosed);
  const [palette, setPalette] = useState(false);
  const [music, setMusic] = useState(false);
  const [pause, setPause] = useState<PauseSite | null>(null); // open native panel (contracts/ipc.md §15 ter)
  const [notice, setNotice] = useState<string | null>(null);
  const [info, setInfo] = useState<ChatInfo>(EMPTY_INFO);
  const controls = useRef<ChatControls | null>(null);
  const hidden: TabId[] = [];

  // Sub-agent cards, fed by every raw event (tokens arrive fast): rendered at most once per frame while Agents is shown.
  const agents = useRef<AgentStore>(new Map());
  const [, bump] = useState(0);
  const agentsShown = useRef(false);
  agentsShown.current = tab === "agents";
  const frame = useRef(0);
  const schedule = () => {
    if (!agentsShown.current || frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      bump((n) => n + 1);
    });
  };
  const onEvent = useCallback((key: string, e: SessionEvent) => {
    if (e.kind === "sdk") applyAgentEvent(agents.current, key, e.message as Record<string, unknown>);
    schedule();
  }, []);
  // Projets and Graphe follow the working folder of the conversation on screen (unless the user picked one).
  useEffect(() => followConversation(info.key, info.cwd), [info.key, info.cwd]);
  // A file or link dropped outside the composer must not replace the app with it (the core leaves drops to the page).
  useEffect(() => {
    const stop = (e: DragEvent) => e.dataTransfer?.types.some((t) => t === "Files" || t === "text/uri-list") && e.preventDefault();
    window.addEventListener("dragover", stop);
    window.addEventListener("drop", stop);
    return () => {
      window.removeEventListener("dragover", stop);
      window.removeEventListener("drop", stop);
    };
  }, []);

  const toggleTheme = () => {
    const light = getTheme() === "system" ? window.matchMedia("(prefers-color-scheme: light)").matches : getTheme() === "light";
    setTheme(light ? "dark" : "light");
  };
  const flip = (v: "open" | "closed") => (v === "open" ? "closed" : "open");
  const togglePanel = () => setPanel(flip);
  const closeMusic = () => {
    setMusic(false);
    document.getElementById("rail-music")?.focus();
  };
  // Native panels sit above the page: one at a time, and never with Music.
  const PAUSE_NAMES: Record<PauseSite, string> = { shorts: "YouTube Shorts", instagram: "Instagram" };
  const showPause = (site: PauseSite, open: boolean) => {
    setNotice(null);
    if (open) setMusic(false);
    pausePanelToggle(site, open).then(
      (where) => setPause(open && where === "panel" ? site : null),
      () => setNotice(`Impossible ${open ? "d'ouvrir" : "de fermer"} ${PAUSE_NAMES[site]}.`),
    );
  };
  const closePause = () => pause && showPause(pause, false);
  const togglePause = (site: PauseSite) => showPause(site, pause !== site);
  const openPauseInBrowser = () => {
    if (!pause) return;
    pauseOpenBrowser(pause).then(
      () => closePause(),
      () => setNotice("Impossible d'ouvrir le navigateur."),
    );
  };
  const openMusic = () => {
    closePause();
    setMusic(true);
  };
  const goTo = (id: TabId) => {
    if (hidden.includes(id)) return;
    setDemo(false);
    setTab(id);
  };  // Views ask for a tab change with window.dispatchEvent(new CustomEvent("atelier:goto", { detail: tabId })).
  useEffect(() => {
    const onGoto = (e: Event) => {
      const id = (e as CustomEvent<unknown>).detail;
      if (typeof id === "string" && isTabId(id)) goTo(id);
    };
    // `/status` asks for the right panel of the conversation.
    const onPanel = () => {
      goTo("chat");
      setPanel("open");
    };
    window.addEventListener("atelier:goto", onGoto);
    window.addEventListener("atelier:panel", onPanel);
    return () => {
      window.removeEventListener("atelier:goto", onGoto);
      window.removeEventListener("atelier:panel", onPanel);
    };
  });


  const commands: Command[] = [
    ...TABS.filter((t) => !hidden.includes(t.id)).map((t) => ({ id: `tab-${t.id}`, label: t.label, group: "Onglets", shortcut: `Ctrl+${TABS.indexOf(t) + 1}`, run: () => goTo(t.id) })),
    { id: "new", label: "Nouvelle session", group: "Actions", run: () => { goTo("chat"); controls.current?.newSession(); } },
    { id: "interrupt", label: "Interrompre", group: "Actions", run: () => controls.current?.interrupt() },
    ...(["shorts", "instagram"] as const).map((s) => ({ id: s, label: `${pause === s ? "Fermer" : "Ouvrir"} ${PAUSE_NAMES[s]}`, group: "Actions", run: () => togglePause(s) })),
    ...(!pause ? [] : [{ id: "pause-browser", label: `Ouvrir ${PAUSE_NAMES[pause]} dans le navigateur`, group: "Actions", run: openPauseInBrowser }]),
    { id: "music", label: music ? "Fermer le panneau Musique" : "Ouvrir le panneau Musique", group: "Actions", run: () => (music ? closeMusic() : openMusic()) },
    { id: "theme", label: "Basculer le thème", group: "Actions", run: toggleTheme },
    { id: "panel", label: "Replier ou ouvrir le panneau droit", group: "Actions", run: togglePanel },
  ];

  // Always-fresh handler for the single window listener.
  const onKey = useRef<(e: KeyboardEvent) => void>(() => {});
  onKey.current = (e) => {
    if (e.key === "Escape" && pause && !palette) {
      e.preventDefault();
      closePause();
      return;
    }
    const a = shortcutAction(e);
    if (!a) return;
    e.preventDefault();
    if (a.kind === "palette") setPalette((p) => !p);
    else if (TABS[a.index]) goTo(TABS[a.index].id);
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => onKey.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const showPanel = tab === "chat" && !demo && panel === "open";
  const View = hidden.includes(tab) ? undefined : TABS.find((t) => t.id === tab)?.view;

  return (
    <div className={`shell${showPanel ? " shell--panel" : ""}${pause ? " shell--push-pause" : music ? " shell--push-music" : ""}`}>
      <header className="topbar shell__topbar">
        <span className="topbar__brand">
          <Logo size="var(--icon-lg)" working={info.working} />
          Atelier
        </span>
        <div className="topbar__slot" />
        <MiniPlayer />
        {import.meta.env.DEV && (
          <button type="button" className="btn btn--ghost" onClick={() => setDemo(!demo)}>
            {demo ? "Retour au chat" : "Démo des composants"}
          </button>
        )}
        {pause && (
          <button type="button" className="btn btn--ghost" onClick={openPauseInBrowser} aria-label={`Ouvrir ${PAUSE_NAMES[pause]} dans le navigateur`} title="Ouvrir dans le navigateur">
            <ArrowSquareOut size="var(--icon-sm)" aria-hidden="true" /> Navigateur
          </button>
        )}
        {tab === "chat" && !demo && (
          <button type="button" className="btn btn--ghost" aria-pressed={panel === "open"} onClick={togglePanel} title="Panneau droit">
            <SidebarSimple size="var(--icon-sm)" aria-hidden="true" /> Panneau
          </button>
        )}
      </header>
      <Rail active={demo ? null : tab} onSelect={goTo} hidden={hidden} musicOpen={music} onMusic={() => (music ? closeMusic() : openMusic())} pauseOpen={pause} onPause={togglePause} />
      <div className="shell__center">
        {notice && (
          <p className="shell__notice" role="alert">
            {notice} <button type="button" className="btn btn--ghost" onClick={() => setNotice(null)}>Fermer</button>
          </p>
        )}
        <div className="app__eclipse" aria-hidden="true">
          <div className="app__eclipse-disc">
            <BeamsBackground intensity="subtle" paused={pause !== null} className="h-full min-h-0" />
          </div>
        </div>
        <main className="app__main shell__views">
          {/* Chat stays mounted behind other tabs so the session keeps running. */}
          <div className="shell__view" hidden={demo || tab !== "chat"}>
            <Suspense fallback={null}>
              <Chat onInfo={setInfo} onEvent={onEvent} controlsRef={controls} />
            </Suspense>
          </div>
          {demo ? (
            <Suspense fallback={null}><Demo /></Suspense>
          ) : tab === "agents" ? (
            <Suspense fallback={null}>
              <Agents
                store={agents.current}
                onOpenSession={(key) => {
                  const ok = controls.current?.openSession(key) ?? false;
                  if (ok) goTo("chat");
                  return ok;
                }}
              />
            </Suspense>
          ) : (
            View && <Suspense fallback={null}><View /></Suspense>
          )}
        </main>
      </div>
      {showPanel && (
        <aside className="shell__panel" aria-label="Session">
          <h2 className="shell__panel-title">Session</h2>
          {info.key ? (
            <dl className="shell__facts">
              <dt>Dossier</dt><dd>{info.cwd}</dd>
              <dt>Clé</dt><dd>{info.key}</dd>
              <dt>Modèle</dt><dd>{info.model ?? "—"}</dd>
              <dt>État</dt><dd>{info.state ?? "—"}</dd>
            </dl>
          ) : (
            <p className="muted">Aucune session en cours.</p>
          )}
        </aside>
      )}
      <MusicPanel open={music} onClose={closeMusic} />
      {palette && <Palette commands={commands} onClose={() => setPalette(false)} />}
    </div>
  );
}
