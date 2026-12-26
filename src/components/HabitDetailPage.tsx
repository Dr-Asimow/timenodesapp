import { useEffect, useState } from "react";
import {
  loadHabitDetail,
  listHabitPages,
  createHabitPage,
  loadPageById,
  savePageById,
  deletePageById,
  addTopic,
  type HabitDetail,
  type HabitPageMeta,
} from "../db";
import { formatMinutes } from "../heat";
import { dateDMY } from "./BadgeCard";
import { IconNote, IconPencil } from "./Icons";
import { NotePage, HabitColorPicker } from "./note/NotePage";
import { HabitIconPicker } from "./HabitIcon";
import { TopicEditPopup } from "./TopicEditPopup";

// Etkinlik detay sayfası: ad, kategoriler (konular), zaman istatistikleri
// (hafta/ay/yıl/tüm zamanlar) ve etkinlik sağlığı. "Notlar" butonu üzerinden
// etkinliğe bağlı serbest not sayfasına gidilir.
export function HabitDetailPage({
  habitId,
  name,
  userId,
  accentColor,
  onAccentColorChange,
  icon,
  onIconChange,
  onRename,
  onSnooze,
  onClose,
}: {
  habitId: string;
  name: string;
  userId: string;
  accentColor: string | null;
  onAccentColorChange: (color: string | null) => void;
  icon: string | null;
  onIconChange: (icon: string | null) => void;
  onRename: (name: string) => void;
  // Sağlık uyarısı erteleme/kapatma (null+false = uyarı açık)
  onSnooze: (snoozeUntil: string | null, muted: boolean) => void;
  onClose: () => void;
}) {
  const [detail, setDetail] = useState<HabitDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [newTopic, setNewTopic] = useState("");
  const [editingTopic, setEditingTopic] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(name);
  const [customDays, setCustomDays] = useState("");
  // Etkinliğe bağlı not sayfaları (10'a kadar) + açık olan sayfanın id'si
  const [pages, setPages] = useState<HabitPageMeta[]>([]);
  const [openPageId, setOpenPageId] = useState<string | null>(null);
  const MAX_PAGES = 10;

  useEffect(() => {
    let cancel = false;
    setLoading(true);
    loadHabitDetail(habitId)
      .then((d) => {
        if (!cancel) setDetail(d);
      })
      .finally(() => {
        if (!cancel) setLoading(false);
      });
    listHabitPages(habitId)
      .then((p) => {
        if (!cancel) setPages(p);
      })
      .catch(() => {});
    return () => {
      cancel = true;
    };
  }, [habitId]);

  async function refresh() {
    const d = await loadHabitDetail(habitId);
    setDetail(d);
  }

  async function refreshPages() {
    const p = await listHabitPages(habitId);
    setPages(p);
  }

  // Yeni boş bir not sayfası ekle (10 sınırı) ve hemen aç
  async function addPage() {
    if (busy || pages.length >= MAX_PAGES) return;
    setBusy(true);
    try {
      const id = await createHabitPage(
        userId,
        habitId,
        pages.length,
        "Yeni Sayfa"
      );
      await refreshPages();
      setOpenPageId(id);
    } catch {
      // sessizce geç (hata App tarafındaki genel akışta değil, burada yerel)
    } finally {
      setBusy(false);
    }
  }

  async function removePage(id: string) {
    if (!confirm("Bu not sayfası silinsin mi?")) return;
    await deletePageById(id).catch(() => {});
    await refreshPages();
  }

  async function submitTopic() {
    const n = newTopic.trim();
    if (!n || busy) return;
    setBusy(true);
    try {
      await addTopic(userId, habitId, n);
      setNewTopic("");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  // Uyarı ertelemesini uygula: App'e bildir + yerel state'i iyimser güncelle
  function applySnooze(snoozeUntil: string | null, muted: boolean) {
    onSnooze(snoozeUntil, muted);
    setDetail((d) =>
      d ? { ...d, health: { ...d.health, snoozeUntil, muted } } : d
    );
  }
  function snoozeDays(n: number) {
    const until = new Date();
    until.setDate(until.getDate() + n);
    applySnooze(until.toISOString(), false);
  }

  function startEditName() {
    setNameInput(name);
    setEditingName(true);
  }

  function submitName() {
    setEditingName(false);
    const n = nameInput.trim();
    if (n && n !== name) onRename(n);
  }

  if (openPageId) {
    const pid = openPageId;
    return (
      <NotePage
        pageKey={`habitpage:${pid}`}
        headerLabel={`${name} · Notlar`}
        userId={userId}
        load={() => loadPageById(pid)}
        save={(title, content) => savePageById(pid, title, content)}
        onClose={() => {
          setOpenPageId(null);
          refreshPages().catch(() => {});
        }}
      />
    );
  }

  const health = detail?.health ?? null;
  const tier =
    !health || health.windowDays === 0
      ? null
      : health.score >= 60
      ? { label: "Sağlıklı", color: "var(--lvl-5)" }
      : health.score >= 25
      ? { label: "Orta", color: "var(--lvl-3)" }
      : { label: "Düşük", color: "var(--danger)" };

  // Uyarı erteleme durumu
  const muted = health?.muted ?? false;
  const snoozedUntil =
    health?.snoozeUntil && new Date(health.snoozeUntil).getTime() > Date.now()
      ? health.snoozeUntil
      : null;

  return (
    <div
      className="note-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="note-modal">
        <div className="note-topbar">
          <button className="ghost-btn small" onClick={onClose}>
            ← Kapat
          </button>
          <span className="note-day muted small">{name} · Etkinlik</span>
          <span className="hp-pickers">
            <HabitIconPicker
              icon={icon}
              color={accentColor}
              onChange={onIconChange}
            />
            <HabitColorPicker color={accentColor} onChange={onAccentColorChange} />
          </span>
        </div>

        <div className="note-scroll">
          <div className="note-doc hp-doc">
            {loading || !detail ? (
              <p className="muted small">Yükleniyor…</p>
            ) : (
              <>
                <div className="hp-title-row">
                  {editingName ? (
                    <input
                      className="hp-title-input"
                      value={nameInput}
                      autoFocus
                      onChange={(e) => setNameInput(e.target.value)}
                      onBlur={submitName}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          submitName();
                        }
                        if (e.key === "Escape") {
                          e.preventDefault();
                          setEditingName(false);
                        }
                      }}
                    />
                  ) : (
                    <>
                      <h1 className="note-title hp-title">{name}</h1>
                      <button
                        type="button"
                        className="hp-title-edit-btn"
                        title="Adı düzenle"
                        onClick={startEditName}
                      >
                        <IconPencil size={16} />
                      </button>
                    </>
                  )}
                </div>
                <p className="muted small hp-created">
                  Oluşturulma: {dateDMY(detail.createdAt)}
                </p>

                <div className="hp-stats profile-stats">
                  <div className="stat-card">
                    <div className="stat-value">{formatMinutes(detail.stats.week)}</div>
                    <div className="muted small">Bu hafta</div>
                  </div>
                  <div className="stat-card">
                    <div className="stat-value">{formatMinutes(detail.stats.month)}</div>
                    <div className="muted small">Bu ay</div>
                  </div>
                  <div className="stat-card">
                    <div className="stat-value">{formatMinutes(detail.stats.year)}</div>
                    <div className="muted small">Bu yıl</div>
                  </div>
                  <div className="stat-card">
                    <div className="stat-value">{formatMinutes(detail.stats.allTime)}</div>
                    <div className="muted small">Tüm zamanlar</div>
                  </div>
                </div>

                <section className="hp-section">
                  <h3 className="hp-section-title">Etkinlik sağlığı</h3>
                  {tier ? (
                    <div className="hp-health">
                      <div className="hp-health-head">
                        <span className="hp-health-label" style={{ color: tier.color }}>
                          {tier.label}
                        </span>
                        <span className="muted small">
                          Son {health!.windowDays} günün {health!.activeDays} gününde çalışıldı
                        </span>
                      </div>
                      <div className="hp-health-bar">
                        <div
                          className="hp-health-fill"
                          style={{ width: `${health!.score}%`, background: tier.color }}
                        />
                      </div>
                      <p className="muted small hp-health-note">
                        {health!.lastActiveDay
                          ? `Son çalışma: ${dateDMY(health!.lastActiveDay)}`
                          : "Henüz çalışma kaydı yok."}
                      </p>
                    </div>
                  ) : (
                    <p className="muted small">Henüz veri yok.</p>
                  )}

                  <div className="hp-snooze">
                    {muted ? (
                      <div className="hp-snooze-state">
                        <span className="muted small">
                          Tablodaki sağlık uyarısı kapalı.
                        </span>
                        <button
                          className="ghost-btn small"
                          onClick={() => applySnooze(null, false)}
                        >
                          Uyarıyı aç
                        </button>
                      </div>
                    ) : snoozedUntil ? (
                      <div className="hp-snooze-state">
                        <span className="muted small">
                          Uyarı {dateDMY(snoozedUntil.slice(0, 10))} tarihine kadar
                          ertelendi.
                        </span>
                        <button
                          className="ghost-btn small"
                          onClick={() => applySnooze(null, false)}
                        >
                          Şimdi aç
                        </button>
                      </div>
                    ) : (
                      <>
                        <span className="muted small hp-snooze-label">
                          Tablo uyarısını ertele:
                        </span>
                        <div className="hp-snooze-btns">
                          <button
                            className="ghost-btn small"
                            onClick={() => snoozeDays(3)}
                          >
                            3 gün
                          </button>
                          <button
                            className="ghost-btn small"
                            onClick={() => snoozeDays(7)}
                          >
                            1 hafta
                          </button>
                          <button
                            className="ghost-btn small"
                            onClick={() => snoozeDays(30)}
                          >
                            1 ay
                          </button>
                          <button
                            className="ghost-btn small"
                            onClick={() => applySnooze(null, true)}
                          >
                            Tamamen kapat
                          </button>
                        </div>
                        <form
                          className="hp-snooze-custom"
                          onSubmit={(e) => {
                            e.preventDefault();
                            const n = parseInt(customDays, 10);
                            if (n > 0) {
                              snoozeDays(n);
                              setCustomDays("");
                            }
                          }}
                        >
                          <input
                            className="rtab-input"
                            type="number"
                            min="1"
                            value={customDays}
                            onChange={(e) => setCustomDays(e.target.value)}
                            placeholder="Kaç gün?"
                          />
                          <button type="submit" className="rtab-add-btn">
                            Ertele
                          </button>
                        </form>
                      </>
                    )}
                  </div>
                </section>

                <section className="hp-section">
                  <h3 className="hp-section-title">Kategoriler</h3>
                  {detail.topics.length === 0 ? (
                    <p className="muted small">Henüz kategori yok.</p>
                  ) : (
                    <ul className="hp-topic-list">
                      {detail.topics.map((t) => (
                        <li key={t.id} className="hp-topic-card">
                          <div className="hp-topic-head">
                            <span className="hp-topic-name">{t.name}</span>
                            {t.archived ? (
                              <span className="muted small">Kaldırıldı</span>
                            ) : (
                              <button
                                className="topic-edit-btn"
                                onClick={() => setEditingTopic(t)}
                                aria-label="Kategoriyi düzenle"
                                title="Düzenle"
                              >
                                <IconPencil size={14} />
                              </button>
                            )}
                          </div>
                          <p className="muted small hp-topic-created">
                            Oluşturulma: {dateDMY(t.createdAt)}
                          </p>
                          <div className="hp-topic-stats">
                            <span>{formatMinutes(t.week)} <em>hafta</em></span>
                            <span>{formatMinutes(t.month)} <em>ay</em></span>
                            <span>{formatMinutes(t.year)} <em>yıl</em></span>
                            <span>{formatMinutes(t.allTime)} <em>toplam</em></span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                  {editingTopic ? (
                    <TopicEditPopup
                      topic={editingTopic}
                      onRenamed={() => refresh()}
                      onRemoved={() => refresh()}
                      onClose={() => setEditingTopic(null)}
                    />
                  ) : null}
                  <form
                    className="goal-popup-add hp-topic-add"
                    onSubmit={(e) => {
                      e.preventDefault();
                      submitTopic();
                    }}
                  >
                    <input
                      className="rtab-input"
                      value={newTopic}
                      onChange={(e) => setNewTopic(e.target.value)}
                      placeholder="Yeni kategori…"
                    />
                    <button type="submit" className="rtab-add-btn" disabled={busy}>
                      +
                    </button>
                  </form>
                </section>

                <section className="hp-section">
                  <h3 className="hp-section-title">Sayfalar</h3>
                  <p className="muted small hp-pages-hint">
                    Bu etkinliğe özel not sayfaları oluştur. ({pages.length}/
                    {MAX_PAGES})
                  </p>
                  <div className="hp-pages">
                    {pages.map((p) => (
                      <div className="hp-page-card" key={p.id}>
                        <button
                          className="hp-page-open"
                          onClick={() => setOpenPageId(p.id)}
                        >
                          <IconNote size={15} />
                          <span className="hp-page-title">
                            {p.title.trim() || "Yeni Sayfa"}
                          </span>
                        </button>
                        <button
                          className="goal-popup-del"
                          aria-label="Sayfayı sil"
                          onClick={() => removePage(p.id)}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                    {pages.length < MAX_PAGES ? (
                      <button
                        className="hp-page-add"
                        onClick={addPage}
                        disabled={busy}
                      >
                        + Sayfa Ekle
                      </button>
                    ) : null}
                  </div>
                </section>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
