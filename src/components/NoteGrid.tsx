import { useRef, useState, type CSSProperties, type DragEvent, type ReactNode } from "react";

// Not / klasör kartları ızgarası: sürükleyerek sıralama ve üst üste bırakma.
export type GridItem = {
  id: string;
  kind: "note" | "folder";
  className?: string;
  style?: CSSProperties;
  body: ReactNode;
};
type Over = { id: string; mode: "before" | "after" | "into" };

const HOLD_MS = 600; // notun klasöre dönüşmesi için üstünde bekleme süresi

export function NoteGrid({
  items,
  first,
  onOpen,
  onMove,
  onInto,
  onDragItem,
}: {
  items: GridItem[];
  first: ReactNode; // baştaki sabit kart ("Yeni not ekle")
  onOpen: (item: GridItem) => void;
  onMove: (id: string, targetId: string, after: boolean) => void;
  // Not, bir notun (→ yeni klasör) ya da klasörün içine bırakıldı; yoksa kapalı
  onInto?: (id: string, targetId: string) => void;
  onDragItem?: (item: GridItem | null) => void;
}) {
  const [drag, setDrag] = useState<GridItem | null>(null);
  const [over, setOver] = useState<Over | null>(null);
  const hold = useRef<{ id: string; timer: number; done: boolean } | null>(null);

  function clearHold() {
    if (hold.current) window.clearTimeout(hold.current.timer);
    hold.current = null;
  }
  function show(next: Over) {
    if (over?.id !== next.id || over.mode !== next.mode) setOver(next);
  }
  function end() {
    clearHold();
    setOver(null);
    setDrag(null);
    onDragItem?.(null);
  }

  // Kartın kenarları sıralama, ortası içine bırakma bölgesidir
  function track(e: DragEvent<HTMLElement>, item: GridItem) {
    if (!drag) return;
    e.preventDefault();
    if (drag.id === item.id) {
      clearHold();
      if (over) setOver(null);
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const side: Over = { id: item.id, mode: x > 0.5 ? "after" : "before" };
    const center = x > 0.22 && x < 0.78;
    if (!onInto || drag.kind !== "note" || !center) {
      clearHold();
      return show(side);
    }
    const into: Over = { id: item.id, mode: "into" };
    if (item.kind === "folder") return show(into);
    if (hold.current?.id !== item.id) {
      clearHold();
      const h = { id: item.id, timer: 0, done: false };
      h.timer = window.setTimeout(() => {
        h.done = true;
        setOver(into);
      }, HOLD_MS);
      hold.current = h;
    }
    show(hold.current?.done ? into : side);
  }

  return (
    <div className="ncards">
      {first}
      {items.map((it) => (
        <div
          key={it.id}
          role="button"
          tabIndex={0}
          draggable
          className={`ncard ${it.className ?? ""}${drag?.id === it.id ? " dragging" : ""}${
            over?.id === it.id ? ` drop-${over.mode}` : ""
          }`}
          style={it.style}
          onClick={() => onOpen(it)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" && e.key !== " ") return;
            e.preventDefault();
            onOpen(it);
          }}
          onDragStart={(e) => {
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", it.id);
            setDrag(it);
            onDragItem?.(it);
          }}
          onDragEnd={end}
          onDragEnter={(e) => track(e, it)}
          onDragOver={(e) => track(e, it)}
          onDragLeave={(e) => {
            if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
            clearHold();
            setOver((o) => (o?.id === it.id ? null : o));
          }}
          onDrop={(e) => {
            if (!drag) return;
            e.preventDefault();
            const target = over;
            const id = drag.id;
            end();
            if (!target || target.id === id) return;
            if (target.mode === "into") onInto?.(id, target.id);
            else onMove(id, target.id, target.mode === "after");
          }}
        >
          {it.body}
          {over?.id === it.id && over.mode === "into" ? (
            <span className="ncard-into">
              {it.kind === "folder" ? "Klasöre ekle" : "Klasör oluştur"}
            </span>
          ) : null}
        </div>
      ))}
    </div>
  );
}
