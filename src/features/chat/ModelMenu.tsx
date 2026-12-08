import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { CaretDown, CaretRight, Check } from "@phosphor-icons/react";
import type { ModelInfo } from "../../ipc/claude";
import { initialIndex, menuKey } from "./menu";
import { effortsOf, modelText } from "./models";

type Props = {
  models: ModelInfo[]; // already without the « default » entry
  model: string;
  effort: string; // "" = the model's own
  onSelect: (model: string, effort: string) => void;
  disabled?: boolean;
  openRef?: RefObject<(() => void) | null>; // lets a `/` command open the menu
};

// Moving to another row waits this long, so the pointer can cross rows on its way to the open side menu.
const SWITCH_DELAY_MS = 300;

/** One menu for model and effort: a row per model, its effort levels in a side menu (hover or →). */
export function ModelMenu({ models, model, effort, onSelect, disabled, openRef }: Props) {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [sub, setSub] = useState<number | null>(null); // row whose side menu is open
  const [subIndex, setSubIndex] = useState<number | null>(null); // focused level, null = focus stays on the rows
  const root = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const rows = useRef<(HTMLButtonElement | null)[]>([]);
  const levels = useRef<(HTMLButtonElement | null)[]>([]);
  const timer = useRef(0);
  const id = useId();
  const text = modelText(models, model, effort);

  const close = (refocus: boolean) => {
    clearTimeout(timer.current);
    setOpen(false);
    setSub(null);
    setSubIndex(null);
    if (refocus) trigger.current?.focus();
  };
  const show = (at?: number) => {
    setIndex(at ?? initialIndex(models.map((m) => m.value), model));
    setSub(null);
    setSubIndex(null);
    setOpen(true);
  };
  if (openRef) openRef.current = () => void (!disabled && show());
  useEffect(() => {
    if (!open) return;
    if (subIndex !== null) levels.current[subIndex]?.focus();
    else rows.current[index]?.focus();
  }, [open, index, subIndex]);
  useEffect(() => {
    if (!open) return;
    const h = (e: PointerEvent) => !root.current?.contains(e.target as Node) && close(false);
    document.addEventListener("pointerdown", h);
    return () => document.removeEventListener("pointerdown", h);
  }, [open]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const pick = (m: ModelInfo, level?: string) => {
    // A row alone keeps the current effort when the model accepts it.
    const own = effortsOf(m);
    onSelect(m.value, level ?? (own.includes(effort) ? effort : ""));
    close(true);
  };
  const openSide = (i: number, focusLevel: boolean) => {
    const own = effortsOf(models[i]);
    if (!own.length) return;
    clearTimeout(timer.current);
    setIndex(i);
    setSub(i);
    if (focusLevel) setSubIndex(Math.max(0, own.indexOf(models[i].value === model && effort ? effort : "high")));
  };
  const hoverRow = (i: number) => {
    clearTimeout(timer.current);
    if (sub === null || sub === i) return openSide(i, false);
    timer.current = window.setTimeout(() => (effortsOf(models[i]).length ? openSide(i, false) : setSub(null)), SWITCH_DELAY_MS);
  };

  return (
    <span ref={root} className="tmenu tmenu--model">
      <button
        ref={trigger}
        type="button"
        className="tmenu__btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`Modèle et effort : ${text}`}
        title="Modèle et effort de réflexion"
        disabled={disabled || !models.length}
        onClick={() => (open ? close(false) : show())}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            show(e.key === "ArrowUp" ? models.length - 1 : undefined);
          }
        }}
      >
        <span className="tmenu__text">{text}</span>
        <CaretDown size="var(--icon-sm)" aria-hidden="true" />
      </button>
      {open && (
        <div id={id} className="tmenu__list" role="menu" aria-label="Modèle">
          {models.map((m, i) => {
            const own = effortsOf(m);
            const current = m.value === model;
            return (
              <div key={m.value} role="none" className="tmenu__row">
                <button
                  ref={(el) => { rows.current[i] = el; }}
                  type="button"
                  role="menuitem"
                  aria-haspopup={own.length ? "menu" : undefined}
                  aria-expanded={own.length ? sub === i : undefined}
                  aria-label={current ? `${m.displayName}, choisi` : m.displayName}
                  className="tmenu__item tmenu__item--row"
                  data-current={current || undefined}
                  data-open={sub === i || undefined}
                  tabIndex={i === index && subIndex === null ? 0 : -1}
                  title={typeof m.description === "string" ? m.description : undefined}
                  onMouseEnter={() => hoverRow(i)}
                  onClick={() => pick(m)}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowRight") {
                      e.preventDefault();
                      return openSide(i, true);
                    }
                    if (e.key === "ArrowLeft") return e.preventDefault();
                    const k = menuKey(e.key, index, models.length);
                    if (!k) return;
                    e.preventDefault();
                    if (k === "select") pick(m);
                    else if (k === "close") close(true);
                    else {
                      setSub(null);
                      setIndex(k.index);
                    }
                  }}
                >
                  <Check className="tmenu__check" size="var(--icon-sm)" aria-hidden="true" />
                  <span className="tmenu__label">{m.displayName}</span>
                  {own.length > 0 && <CaretRight size="var(--icon-sm)" aria-hidden="true" />}
                </button>
                {sub === i && (
                  <div className="tmenu__list tmenu__side" role="menu" aria-label={`Effort pour ${m.displayName}`} onMouseEnter={() => clearTimeout(timer.current)}>
                    {own.map((level, j) => (
                      <button
                        key={level}
                        ref={(el) => { levels.current[j] = el; }}
                        type="button"
                        role="menuitemradio"
                        aria-checked={current && level === effort}
                        className="tmenu__item tmenu__item--row"
                        data-current={(current && level === effort) || undefined}
                        tabIndex={j === subIndex ? 0 : -1}
                        onClick={() => pick(m, level)}
                        onKeyDown={(e) => {
                          if (e.key === "ArrowLeft" || e.key === "Escape") {
                            e.preventDefault();
                            setSub(null);
                            return setSubIndex(null); // back to the model row
                          }
                          if (e.key === "ArrowRight") return e.preventDefault();
                          const k = menuKey(e.key, j, own.length);
                          if (!k) return;
                          e.preventDefault();
                          if (k === "select") pick(m, level);
                          else if (k === "close") close(true);
                          else setSubIndex(k.index);
                        }}
                      >
                        <Check className="tmenu__check" size="var(--icon-sm)" aria-hidden="true" />
                        <span className="tmenu__label">{level}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </span>
  );
}
