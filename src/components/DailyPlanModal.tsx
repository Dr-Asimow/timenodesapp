import { useEffect, useRef, useState } from "react";
import type { Habit, Reminder, TimeBall, TodoItem } from "../types";
import type { TodoExtra } from "../db";
import { saveDailyPlan } from "../db";
import { newId } from "../storage";
import {
  PLAN_MAX_MIN,
  PLAN_STEP_MIN,
  fmtPlanMin,
  planRewards,
  plannedMinutes,
} from "../plan";
import { HabitIcon } from "./HabitIcon";
import { IconBell } from "./Icons";
import { ReminderPopup, TodoPopup } from "./RightPanel";

const DAY_NAMES = [
  "Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi",
];

export function DailyPlanModal({
  userId,
  todayISO,
  displayName,
  habits,
  initialBalls,
  initialNote,
  todos,
  reminders,
  onSaveNote,
  onBallsChange,
  onToggleTodo,
  onAddTodo,
  onAddReminder,
  onClose,
}: {
  userId: string;
  todayISO: string;
  displayName: string;
  habits: Habit[];
  initialBalls: TimeBall[];
  initialNote: string;
  todos: TodoItem[];
  reminders: Reminder[];
  onSaveNote: (note: string) => void;
  // Toplar her değiştiğinde (sağ paneldeki plan özeti canlı kalsın)
  onBallsChange: (balls: TimeBall[]) => void;
  onToggleTodo: (id: string, done: boolean) => void;
  onAddTodo: (title: string, extra?: TodoExtra) => void;
  onAddReminder: (title: string, targetAt: string, description?: string) => void;
  onClose: () => void;
}) {
  const [balls, setBalls] = useState<TimeBall[]>(initialBalls);
  const [note, setNote] = useState(initialNote);
  const [popup, setPopup] = useState<"todo" | "reminder" | null>(null);

  // --- Otomatik kayıt (toplar + not), kapanırken bekleyeni hemen yaz ---
  const pendingBalls = useRef<TimeBall[] | null>(null);
  const pendingNote = useRef<string | null>(null);
  const saveRef = useRef(onSaveNote);
  saveRef.current = onSaveNote;
  const ballsChangeRef = useRef(onBallsChange);
  ballsChangeRef.current = onBallsChange;

  function flush() {
    if (pendingBalls.current) {
      saveDailyPlan(userId, todayISO, pendingBalls.current).catch((e) =>
        console.warn("Günlük plan kaydedilemedi:", e)
      );
      pendingBalls.current = null;
    }
    if (pendingNote.current !== null) {
      saveRef.current(pendingNote.current);
      pendingNote.current = null;
    }
  }
  const flushRef = useRef(flush);
  flushRef.current = flush;

  // İlk açılışta da yaz: satır oluşur → bugün tekrar otomatik açılmaz
  useEffect(() => {
    pendingBalls.current = balls;
    ballsChangeRef.current(balls);
    const t = setTimeout(() => flushRef.current(), 400);
    return () => clearTimeout(t);
  }, [balls]);

  useEffect(() => {
    if (note === initialNote && pendingNote.current === null) return;
    pendingNote.current = note;
    const t = setTimeout(() => flushRef.current(), 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note]);

  useEffect(() => () => flushRef.current(), []);

  // Etkinliğin planlanan süresini ayarla: etkinlik başına tek kayıt tutulur
  // (eski havuz topları ve aynı etkinliğin önceki kayıtları atılır).
  const setHabitMin = (habitId: string, min: number) =>
    setBalls((cur) => {
      const rest = cur.filter((x) => x.habitId !== null && x.habitId !== habitId);
      return min > 0 ? [...rest, { id: newId(), duration: min, habitId }] : rest;
    });

  // --- Türetilmiş değerler ---
  const totalMin = habits.reduce((s, h) => s + plannedMinutes(balls, h.id), 0);
  const { xp, coin } = planRewards(totalMin);

  const d = new Date(todayISO + "T00:00:00");
  const dateLabel = `${String(d.getDate()).padStart(2, "0")}.${String(
    d.getMonth() + 1
  ).padStart(2, "0")}.${d.getFullYear()}`;

  // Bugünün to-do'ları + hatırlatıcılar (önce bugünküler, sonra yaklaşanlar)
  const dayTodos = todos.filter((t) => t.day === todayISO && !t.habitId);
  const upcoming = reminders
    .filter((r) => toLocalISO(r.target_at) >= todayISO)
    .map((r) => ({ r, today: toLocalISO(r.target_at) === todayISO }))
    .sort((a, b) => Number(b.today) - Number(a.today));

  return (
    <div className="modal-overlay dp-overlay">
      <div className="modal dp-modal" role="dialog" aria-label="Günlük planlama">
        <button className="modal-x dp-x" onClick={onClose} aria-label="Kapat">×</button>

        <div className="dp-col">
          <div className="dp-date">
            <div className="dp-date-main">{dateLabel}</div>
            <div className="dp-date-day">{DAY_NAMES[d.getDay()]}</div>
          </div>

          {/* Etkinlikler: süre slider'ı (5 dk adım, en fazla 10 saat) */}
          <h3 className="dp-h">Bugün ne yapıyorsun?</h3>
          <ul className="dp-habits">
            {habits.map((h) => {
              const min = plannedMinutes(balls, h.id);
              return (
                <li key={h.id} className="dp-habit">
                  <span className="dp-habit-name">
                    {h.icon ? (
                      <HabitIcon name={h.icon} className="dp-habit-ic" />
                    ) : (
                      <span className="dp-habit-dot" />
                    )}
                    <span className="dp-habit-label">{h.name}</span>
                  </span>
                  <input
                    type="range"
                    className="dp-range"
                    min={0}
                    max={PLAN_MAX_MIN}
                    step={PLAN_STEP_MIN}
                    value={min}
                    onChange={(e) => setHabitMin(h.id, Number(e.target.value))}
                    style={{ ["--p" as string]: `${(min / PLAN_MAX_MIN) * 100}%` }}
                    aria-label={`${h.name} için planlanan süre`}
                  />
                  <span className="dp-habit-min">{min ? fmtPlanMin(min) : ""}</span>
                </li>
              );
            })}
          </ul>

          <div className="dp-totals">
            <span>Odak {fmtPlanMin(totalMin)}</span>
            <span>XP: {xp}</span>
            <span>Coin: {coin}</span>
          </div>
        </div>

        <div className="dp-col">
          <h2 className="dp-welcome">
            Hoş geldin <span className="dp-accent">{displayName}</span>
          </h2>

          <h3 className="dp-h">Not</h3>
          <textarea
            className="dp-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Bugün için kısa bir not…"
            rows={4}
          />

          <h3 className="dp-h">Yapılacaklar ve Planlar</h3>
          <div className="dp-todos">
            <ul className="dp-todo-list">
              {dayTodos.map((t) => (
                <li key={t.id} className={`dp-todo${t.done ? " done" : ""}`}>
                  <input
                    type="checkbox"
                    className="todo-card-check"
                    checked={t.done}
                    onChange={(e) => onToggleTodo(t.id, e.target.checked)}
                  />
                  <span>{t.title}</span>
                </li>
              ))}
              {upcoming.map(({ r, today }) => (
                <li key={r.id} className="dp-todo">
                  <span className="dp-todo-bell"><IconBell size={14} /></span>
                  <span>{r.title}</span>
                  <span className="dp-todo-when muted small">
                    {fmtReminderTime(r.target_at, today)}
                  </span>
                </li>
              ))}
            </ul>
            <div className="dp-todo-actions">
              <button className="dp-action" onClick={() => setPopup("todo")}>
                <span className="dp-action-ic">+</span>
                Yapılacak ekle
              </button>
              <button className="dp-action" onClick={() => setPopup("reminder")}>
                <span className="dp-action-ic"><IconBell size={14} /></span>
                Hatırlatıcı ekle
              </button>
            </div>
          </div>

          <button className="primary-btn dp-start" onClick={onClose}>
            Güne Başla
          </button>
        </div>

      </div>

      {popup === "todo" ? (
        <TodoPopup
          onAdd={(title, extra) => {
            onAddTodo(title, extra);
            setPopup(null);
          }}
          onClose={() => setPopup(null)}
        />
      ) : popup === "reminder" ? (
        <ReminderPopup
          initialDate={todayISO}
          onAdd={(title, targetAt, desc) => {
            onAddReminder(title, targetAt, desc);
            setPopup(null);
          }}
          onClose={() => setPopup(null)}
        />
      ) : null}
    </div>
  );
}

function toLocalISO(ts: string): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

// Bugünkü hatırlatıcı → "14:30", sonraki günler → "25.09 14:30"
function fmtReminderTime(ts: string, today: boolean): string {
  const d = new Date(ts);
  const hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  if (today) return hm;
  return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")} ${hm}`;
}

// Tablonun altındaki salt-okunur plan kartı: yalnız süre verilmiş etkinlikler
export function PlanSummary({
  habits,
  balls,
  onOpen,
}: {
  habits: Habit[];
  balls: TimeBall[];
  onOpen: () => void;
}) {
  const rows = habits
    .map((h) => ({ h, min: plannedMinutes(balls, h.id) }))
    .filter((r) => r.min > 0);
  const totalMin = rows.reduce((s, r) => s + r.min, 0);
  return (
    <div className="day-detail plan-summary">
      <div className="day-detail-head">
        <span>Bugünün Planı</span>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          {totalMin ? (
            <span className="day-detail-total">Odak {fmtPlanMin(totalMin)}</span>
          ) : null}
          <button className="notebook-btn-sm" onClick={onOpen}>
            {rows.length ? "Düzenle" : "Planla"}
          </button>
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="plan-summary-empty muted small">Bugün için henüz plan yapılmadı.</p>
      ) : (
        <ul className="plan-summary-list">
          {rows.map(({ h, min }) => (
            <li key={h.id} className="dp-habit">
              <span className="dp-habit-name">
                {h.icon ? (
                  <HabitIcon name={h.icon} className="dp-habit-ic" />
                ) : (
                  <span className="dp-habit-dot" />
                )}
                <span className="dp-habit-label">{h.name}</span>
              </span>
              <span className="dp-bar">
                <span style={{ width: `${(min / PLAN_MAX_MIN) * 100}%` }} />
              </span>
              <span className="dp-habit-min">{fmtPlanMin(min)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
