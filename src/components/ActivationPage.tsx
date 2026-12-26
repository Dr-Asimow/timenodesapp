import { useEffect, useState } from "react";
import type { ActivationEntry, ActivationSleep } from "../types";
import {
  deleteActivationEntry,
  loadActivationEntries,
  loadActivationSleep,
  saveActivationEntry,
  saveActivationSleep,
} from "../db";
import { addDays, isoWeekNumber, mondayOf, newId, toISODate } from "../storage";

export const DAY_NAMES = [
  "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar",
];
export const MONTHS_TR = [
  "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
  "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık",
];

// Ölçekler (çizelgedeki 0–10 etiketleri; ara değerler alttaki etikete düşer)
type Scale = { key: "wanting" | "enjoyment" | "achievement"; title: string; short: string; labels: Record<number, string> };
const SCALES: Scale[] = [
  {
    key: "wanting",
    title: "İsteklilik düzeyi",
    short: "İ",
    labels: { 0: "Hiç istemiyorum", 1: "Çok az istek", 3: "Az istek", 5: "Orta", 7: "İstekli", 9: "Çok istekli", 10: "Tam istekli" },
  },
  {
    key: "enjoyment",
    title: "Hoşlanma düzeyi",
    short: "H",
    labels: { 0: "Hiç hoşlanmadım", 1: "Çok sıkıcı", 3: "Biraz sıkıcı", 5: "Orta", 7: "Biraz hoşlanma", 9: "Çok hoşlanma", 10: "Harika" },
  },
  {
    key: "achievement",
    title: "Başarı düzeyi",
    short: "B",
    labels: { 0: "Hiç başarma hissi yok", 1: "Çok az", 3: "Biraz", 5: "Orta", 7: "Oldukça", 9: "Çok", 10: "Çok yüksek" },
  },
];

function scaleLabel(s: Scale, v: number): string {
  for (let i = v; i >= 0; i--) if (s.labels[i]) return s.labels[i];
  return "";
}

// Modal hedefi: yeni kayıt (gün + opsiyonel saat aralığı) veya mevcut kayıt
type Target = { day: string; start: string; end: string; entry: ActivationEntry | null };

export function ActivationPage({
  userId,
  onOpenDayNote,
}: {
  userId: string;
  // Haftalık tablodaki gibi: günün genel günlük sayfasını aç
  onOpenDayNote: (dayISO: string, label: string) => void;
}) {
  const [monday, setMonday] = useState(() => toISODate(mondayOf(new Date())));
  const [entries, setEntries] = useState<ActivationEntry[]>([]);
  const [target, setTarget] = useState<Target | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const days = DAY_NAMES.map((_, i) => addDays(monday, i));
  const dayISOs = days.map(toISODate);
  const todayISO = toISODate(new Date());

  useEffect(() => {
    let alive = true;
    setEntries([]); // önceki haftanın kartları yeni haftaya taşmasın
    loadActivationEntries(dayISOs[0], dayISOs[6])
      .then((list) => alive && setEntries(list))
      .catch((e) => alive && setErr(String(e?.message ?? e)));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monday]);

  const first = days[0];
  const last = days[6];
  const rangeLabel =
    first.getMonth() === last.getMonth()
      ? `${first.getDate()} – ${last.getDate()} ${MONTHS_TR[last.getMonth()]} ${last.getFullYear()}`
      : `${first.getDate()} ${MONTHS_TR[first.getMonth()]} – ${last.getDate()} ${MONTHS_TR[last.getMonth()]} ${last.getFullYear()}`;
  const isThisWeek = monday === toISODate(mondayOf(new Date()));

  async function handleSave(e: ActivationEntry) {
    setEntries((cur) => [...cur.filter((x) => x.id !== e.id), e]);
    setTarget(null);
    try {
      await saveActivationEntry(userId, e);
    } catch (ex) {
      setErr("Kayıt kaydedilemedi: " + String((ex as Error)?.message ?? ex));
    }
  }

  async function handleDelete(id: string) {
    setEntries((cur) => cur.filter((x) => x.id !== id));
    setTarget(null);
    try {
      await deleteActivationEntry(id);
    } catch (ex) {
      setErr("Kayıt silinemedi: " + String((ex as Error)?.message ?? ex));
    }
  }

  // Günün kartları başlangıç saatine göre sıralı; saat kartın üzerinde yazar
  const renderCell = (dayISO: string) => {
    const items = entries
      .filter((e) => e.day === dayISO)
      .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
    return (
      <td key={dayISO} className={`act-cell${dayISO === todayISO ? " today" : ""}`}>
        {items.map((e) => (
          <button
            key={e.id}
            className="act-item"
            onClick={() => setTarget({ day: dayISO, start: e.start, end: e.end, entry: e })}
          >
            <span className="act-item-time">{e.start} – {e.end}</span>
            <span className="act-item-name">{e.name}</span>
            <span className="act-item-scores">
              <span className="act-chip" title="İsteklilik">İ <b>{e.wanting}</b></span>
              <span className="act-chip" title="Hoşlanma">H <b>{e.enjoyment}</b></span>
              <span className="act-chip" title="Başarı">B <b>{e.achievement}</b></span>
            </span>
          </button>
        ))}
        <button
          className="act-add"
          title="Aktivite ekle"
          onClick={() => setTarget({ day: dayISO, start: "", end: "", entry: null })}
        >
          +
        </button>
      </td>
    );
  };

  return (
    <div className="act-page">
      <div className="week-head">
        <div className="week-no">
          <span className="muted small">HAFTA</span>
          <span className="week-no-big">{isoWeekNumber(first)}</span>
        </div>
        <div className="week-range muted">{rangeLabel}</div>
        <div className="week-nav">
          <button
            className="week-nav-btn"
            title="Önceki hafta"
            onClick={() => setMonday(toISODate(addDays(monday, -7)))}
          >
            ‹
          </button>
          {!isThisWeek ? (
            <button
              className="week-nav-today"
              onClick={() => setMonday(toISODate(mondayOf(new Date())))}
            >
              Bugüne dön
            </button>
          ) : null}
          <button
            className="week-nav-btn"
            title="Sonraki hafta"
            onClick={() => setMonday(toISODate(addDays(monday, 7)))}
          >
            ›
          </button>
        </div>
      </div>

      <h2 className="act-title">Haftalık Aktivasyon Çizelgesi</h2>

      {err ? <p className="act-err">{err}</p> : null}

      <div className="act-scroll">
        <table className="act-table">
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
            <SleepRow userId={userId} dayISOs={dayISOs} onError={setErr} />
          </thead>
          <tbody>
            <tr>{dayISOs.map((iso) => renderCell(iso))}</tr>
          </tbody>
        </table>
      </div>

      {target ? (
        <ActivationModal
          target={target}
          onSave={handleSave}
          onDelete={handleDelete}
          onClose={() => setTarget(null)}
        />
      ) : null}
    </div>
  );
}

function ActivationModal({
  target,
  onSave,
  onDelete,
  onClose,
}: {
  target: Target;
  onSave: (e: ActivationEntry) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}) {
  const e0 = target.entry;
  const [name, setName] = useState(e0?.name ?? "");
  const [start, setStart] = useState(target.start);
  const [end, setEnd] = useState(target.end);
  const [vals, setVals] = useState({
    wanting: e0?.wanting ?? 0,
    enjoyment: e0?.enjoyment ?? 0,
    achievement: e0?.achievement ?? 0,
  });
  const [note, setNote] = useState(e0?.note ?? "");
  const canSave = name.trim() !== "" && isValidTime(start) && isValidTime(end);

  const d = new Date(target.day + "T00:00:00");
  const dayLabel = `${d.getDate()} ${MONTHS_TR[d.getMonth()]} ${DAY_NAMES[(d.getDay() + 6) % 7]}`;

  function save() {
    if (!canSave) return;
    onSave({
      id: e0?.id ?? newId(),
      day: target.day,
      start,
      end,
      name: name.trim(),
      note: note.trim(),
      ...vals,
    });
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal act-modal"
        role="dialog"
        aria-label="Aktivite takip"
        onClick={(e) => e.stopPropagation()}
      >
        <button className="modal-x act-x" onClick={onClose} aria-label="Kapat">×</button>
        <h3 className="act-modal-title">Aktivite Takip</h3>
        <div className="muted small act-modal-day">{dayLabel}</div>

        <label className="act-field">
          <span>Aktivite Adı:</span>
          <input
            className="act-input"
            value={name}
            autoFocus
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && save()}
            placeholder="Örn. Yürüyüş"
          />
        </label>
        <div className="act-field">
          <span>Saat Aralığı:</span>
          <div className="act-times">
            <TimeInput value={start} onChange={setStart} label="Başlangıç" />
            <span className="muted">–</span>
            <TimeInput value={end} onChange={setEnd} label="Bitiş" />
          </div>
        </div>

        <div className="act-scales">
          {SCALES.map((s, i) => {
            const v = vals[s.key];
            return (
              <div key={s.key} className="act-scale">
                <span className="act-scale-title">
                  {["I", "II", "III"][i]}- {s.title}:
                </span>
                <input
                  type="range"
                  className="dp-range act-range"
                  min={0}
                  max={10}
                  step={1}
                  value={v}
                  onChange={(e) => setVals((cur) => ({ ...cur, [s.key]: Number(e.target.value) }))}
                  style={{ ["--p" as string]: `${v * 10}%` }}
                  aria-label={s.title}
                />
                <span className="act-scale-val">
                  <b>{v}</b> {scaleLabel(s, v)}
                </span>
              </div>
            );
          })}
        </div>

        <div className="act-note">
          <span className="act-note-title">Aktivite notu</span>
          <textarea
            className="act-input act-note-input"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
          />
        </div>

        <div className="act-actions">
          {e0 ? (
            <button className="ghost-btn small act-del" onClick={() => onDelete(e0.id)}>
              Sil
            </button>
          ) : null}
          <button className="primary-btn" disabled={!canSave} onClick={save}>
            Kaydet
          </button>
        </div>
      </div>
    </div>
  );
}

// --- 24 saatlik saat alanı ("HH:MM") ---------------------------------
// Tarayıcının <input type="time"> kutusu bölgeye göre AM/PM'e dönüp
// yazmayı zorlaştırabiliyor; burada rakamlar yazıldıkça "21:30" biçimine
// getirilir, ":" kendiliğinden eklenir.

export function isValidTime(v: string): boolean {
  const m = /^(\d{2}):(\d{2})$/.exec(v);
  return !!m && Number(m[1]) <= 23 && Number(m[2]) <= 59;
}

// Yazılan rakamlardan "HH:MM" (eksikse yarım) metin üret
function formatTyping(raw: string): string {
  let d = raw.replace(/\D/g, "").slice(0, 4);
  // İlk rakam 3–9 ise tek haneli saattir: "9" → "09"
  if (d.length >= 1 && Number(d[0]) > 2) d = ("0" + d).slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}:${d.slice(2)}` : d;
}

// Odak çıkınca tamamla: "9" → "09:00", "21" → "21:00", "213" → "21:30"
function normalizeTime(v: string): string {
  const d = v.replace(/\D/g, "");
  if (!d) return "";
  const hh = d.slice(0, 2).padStart(2, "0");
  const mm = d.slice(2).padEnd(2, "0");
  const out = `${hh}:${mm}`;
  return isValidTime(out) ? out : v;
}

// Günlerin kalkış/yatış saati satırı (aktivasyon çizelgesi + program ortak)
export function SleepRow({
  userId,
  dayISOs,
  onError,
}: {
  userId: string;
  dayISOs: string[];
  onError: (msg: string) => void;
}) {
  const [sleeps, setSleeps] = useState<Record<string, ActivationSleep>>({});
  const todayISO = toISODate(new Date());

  useEffect(() => {
    let alive = true;
    setSleeps({});
    loadActivationSleep(dayISOs[0], dayISOs[6])
      .then((list) => alive && setSleeps(Object.fromEntries(list.map((s) => [s.day, s]))))
      .catch((e) => alive && onError(String(e?.message ?? e)));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayISOs[0]]);

  // Kalkış/yatış saati değişince kaydet (boş = silinmiş sayılır)
  async function handleSleep(day: string, field: "wake" | "sleep", v: string) {
    const cur = sleeps[day] ?? { day, wake: "", sleep: "" };
    if (cur[field] === v || (v !== "" && !isValidTime(v))) return;
    const next = { ...cur, [field]: v };
    setSleeps((m) => ({ ...m, [day]: next }));
    try {
      await saveActivationSleep(userId, next);
    } catch (ex) {
      onError("Saat kaydedilemedi: " + String((ex as Error)?.message ?? ex));
    }
  }

  return (
    <tr className="act-sleep-row">
      {dayISOs.map((iso) => (
        <th key={iso} className={iso === todayISO ? "today" : ""}>
          <div className="act-sleep">
            <SleepTime
              icon="☀"
              label="Kalkış saati"
              value={sleeps[iso]?.wake ?? ""}
              onCommit={(v) => handleSleep(iso, "wake", v)}
            />
            <SleepTime
              icon="☾"
              label="Yatış saati"
              value={sleeps[iso]?.sleep ?? ""}
              onCommit={(v) => handleSleep(iso, "sleep", v)}
            />
          </div>
        </th>
      ))}
    </tr>
  );
}

// Çizelge başlığındaki kalkış/yatış alanı: yazarken yerel tutulur,
// odak çıkınca (veya Enter) geçerliyse kaydedilir.
function SleepTime({
  icon,
  label,
  value,
  onCommit,
}: {
  icon: string;
  label: string;
  value: string;
  onCommit: (v: string) => void;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <label className="act-sleep-field" title={label}>
      <span className="act-sleep-icon" aria-hidden>{icon}</span>
      <TimeInput
        value={text}
        onChange={setText}
        label={label}
        onCommit={(v) => {
          if (v === "" || isValidTime(v)) onCommit(v);
          else setText(value); // geçersizse eskiye dön
        }}
      />
    </label>
  );
}

export function TimeInput({
  value,
  onChange,
  label,
  onCommit,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  onCommit?: (v: string) => void; // odak çıkınca tamamlanmış değer
}) {
  const invalid = value !== "" && value.length >= 5 && !isValidTime(value);
  return (
    <input
      type="text"
      inputMode="numeric"
      className={`act-input act-time-input${invalid ? " invalid" : ""}`}
      placeholder="00:00"
      maxLength={5}
      value={value}
      onChange={(e) => {
        // Silerken ":" işaretine takılmasın
        const raw = e.target.value;
        onChange(raw.length < value.length && value.endsWith(":") ? raw.replace(/:$/, "") : formatTyping(raw));
      }}
      onBlur={() => {
        const v = normalizeTime(value);
        onChange(v);
        onCommit?.(v);
      }}
      onKeyDown={onCommit ? (e) => e.key === "Enter" && e.currentTarget.blur() : undefined}
      aria-label={label}
    />
  );
}
