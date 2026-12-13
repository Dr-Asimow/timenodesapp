import { useEffect, useState } from "react";
import type { ActiveTimer } from "../types";
import { workMinutes } from "../timer";
import { IconCoin } from "./Icons";
import { playCoin } from "../alarm";

const PENDING_CAP = 500; // 0026_coins.sql ile aynı sınır

// Sol üst coin göstergesi + "+N" hasat butonu.
// Bekleyen = DB'deki bekleyen coin + henüz kaydedilmemiş sayaç dakikaları (canlı).
// Hasat yalnız kaydedilmiş kısmı aktarır; sayaç bitince kalan da bekleyene düşer.
export function CoinHud({
  coins,
  pending,
  timers,
  onHarvest,
}: {
  coins: number;
  pending: number;
  timers: ActiveTimer[];
  onHarvest: () => void;
}) {
  // Çalışan sayaç varken canlı sayıyı tazelemek için hafif tik
  const [, setTick] = useState(0);
  useEffect(() => {
    if (timers.length === 0) return;
    const id = setInterval(() => setTick((n) => n + 1), 15_000);
    return () => clearInterval(id);
  }, [timers.length]);

  const live = timers.reduce((a, t) => a + workMinutes(t), 0);
  const shown = Math.min(PENDING_CAP, pending + live);
  const full = shown >= PENDING_CAP;

  return (
    <div className="snav-coin-wrap">
      <div className="snav-coin" title="Time coin">
        <span className="coin-ic"><IconCoin size={14} /></span>
        <span className="coin-val">{coins}</span>
      </div>
      {shown > 0 ? (
        <button
          className={`coin-harvest${full ? " full" : ""}${pending > 0 ? "" : " waiting"}`}
          onClick={
            pending > 0
              ? () => {
                  playCoin();
                  onHarvest();
                }
              : undefined
          }
          title={
            pending > 0
              ? full
                ? "Bekleyen coin doldu (500) — topla!"
                : "Coinleri topla"
              : "Sayaç bitince toplanabilir"
          }
        >
          +{shown}
        </button>
      ) : null}
    </div>
  );
}
