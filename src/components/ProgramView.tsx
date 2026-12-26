import { useState, type CSSProperties, type DragEvent, type ReactNode } from "react";
import type { ProgramBlock, ProgramRepeat } from "../types";
import type { ProgramApi, ProgramTarget } from "../useProgram";
import { addMinutes, dayBlocks, isLaterOccurrence, rangeMinutes } from "../program";
import { addDays, isoWeekNumber, mondayOf, newId, toISODate } from "../storage";
import { DAY_NAMES, MONTHS_TR, SleepRow, TimeInput, isValidTime } from "./ActivationPage";
import { IconCalendar } from "./Icons";
import { WheelPicker } from "./TimerWidget";

const REPEATS: { v: ProgramRepeat; label: string }[] = [
  { v: "none", label: "Tekrar yok" },
  { v: "weekly", label: "Haftalık" },
  { v: "biweekly", label: "2 haftada bir" },
  { v: "monthly", label: "Ayda 1" },
];

// Süre çarkı: 0 – 10 saat, 5 dk adım
const DURATIONS = Array.from({ length: 121 }, (_, i) => i * 5);
function fmtDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return [h ? `${h} sa` : "", m || !h ? `${m} dk` : ""].filter(Boolean).join(" ");
}

const COLORS: { name: string; v: string | null }[] = [
  { name: "Varsayılan", v: null },
  { name: "Mavi", v: "#6cb0ff" },
  { name: "Mor", v: "#c084fc" },
  { name: "Turuncu", v: "#f0a020" },
  { name: "Sarı", v: "#f0c000" },
  { name: "Kırmızı", v: "#ff6b6b" },
  { name: "Pembe", v: "#f472b6" },
  { name: "Camgöbeği", v: "#2dd4bf" },
  { name: "Gri", v: "#9aa4b2" },
];
const colorVar = (c: string | null) => ({ "--pc": c ?? "var(--accent)" }) as CSSProperties;

// Hafta başlığındaki geçiş tuşu (haftalık tablo ↔ program)
export function ProgramToggle({ active, onClick }: { active: boolean; onClick: () => void }) {
  return (
    <button
      className={`prog-toggle${active ? " active" : ""}`}
      aria-pressed={active}
      title={active ? "Haftalık tabloya dön" : "Haftalık programı aç"}
      onClick={onClick}
    >
      <IconCalendar size={14} /> Program
    </button>
  );
}

// Tablodaki ve sağ paneldeki kart
function BlockCard({
  block,
  api,
  day,
}: {
  block: ProgramBlock;
  api: ProgramApi;
  day: string | null;
}) {
  const open = () => api.setTarget({ day, block });
  const time = block.end ? `${block.start} – ${block.end}` : block.start;
  const dragging = api.drag?.block.id === block.id && api.drag.from === day;
  return (
    <div
      className={`act-item prog-item${dragging ? " dragging" : ""}`}
      style={colorVar(block.color)}
      title={block.goal || undefined}
      role="button"
      tabIndex={0}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "copyMove";
        e.dataTransfer.setData("text/plain", block.name);
        api.setDrag({ block, from: day });
      }}
      onDragEnd={() => api.setDrag(null)}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        open();
      }}
    >
      <span className="act-item-name">{block.name}</span>
      {block.category || time || block.duration ? (
        <span className="act-item-scores">
          {block.category ? <span className="act-chip">{block.category}</span> : null}
          {time ? <span className="act-chip">{time}</span> : null}
          {block.duration ? <span className="act-chip">{fmtDuration(block.duration)}</span> : null}
        </span>
      ) : null}
    </div>
  );
}

export function ProgramView({
  api,
  userId,
  monday,
  onMonday,
  onExit,
  onOpenDayNote,
  bottom,
}: {
  api: ProgramApi;
  userId: string;
  monday: string;
  onMonday: (iso: string) => void;
  onExit: () => void;
  onOpenDayNote: (dayISO: string, label: string) => void;
  bottom?: ReactNode;
}) {
  const [over, setOver] = useState<{ day: string; index: number } | null>(null);
  const [sleepErr, setSleepErr] = useState<string | null>(null);

  const days = DAY_NAMES.map((_, i) => addDays(monday, i));
  const dayISOs = days.map(toISODate);
  const todayISO = toISODate(new Date());
  const thisMonday = toISODate(mondayOf(new Date()));
  const [first, last] = [days[0], days[6]];
  const rangeLabel =
    first.getMonth() === last.getMonth()
      ? `${first.getDate()} – ${last.getDate()} ${MONTHS_TR[last.getMonth()]} ${last.getFullYear()}`
      : `${first.getDate()} ${MONTHS_TR[first.getMonth()]} – ${last.getDate()} ${MONTHS_TR[last.getMonth()]} ${last.getFullYear()}`;

  // İmlecin üstünde kaldığı kart sırası (sürüklenen kart sayılmaz)
  function dropIndex(e: DragEvent<HTMLElement>): number {
    const cards = [...e.currentTarget.querySelectorAll(".prog-item:not(.dragging)")];
    return cards.filter((c) => {
      const r = c.getBoundingClientRect();
      return e.clientY > r.top + r.height / 2;
    }).length;
  }

  const err = api.err ?? sleepErr;

  return (
    <div className="week prog">
      <div className="week-head">
        <div className="week-no">
          <span className="muted small">HAFTA</span>
          <span className="week-no-big">{isoWeekNumber(first)}</span>
        </div>
        <div className="week-range muted">{rangeLabel}</div>
        <div className="week-nav">
          <ProgramToggle active onClick={onExit} />
          <button
            className="week-nav-btn"
            title="Önceki hafta"
            onClick={() => onMonday(toISODate(addDays(monday, -7)))}
          >
            ‹
          </button>
          {monday !== thisMonday ? (
            <button className="week-nav-today" onClick={() => onMonday(thisMonday)}>
              Bugüne dön
            </button>
          ) : null}
          <button
            className="week-nav-btn"
            title="Sonraki hafta"
            onClick={() => onMonday(toISODate(addDays(monday, 7)))}
          >
            ›
          </button>
        </div>
      </div>

      {err ? <p className="act-err small">{err}</p> : null}

      <div className="act-scroll prog-scroll">
        <table className="act-table prog-table">
          <thead>
            <tr>
              {days.map((d, i) => (
                <th key={i} className={dayISOs[i] === todayISO ? "today" : ""}>
                  <button
                    className="act-day-btn"
                    title="Günün günlüğünü aç"
                    onClick={() =>
                      onOpenDayNote(
                        dayISOs[i],
                        `${d.getDate()} ${MONTHS_TR[d.getMonth()]} ${DAY_NAMES[i]}`
                      )
                    }
                  >
                    <span className="act-day-name">{DAY_NAMES[i]}</span>
                    <span className="act-day-date">
                      {d.getDate()} {MONTHS_TR[d.getMonth()]}
                    </span>
                  </button>
                </th>
              ))}
            </tr>
            <SleepRow userId={userId} dayISOs={dayISOs} onError={setSleepErr} />
          </thead>
          <tbody>
            <tr>
              {dayISOs.map((iso) => {
                const items = dayBlocks(api.blocks, iso);
                const at = api.drag && over?.day === iso ? over.index : -1;
                // Çizgi, sürüklenen kart hariç sıraya göre yerleşir
                let k = 0;
                const cards: ReactNode[] = [];
                for (const b of items) {
                  const isDragged = api.drag?.block.id === b.id && api.drag.from === iso;
                  if (!isDragged && k++ === at) cards.push(<div key="drop" className="prog-drop" />);
                  cards.push(<BlockCard key={b.id} block={b} api={api} day={iso} />);
                }
                if (at >= k) cards.push(<div key="drop" className="prog-drop" />);
                return (
                  <td key={iso} className={`act-cell prog-cell${iso === todayISO ? " today" : ""}`}>
                    <div
                      className="prog-day"
                      onClick={(e) => {
                        // Hücrenin boş yerine tıklamak yeni blok açar
                        if (e.target === e.currentTarget) api.setTarget({ day: iso, block: null });
                      }}
                      onDragEnter={(e) => api.drag && e.preventDefault()}
                      onDragOver={(e) => {
                        if (!api.drag) return;
                        e.preventDefault();
                        const index = dropIndex(e);
                        if (over?.day !== iso || over.index !== index) setOver({ day: iso, index });
                      }}
                      onDragLeave={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
                      }}
                      onDrop={(e) => {
                        if (!api.drag) return;
                        e.preventDefault();
                        api.drop(iso, dropIndex(e));
                        setOver(null);
                      }}
                    >
                      {cards}
                      <button
                        className="act-add"
                        title="Blok ekle"
                        onClick={() => api.setTarget({ day: iso, block: null })}
                      >
                        +
                      </button>
                    </div>
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>

      {bottom}
    </div>
  );
}

// Sağ üst kart: program araçları (şimdilik yalnız bloklar)
export function ProgramTools({ api }: { api: ProgramApi }) {
  const create = () => api.setTarget({ day: null, block: null });
  return (
    <>
      <div className="rtab-btns prog-tabs">
        <button className="rtab-btn active">Bloklar</button>
      </div>
      <div className="rtab-content">
        <div className="rtab-inner">
          {api.templates.length === 0 ? (
            <button className="todo-create-big" onClick={create}>
              <span className="todo-create-plus prog-plus">+</span>
              <span className="todo-create-label">Yeni Blok Oluştur</span>
            </button>
          ) : (
            <>
              <button className="rtab-agenda-btn" onClick={create}>+ Yeni Blok Oluştur</button>
              <span className="muted small">Takvime eklemek için sürükle.</span>
              <div>
                {api.templates.map((b) => (
                  <BlockCard key={b.id} block={b} api={api} day={null} />
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}

export function ProgramModal({ api, target }: { api: ProgramApi; target: ProgramTarget }) {
  const b0 = target.block;
  const [name, setName] = useState(b0?.name ?? "");
  const [goal, setGoal] = useState(b0?.goal ?? "");
  const [category, setCategory] = useState(b0?.category ?? "");
  const [duration, setDuration] = useState<number | null>(b0?.duration ?? null);
  const [start, setStart] = useState(b0?.start ?? "");
  const [end, setEnd] = useState(b0?.end ?? "");
  const [repeat, setRepeat] = useState<ProgramRepeat>(b0?.repeat ?? "none");
  const [color, setColor] = useState<string | null>(b0?.color ?? null);
  const [savedMsg, setSavedMsg] = useState(false);

  const timeOk = (v: string) => v === "" || isValidTime(v);
  const canSave =
    name.trim() !== "" &&
    timeOk(start) &&
    timeOk(end) &&
    !(end && !start);

  // Saat aralığı ile süre birbirini tamamlar
  function changeTimes(s: string, e: string) {
    setStart(s);
    setEnd(e);
    if (isValidTime(s) && isValidTime(e) && s !== e) setDuration(rangeMinutes(s, e));
  }
  function changeDuration(min: number) {
    setDuration(min || null);
    setSavedMsg(false);
    if (isValidTime(start)) setEnd(min ? addMinutes(start, min) : "");
  }

  const build = (): ProgramBlock => ({
    id: b0?.id ?? newId(),
    day: target.day,
    until: b0?.until ?? null,
    skip: b0?.skip ?? [],
    name: name.trim(),
    goal: goal.trim(),
    category: category.trim(),
    duration,
    start,
    end,
    repeat,
    color,
    position: b0?.position ?? 0,
  });

  const close = () => api.setTarget(null);

  function submit() {
    if (!canSave) return;
    const b = build();
    if (!target.day) api.saveTemplate(b);
    else {
      // Düzenlemede kart gün içindeki yerini korur
      const index = b0 ? dayBlocks(api.blocks, target.day).findIndex((x) => x.id === b0.id) : undefined;
      api.place(b, target.day, b0 ? target.day : null, index);
    }
    close();
  }

  const d = target.day ? new Date(target.day + "T00:00:00") : null;
  const categories = [...new Set(api.blocks.map((b) => b.category).filter(Boolean))];
  const later = b0 && target.day ? isLaterOccurrence(b0, target.day) : false;

  return (
    <div className="modal-overlay" onClick={close}>
      <div
        className="modal act-modal prog-modal"
        role="dialog"
        aria-label="Program bloğu"
        onClick={(e) => e.stopPropagation()}
        onChange={() => setSavedMsg(false)}
      >
        <button className="modal-x act-x" onClick={close} aria-label="Kapat">×</button>
        <h3 className="act-modal-title">{b0 ? "Bloğu Düzenle" : "Yeni Blok"}</h3>
        <div className="muted small act-modal-day">
          {d
            ? `${d.getDate()} ${MONTHS_TR[d.getMonth()]} ${DAY_NAMES[(d.getDay() + 6) % 7]}`
            : "Kaydedilen blok sağ panelden takvime sürüklenir."}
        </div>

        <label className="act-field">
          <span>Blok Adı:</span>
          <input
            className="act-input"
            value={name}
            autoFocus
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submit()}
          />
        </label>
        <label className="act-field">
          <span>Hedef:</span>
          <input className="act-input" value={goal} onChange={(e) => setGoal(e.target.value)} />
        </label>
        <label className="act-field">
          <span>Kategori:</span>
          <input
            className="act-input"
            list="prog-categories"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          />
          <datalist id="prog-categories">
            {categories.map((c) => <option key={c} value={c} />)}
          </datalist>
        </label>
        <div className="act-field">
          <span>Süre:</span>
          <div className="act-times">
            <WheelPicker
              values={DURATIONS}
              index={Math.min(DURATIONS.length - 1, Math.round((duration ?? 0) / 5))}
              onIndex={(i) => changeDuration(DURATIONS[i])}
              format={fmtDuration}
              visible={3}
              label="Süre"
            />
          </div>
        </div>
        <div className="act-field">
          <span>Zaman aralığı:</span>
          <div className="act-times">
            <TimeInput value={start} onChange={(v) => changeTimes(v, end)} label="Başlangıç" />
            <span className="muted">–</span>
            <TimeInput value={end} onChange={(v) => changeTimes(start, v)} label="Bitiş" />
          </div>
        </div>
        <label className="act-field">
          <span>Tekrar sıklığı:</span>
          <select
            className="act-input"
            value={repeat}
            onChange={(e) => setRepeat(e.target.value as ProgramRepeat)}
          >
            {REPEATS.map((r) => <option key={r.v} value={r.v}>{r.label}</option>)}
          </select>
        </label>
        <div className="act-field">
          <span>Renk:</span>
          <div className="prog-colors">
            {COLORS.map((c) => (
              <button
                key={c.name}
                type="button"
                className={`prog-color${color === c.v ? " active" : ""}`}
                style={colorVar(c.v)}
                title={c.name}
                aria-label={c.name}
                aria-pressed={color === c.v}
                onClick={() => {
                  setColor(c.v);
                  setSavedMsg(false);
                }}
              />
            ))}
          </div>
        </div>

        {later ? (
          <p className="muted small prog-hint">
            Güncelle ve Sil bu haftadan itibaren geçerli olur, önceki haftalar değişmez.
          </p>
        ) : null}

        <div className="act-actions">
          {b0 ? (
            <button
              className="ghost-btn small act-del"
              onClick={() => {
                api.remove(b0, target.day);
                close();
              }}
            >
              Sil
            </button>
          ) : null}
          {b0 && target.day && b0.repeat !== "none" ? (
            <button
              className="ghost-btn"
              title="Yalnız bu haftadan kaldırır, diğer haftalar kalır"
              onClick={() => {
                api.skipDay(b0, target.day!);
                close();
              }}
            >
              Bu haftadan kaldır
            </button>
          ) : null}
          {target.day ? (
            <button
              className="ghost-btn"
              disabled={!canSave || savedMsg}
              title="Sağ paneldeki bloklara kaydet"
              onClick={() => {
                api.addTemplate(build());
                setSavedMsg(true);
              }}
            >
              {savedMsg ? "Kaydedildi ✓" : "Bloğu Kaydet"}
            </button>
          ) : null}
          <button className="primary-btn" disabled={!canSave} onClick={submit}>
            {b0 ? "Güncelle" : target.day ? "Blok Oluştur" : "Bloğu Kaydet"}
          </button>
        </div>
      </div>
    </div>
  );
}
