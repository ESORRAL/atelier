import { useEffect, useState } from "react";
import { pickFolder } from "../../ipc/desktop";
import { settingsGet } from "../../ipc/claude";
import { backToAuto, dirState, pickDir, setDirState, shownDir, subscribeDir, withDefault } from "./context";
import "./projects.css";

/** Folder shown by the Projets and Graphe tabs (see context.ts) and whether it was picked by hand. */
export function useProjectDir() {
  const [s, set] = useState(dirState);
  useEffect(() => subscribeDir(set), []);
  return { dir: shownDir(s), manual: s.manual !== null, context: s.context };
}

export function FolderPicker() {
  const { dir, manual, context } = useProjectDir();
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => {
    settingsGet().then(
      (st) => {
        setRecent(st.recentCwds);
        setDirState(withDefault(dirState(), st.recentCwds[0] ?? ""));
      },
      () => {},
    );
  }, []);
  const choose = (d: string) => setDirState(pickDir(dirState(), d));
  const options = [...new Set([dir, context, ...recent].filter(Boolean))];
  return (
    <div className="proj__pick">
      <span className="proj__mode" title={manual ? "Dossier choisi à la main" : "Suit le dossier de la conversation affichée"}>
        {manual ? "Manuel" : "Auto"}
      </span>
      <select aria-label={`Dossier du projet, ${manual ? "choisi à la main" : "suit la conversation"}`} value={dir} onChange={(e) => choose(e.target.value)}>
        {!dir && <option value="">Choisir un dossier…</option>}
        {options.map((d) => (
          <option key={d} value={d}>{d}</option>
        ))}
      </select>
      <button type="button" onClick={() => pickFolder().then((d) => d && choose(d), () => {})}>Parcourir…</button>
      {manual && (
        <button type="button" onClick={() => setDirState(backToAuto(dirState()))} title={context ? `Revenir à ${context}` : undefined}>
          Revenir en auto
        </button>
      )}
    </div>
  );
}
