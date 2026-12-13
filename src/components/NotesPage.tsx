import { useEffect, useState } from "react";
import {
  addTodo,
  deleteNoteCard,
  loadNoteCards,
  saveNoteCard,
  type NoteCard,
  type PageDoc,
} from "../db";
import { NoteEditor } from "./note/NoteEditor";
import { newId, toISODate } from "../storage";

// Popup'ta düzenlenen not (henüz kaydedilmemiş olabilir)
type Draft = {
  id: string;
  title: string;
  body: string;
  reminderAt: string | null;
  calendarDay: string | null;
  isNew: boolean;
};

// "2026-12-13T14:30" (datetime-local) biçimi, yerel saatle
function toLocalInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(
    d.getHours()
  )}:${p(d.getMinutes())}`;
}

function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString("tr-TR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function fmtDay(dayISO: string): string {
  return new Date(dayISO + "T00:00:00").toLocaleDateString("tr-TR", {
    day: "numeric",
    month: "short",
  });
}

// Not gövdesi Tiptap JSON'u (string) olarak saklanır. Eski notlar düz metin:
// onları satır satır paragrafa çevirip editöre veririz.
function parseBody(body: string): PageDoc | null {
  if (!body.trim()) return null;
  if (body.startsWith("{")) {
    try {
      const d = JSON.parse(body);
      if (d && d.type === "doc") return d as PageDoc;
    } catch {
      /* düz metin say */
    }
  }
  return {
    type: "doc",
    content: body.split("\n").map((line) =>
      line ? { type: "paragraph", content: [{ type: "text", text: line }] } : { type: "paragraph" }
    ),
  };
}

// Kart önizlemesi / hatırlatıcı ve to-do açıklaması için düz metin
type PMNode = { type?: string; text?: string; content?: PMNode[] };
function bodyText(body: string): string {
  const doc = parseBody(body) as PMNode | null;
  if (!doc) return "";
  const lines: string[] = [];
  const inline = (n: PMNode): string =>
    n.text ?? (n.content ?? []).map(inline).join("");
  const walk = (n: PMNode) => {
    const kids = n.content ?? [];
    // Metin içeren blok (paragraf, başlık…) → tek satır
    if (kids.some((k) => k.type === "text" || k.type === "hardBreak")) {
      lines.push(inline(n));
    } else {
      kids.forEach(walk);
    }
  };
  walk(doc);
  return lines.join("\n").trim();
}

// Supabase hataları Error örneği değil, düz nesne: mesajını çıkar
function errText(e: unknown): string {
  if (e && typeof e === "object" && "message" in e) return String((e as { message: unknown }).message);
  return String(e);
}

// Notlar sayfası: not kartları + "Yeni not" kartı. Karta tıklayınca popup açılır;
// orada başlık/metin yazılır, hatırlatıcı kurulur ya da not takvime eklenir.
export function NotesPage({
  userId,
  onAddReminder,
  onTodosChanged,
}: {
  userId: string;
  onAddReminder: (title: string, targetAt: string, description?: string) => Promise<void>;
  onTodosChanged: (dayISO: string) => void;
}) {
  const [notes, setNotes] = useState<NoteCard[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [reminderInput, setReminderInput] = useState("");
  const [calendarInput, setCalendarInput] = useState("");
  // Tarih/saat seçimi için açılan küçük popup
  const [picker, setPicker] = useState<"reminder" | "calendar" | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    loadNoteCards()
      .then(setNotes)
      .catch((e) => setErr("Notlar yüklenemedi: " + errText(e)));
  }, [userId]);

  function openDraft(n: NoteCard | null) {
    const inOneHour = new Date(Date.now() + 60 * 60 * 1000);
    setDraft(
      n
        ? { ...n, isNew: false }
        : {
            id: newId(),
            title: "",
            body: "",
            reminderAt: null,
            calendarDay: null,
            isNew: true,
          }
    );
    setReminderInput(toLocalInput(n?.reminderAt ? new Date(n.reminderAt) : inOneHour));
    setCalendarInput(n?.calendarDay ?? toISODate(new Date()));
    setMsg(null);
    setPicker(null);
    setErr(null);
  }

  // Taslağı kaydet; boş yeni notu kaydetmeden geç
  async function persist(d: Draft): Promise<Draft | null> {
    if (d.isNew && !d.title.trim() && !bodyText(d.body)) return null;
    const saved = await saveNoteCard(userId, {
      id: d.id,
      title: d.title.trim(),
      body: d.body,
      reminderAt: d.reminderAt,
      calendarDay: d.calendarDay,
    });
    setNotes((cur) => [saved, ...cur.filter((x) => x.id !== saved.id)]);
    return { ...saved, isNew: false };
  }

  async function close() {
    if (!draft) return;
    setBusy(true);
    try {
      await persist(draft);
      setDraft(null);
    } catch (e: unknown) {
      setErr("Kaydedilemedi: " + (errText(e)));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!draft) return;
    if (!draft.isNew) {
      if (!confirm("Bu not silinsin mi?")) return;
      try {
        await deleteNoteCard(draft.id);
      } catch (e: unknown) {
        setErr("Silinemedi: " + (errText(e)));
        return;
      }
      setNotes((cur) => cur.filter((x) => x.id !== draft.id));
    }
    setDraft(null);
  }

  // Hatırlatıcı kur: mevcut hatırlatıcı sistemine (alarm sesi + uyarı) eklenir
  async function setReminder() {
    if (!draft) return;
    if (!draft.title.trim()) return setErr("Önce bir başlık yaz.");
    if (!reminderInput) return setErr("Hatırlatıcı zamanını seç.");
    const at = new Date(reminderInput);
    if (at.getTime() <= Date.now()) return setErr("Gelecekte bir zaman seç.");
    setBusy(true);
    setErr(null);
    try {
      await onAddReminder(draft.title.trim(), at.toISOString(), bodyText(draft.body) || undefined);
      const saved = await persist({ ...draft, reminderAt: at.toISOString() });
      if (saved) setDraft(saved);
      setPicker(null);
      setMsg(`Hatırlatıcı kuruldu: ${fmtDateTime(at.toISOString())}`);
      // Tarayıcı bildirimi için izin iste (sekme arka plandayken de görünsün)
      if ("Notification" in window && Notification.permission === "default") {
        Notification.requestPermission().catch(() => {});
      }
    } catch (e: unknown) {
      setErr("Hatırlatıcı kurulamadı: " + (errText(e)));
    } finally {
      setBusy(false);
    }
  }

  // Takvime ekle: seçilen güne yapılacak olarak eklenir (Takvim + günlük ajandada görünür)
  async function addToCalendar() {
    if (!draft) return;
    if (!draft.title.trim()) return setErr("Önce bir başlık yaz.");
    if (!calendarInput) return setErr("Bir gün seç.");
    setBusy(true);
    setErr(null);
    try {
      await addTodo(userId, calendarInput, null, draft.title.trim(), 999, {
        description: bodyText(draft.body) || null,
        difficulty: null,
        deadline: null,
      });
      onTodosChanged(calendarInput);
      const saved = await persist({ ...draft, calendarDay: calendarInput });
      if (saved) setDraft(saved);
      setPicker(null);
      setMsg(`Takvime eklendi: ${fmtDay(calendarInput)}`);
    } catch (e: unknown) {
      setErr("Takvime eklenemedi: " + (errText(e)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="notes-page">
      <h2 className="notes-h">Notlar</h2>
      {err && !draft ? <div className="note-err">{err}</div> : null}
      <div className="ncards">
        <button className="ncard ncard-add" onClick={() => openDraft(null)}>
          <span className="hcap-plus">+</span>
          <span className="hcap-add-label">Yeni not ekle</span>
        </button>
        {notes.map((n) => (
          <button className="ncard" key={n.id} onClick={() => openDraft(n)}>
            <span className="ncard-title">{n.title || "Başlıksız not"}</span>
            {bodyText(n.body) ? <span className="ncard-body">{bodyText(n.body)}</span> : null}
            {n.reminderAt || n.calendarDay ? (
              <span className="ncard-badges">
                {n.reminderAt ? (
                  <span className="ncard-badge">⏰ {fmtDateTime(n.reminderAt)}</span>
                ) : null}
                {n.calendarDay ? (
                  <span className="ncard-badge">📅 {fmtDay(n.calendarDay)}</span>
                ) : null}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {draft ? (
        <div className="modal-overlay" onClick={() => !busy && close()}>
          <div className="modal note-modal" onClick={(e) => e.stopPropagation()}>
            <input
              autoFocus={draft.isNew}
              className="note-modal-title"
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              placeholder="Başlık"
            />
            {/* Günlükteki zengin editör (kalın, italik, başlık, liste, '/' menüsü…) */}
            <div className="note-modal-body note-card-editor">
              <NoteEditor
                key={draft.id}
                userId={userId}
                content={parseBody(draft.body)}
                onChange={(doc) =>
                  setDraft((cur) => (cur ? { ...cur, body: JSON.stringify(doc) } : cur))
                }
              />
            </div>

            {/* İsteğe bağlı eklemeler: tıklayınca ayrı küçük popup'ta tarih seçilir */}
            <div className="note-modal-tools">
              <button
                className="note-chip"
                disabled={busy}
                onClick={() => {
                  setErr(null);
                  setPicker("reminder");
                }}
              >
                ⏰{" "}
                {draft.reminderAt ? fmtDateTime(draft.reminderAt) : "Hatırlatıcı ekle"}
              </button>
              <button
                className="note-chip"
                disabled={busy}
                onClick={() => {
                  setErr(null);
                  setPicker("calendar");
                }}
              >
                📅 {draft.calendarDay ? fmtDay(draft.calendarDay) : "Takvime ekle"}
              </button>
            </div>

            {msg ? <div className="note-modal-msg small">{msg}</div> : null}
            {err && !picker ? <div className="note-err">{err}</div> : null}

            <div className="modal-actions">
              <button className="primary-btn" disabled={busy} onClick={close}>
                Kaydet
              </button>
              <button className="ghost-btn" disabled={busy} onClick={remove}>
                {draft.isNew ? "Vazgeç" : "Sil"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {draft && picker ? (
        <div className="modal-overlay note-picker-overlay" onClick={() => !busy && setPicker(null)}>
          <div className="modal note-picker" onClick={(e) => e.stopPropagation()}>
            <h2 className="modal-title">
              {picker === "reminder" ? "⏰ Hatırlatıcı ekle" : "📅 Takvime ekle"}
            </h2>
            <p className="muted small">
              {picker === "reminder"
                ? "Seçtiğin zamanda alarm çalar ve bildirim gelir."
                : "Not, seçtiğin günün yapılacaklarına eklenir."}
            </p>
            {picker === "reminder" ? (
              <input
                autoFocus
                className="note-picker-input"
                type="datetime-local"
                value={reminderInput}
                onChange={(e) => setReminderInput(e.target.value)}
              />
            ) : (
              <input
                autoFocus
                className="note-picker-input"
                type="date"
                value={calendarInput}
                onChange={(e) => setCalendarInput(e.target.value)}
              />
            )}
            {err ? <div className="note-err">{err}</div> : null}
            <div className="modal-actions">
              <button
                className="primary-btn"
                disabled={busy}
                onClick={picker === "reminder" ? setReminder : addToCalendar}
              >
                Ekle
              </button>
              <button className="ghost-btn" disabled={busy} onClick={() => setPicker(null)}>
                Vazgeç
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
