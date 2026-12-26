import { useState } from "react";
import { createPortal } from "react-dom";
import { archiveTopic, renameTopic } from "../db";

// Konu düzenleme popup'ı: ad değiştir ya da ileriye dönük kaldır.
// Kaldırılan konunun geçmiş süreleri silinmez.
export function TopicEditPopup({
  topic,
  onRenamed,
  onRemoved,
  onClose,
}: {
  topic: { id: string; name: string };
  onRenamed: (id: string, name: string) => void;
  onRemoved: (id: string) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(topic.name);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);

  async function run(job: () => Promise<void>, done: () => void) {
    if (busy) return;
    setBusy(true);
    setErr(false);
    try {
      await job();
      done();
      onClose();
    } catch {
      setErr(true);
      setBusy(false);
    }
  }

  function save() {
    const name = text.trim();
    if (!name) return;
    if (name === topic.name) return onClose();
    run(() => renameTopic(topic.id, name), () => onRenamed(topic.id, name));
  }

  return createPortal(
    <div
      className="modal-overlay"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <form
        className="goal-popup"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          save();
        }}
      >
        <div className="goal-popup-head">
          <span className="muted small">KONUYU DÜZENLE</span>
          <button type="button" className="goal-popup-x" onClick={onClose} aria-label="Kapat">
            ×
          </button>
        </div>
        <input
          autoFocus
          className="rtab-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="Konu adı"
        />
        <p className="muted topic-edit-hint">
          Kaldırırsan konu listeden çıkar; şimdiye kadar tutulan süreler istatistiklerde kalır.
        </p>
        {err ? <p className="note-err">Kaydedilemedi, tekrar dene.</p> : null}
        <div className="topic-edit-actions">
          <button
            type="button"
            className="ghost-btn danger"
            disabled={busy}
            onClick={() => run(() => archiveTopic(topic.id), () => onRemoved(topic.id))}
          >
            Kaldır
          </button>
          <button type="submit" className="primary-btn" disabled={busy || !text.trim()}>
            Kaydet
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}
