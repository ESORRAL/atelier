/**
 * Folder shown by the Projets and Graphe tabs. « Auto » follows the working folder of the conversation on screen;
 * a folder picked by hand (« Manuel ») holds until the conversation changes or the user goes back to auto.
 */
export type DirState = { key: string | null; context: string; manual: string | null };

export const shownDir = (s: DirState) => s.manual ?? s.context;

/** The conversation on screen is now `key` in `cwd`; the welcome screen (no key) changes nothing. */
export function onConversation(s: DirState, key: string | null, cwd: string): DirState {
  if (!key || !cwd || (key === s.key && cwd === s.context)) return s;
  return { key, context: cwd, manual: null };
}

/** A folder picked by hand; picking the followed folder is just « Auto ». */
export const pickDir = (s: DirState, dir: string): DirState => ({ ...s, manual: dir && dir !== s.context ? dir : null });

export const backToAuto = (s: DirState): DirState => (s.manual === null ? s : { ...s, manual: null });

/** No conversation yet: the last followed folder (or the most recent one) stands in. */
export const withDefault = (s: DirState, dir: string): DirState => (s.context || !dir ? s : { ...s, context: dir });

// Shared store: App feeds it, the two tabs read it. Only the followed folder survives a restart.
const KEY = "atelier.projectDir";
function stored(): string {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}
let state: DirState = { key: null, context: stored(), manual: null };
const listeners = new Set<(s: DirState) => void>();

export const dirState = () => state;
export function setDirState(next: DirState) {
  if (next === state) return;
  state = next;
  try {
    localStorage.setItem(KEY, state.context);
  } catch {
    /* storage unavailable: the folder just won't survive a restart */
  }
  listeners.forEach((l) => l(state));
}
export function subscribeDir(l: (s: DirState) => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}
export const followConversation = (key: string | null, cwd: string) => setDirState(onConversation(state, key, cwd));
