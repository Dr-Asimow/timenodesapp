import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  addTodo,
  deleteNoteCard,
  deleteNoteFolder,
  loadNoteCards,
  loadNoteFolders,
  saveNoteCard,
  saveNoteFolders,
  saveNotePlacement,
  type NoteCard,
  type NoteFolder,
  type PageDoc,
} from "../db";
import { NoteEditor } from "./note/NoteEditor";
import { HabitColorPicker } from "./note/NotePage";
import { NoteGrid, type GridItem } from "./NoteGrid";
import { IconFolder, IconTrash } from "./Icons";
import { newId, toISODate } from "../storage";

// Popup'ta düzenlenen not (henüz kaydedilmemiş olabilir)
type Draft = {
  id: string;
  title: string;
  body: string;
  reminderAt: string | null;
  calendarDay: string | null;
  folderId: string | null;
  position: number;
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

const folderVar = (c: string | null) => ({ "--fc": c ?? "var(--accent)" }) as CSSProperties;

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
  const [folders, setFolders] = useState<NoteFolder[]>([]);
  // Açık klasör; null = notlar ana sayfası
  const [folderId, setFolderId] = useState<string | null>(null);
  const [draggingNote, setDraggingNote] = useState<string | null>(null);
  const [backOver, setBackOver] = useState(false);
  // Sıra/klasör yazmaları sırayla gider
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const [draft, setDraft] = useState<Draft | null>(null);
  const [reminderInput, setReminderInput] = useState("");
  const [calendarInput, setCalendarInput] = useState("");
  // Tarih/saat seçimi için açılan küçük popup
  const [picker, setPicker] = useState<"reminder" | "calendar" | null>(null);
  const [busy, setBusy] = useState(false);
  // Basış not alanının dışında mı başladı (metin seçerken dışarı taşmak kapatmasın)
  const downOutside = useRef(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    void reload();
  }, [userId]);

  async function reload() {
    try {
      const [n, f] = await Promise.all([loadNoteCards(), loadNoteFolders()]);
      setNotes(n);
      setFolders(f);
    } catch (e) {
      setErr("Notlar yüklenemedi: " + errText(e));
    }
  }

  const folder = folders.find((f) => f.id === folderId) ?? null;

  // Bir sayfadaki kartların sıralı id'leri (ana sayfada notlar + klasörler)
  function orderOf(fid: string | null): string[] {
    const cards = notes.filter((n) => n.folderId === fid);
    const list: { id: string; position: number }[] = fid ? cards : [...cards, ...folders];
    return [...list].sort((a, b) => a.position - b.position).map((x) => x.id);
  }

  // Yeni yerleşimi uygula: `order` sayfanın son sırası, `patch` klasörü değişen notlar.
  // Yalnız yeri değişen satırlar yazılır; hata olursa sunucudaki hal geri yüklenir.
  function arrange(
    order: string[],
    patch: Record<string, string | null> = {},
    baseFolders: NoteFolder[] = folders,
    after?: () => Promise<void>
  ) {
    const pos = new Map(order.map((id, i) => [id, i + 1]));
    const placeF = (f: NoteFolder) => ({ ...f, position: pos.get(f.id) ?? f.position });
    const placeN = (n: NoteCard) => ({
      ...n,
      position: pos.get(n.id) ?? n.position,
      folderId: n.id in patch ? patch[n.id] : n.folderId,
    });
    const oldF = new Map(folders.map((f) => [f.id, f.position]));
    const oldN = new Map(notes.map((n) => [n.id, n]));
    const chF = baseFolders.map(placeF).filter((f) => oldF.get(f.id) !== f.position);
    const chN = notes.map(placeN).filter((n) => {
      const o = oldN.get(n.id)!;
      return o.position !== n.position || o.folderId !== n.folderId;
    });
    setFolders(baseFolders.map(placeF));
    // Az önce kaydedilen not içeriği ezilmesin diye güncel liste üzerinden
    setNotes((cur) => cur.map(placeN));
    write(async () => {
      // Önce klasör: notlar ona bağlanacak
      if (chF.length) await saveNoteFolders(userId, chF);
      if (chN.length) await saveNotePlacement(userId, chN);
      await after?.();
    });
  }

  function write(job: () => Promise<void>) {
    setErr(null);
    chain.current = chain.current.then(job).catch(async (e) => {
      await reload();
      setErr("Kaydedilemedi: " + errText(e));
    });
  }

  function moveCard(id: string, targetId: string, after: boolean) {
    const order = orderOf(folderId).filter((x) => x !== id);
    order.splice(order.indexOf(targetId) + (after ? 1 : 0), 0, id);
    arrange(order);
  }

  // Not klasöre girer; hedef bir notsa ikisinden yeni klasör oluşur
  function dropInto(id: string, targetId: string) {
    const root = orderOf(null).filter((x) => x !== id);
    if (folders.some((f) => f.id === targetId)) {
      const inside = orderOf(targetId);
      return arrange([...inside, id], { [id]: targetId });
    }
    const f: NoteFolder = { id: newId(), name: "Yeni klasör", color: null, position: 0 };
    root[root.indexOf(targetId)] = f.id;
    // Sayfa sırası + klasör içi sıra tek seferde (id'ler ayrık olduğundan çakışmaz)
    arrange([...root, targetId, id], { [targetId]: f.id, [id]: f.id }, [...folders, f]);
  }

  // Notlar ana sayfaya, klasörün hemen ardına çıkar
  function moveOut(ids: string[], fid: string, after?: () => Promise<void>) {
    const root = orderOf(null);
    root.splice(root.indexOf(fid) + 1, 0, ...ids);
    arrange(root, Object.fromEntries(ids.map((id) => [id, null])), folders, after);
  }

  function editFolder(f: NoteFolder) {
    setFolders((cur) => cur.map((x) => (x.id === f.id ? f : x)));
    write(() => saveNoteFolders(userId, [f]));
  }

  function removeFolder(f: NoteFolder) {
    if (!confirm("Klasör silinsin mi? İçindeki notlar silinmez, ana sayfaya döner.")) return;
    setFolderId(null);
    moveOut(orderOf(f.id), f.id, () => deleteNoteFolder(f.id));
    setFolders((cur) => cur.filter((x) => x.id !== f.id));
  }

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
            folderId,
            // Yeni not sayfanın başına gelir
            position: Math.min(
              1,
              ...[...notes.filter((x) => x.folderId === folderId), ...(folderId ? [] : folders)].map(
                (x) => x.position
              )
            ) - 1,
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
      folderId: d.folderId,
      position: d.position,
    });
    setNotes((cur) => [saved, ...cur.filter((x) => x.id !== saved.id)]);
    return { ...saved, isNew: false };
  }

  async function close() {
    if (!draft) return;
    setBusy(true);
    try {
      await chain.current; // bekleyen sıralama yazmaları bitsin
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
    const empty = draft.isNew && !draft.title.trim() && !bodyText(draft.body);
    if (!empty && !confirm("Bu notu silmek istediğine emin misin?")) return;
    if (!draft.isNew) {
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

  function gridItem(id: string): GridItem {
    const f = folders.find((x) => x.id === id);
    if (f) {
      const inside = notes
        .filter((n) => n.folderId === f.id)
        .sort((a, b) => a.position - b.position);
      return {
        id,
        kind: "folder",
        className: "ncard-folder",
        style: folderVar(f.color),
        body: (
          <>
            <span className="ncard-title"><IconFolder size={18} /> {f.name}</span>
            <span className="ncard-body">
              {inside.map((n) => n.title || "Başlıksız not").join("\n")}
            </span>
            <span className="ncard-badges">
              <span className="ncard-badge">{inside.length} not</span>
            </span>
          </>
        ),
      };
    }
    const n = notes.find((x) => x.id === id)!;
    const text = bodyText(n.body);
    return {
      id,
      kind: "note",
      body: (
        <>
          <span className="ncard-title">{n.title || "Başlıksız not"}</span>
          {text ? <span className="ncard-body">{text}</span> : null}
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
        </>
      ),
    };
  }

  return (
    <div className="notes-page">
      {folder ? (
        <div className="nfolder-head" style={folderVar(folder.color)}>
          <button
            className={`ghost-btn nfolder-back${backOver ? " drop" : ""}`}
            title="Notlar ana sayfası (notu buraya bırakırsan klasörden çıkar)"
            onClick={() => setFolderId(null)}
            onDragEnter={(e) => draggingNote && e.preventDefault()}
            onDragOver={(e) => {
              if (!draggingNote) return;
              e.preventDefault();
              if (!backOver) setBackOver(true);
            }}
            onDragLeave={() => setBackOver(false)}
            onDrop={(e) => {
              if (!draggingNote) return;
              e.preventDefault();
              setBackOver(false);
              setDraggingNote(null);
              moveOut([draggingNote], folder.id);
            }}
          >
            {draggingNote ? "Klasörden çıkar" : "← Notlar"}
          </button>
          <input
            key={folder.id}
            className="nfolder-name"
            defaultValue={folder.name}
            aria-label="Klasör adı"
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            onBlur={(e) => {
              const name = e.target.value.trim();
              if (!name) e.target.value = folder.name;
              else if (name !== folder.name) editFolder({ ...folder, name });
            }}
          />
          <HabitColorPicker
            title="Klasör rengi"
            color={folder.color}
            onChange={(color) => editFolder({ ...folder, color })}
          />
          <button className="ghost-btn danger" onClick={() => removeFolder(folder)}>
            Klasörü sil
          </button>
        </div>
      ) : (
        <h2 className="notes-h">Notlar</h2>
      )}
      {err && !draft ? <div className="note-err">{err}</div> : null}
      <NoteGrid
        key={folderId ?? "root"}
        items={orderOf(folderId).map(gridItem)}
        first={
          <button className="ncard ncard-add" onClick={() => openDraft(null)}>
            <span className="hcap-plus">+</span>
            <span className="hcap-add-label">Yeni not ekle</span>
          </button>
        }
        onOpen={(it) => {
          if (it.kind === "folder") setFolderId(it.id);
          else openDraft(notes.find((n) => n.id === it.id) ?? null);
        }}
        onMove={moveCard}
        onInto={folderId ? undefined : dropInto}
        onDragItem={(it) => setDraggingNote(it?.kind === "note" ? it.id : null)}
      />

      {draft ? (
        <div
          className="modal-overlay"
          onMouseDown={(e) => {
            downOutside.current = e.target === e.currentTarget;
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget && downOutside.current && !busy) close();
          }}
        >
          <div className="modal note-modal">
            <div className="note-modal-head">
              <input
                autoFocus={draft.isNew}
                className="note-modal-title"
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                placeholder="Başlık"
              />
              <button
                className="modal-x"
                disabled={busy}
                onClick={close}
                title="Kaydet ve kapat"
                aria-label="Kapat"
              >
                ×
              </button>
            </div>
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
              {folder && !draft.isNew ? (
                <button
                  className="note-chip"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await persist(draft);
                      setDraft(null);
                      moveOut([draft.id], folder.id);
                    } catch (e: unknown) {
                      setErr("Kaydedilemedi: " + errText(e));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Klasörden çıkar
                </button>
              ) : null}
            </div>

            {msg ? <div className="note-modal-msg small">{msg}</div> : null}
            {err && !picker ? <div className="note-err">{err}</div> : null}

            <div className="modal-actions">
              <button
                className="note-del"
                disabled={busy}
                onClick={remove}
                title="Notu sil"
                aria-label="Notu sil"
              >
                <IconTrash size={18} />
              </button>
              <button className="primary-btn" disabled={busy} onClick={close}>
                Kaydet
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
