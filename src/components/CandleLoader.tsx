"use client";

/**
 * CandleLoader — displayed during the "summoning" state.
 * Three candles flicker while "Summoning the spirits..." text pulses.
 */

export default function CandleLoader() {
  return (
    <div
      className="flex flex-col items-center justify-center gap-8 py-16"
      role="status"
      aria-label="Summoning in progress…"
    >
      {/* Three candles */}
      <div className="flex items-end gap-10">
        {[0, 1, 2].map((i) => (
          <Candle key={i} delay={i * 0.6} height={i === 1 ? 64 : 48} />
        ))}
      </div>

      {/* Text */}
      <p
        className="text-amber-400 text-lg tracking-widest uppercase font-serif animate-candle-flicker"
        style={{ animationDelay: "0.3s" }}
      >
        Summoning the spirits&hellip;
      </p>

      {/* Mist swirl */}
      <div className="relative w-48 h-6 overflow-hidden">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="absolute rounded-full bg-slate-500/20 blur-md animate-mist-drift"
            style={{
              width: `${60 + i * 20}px`,
              height: "12px",
              left: `${i * 24}px`,
              top: `${i * 2}px`,
              animationDelay: `${i * 2}s`,
            }}
          />
        ))}
      </div>
    </div>
  );
}

function Candle({ delay, height }: { delay: number; height: number }) {
  return (
    <div className="flex flex-col items-center gap-0" style={{ animationDelay: `${delay}s` }}>
      {/* Flame */}
      <div
        className="animate-flame-dance"
        style={{ animationDelay: `${delay}s` }}
      >
        {/* Outer glow */}
        <div
          className="rounded-full bg-amber-300/20 blur-sm"
          style={{ width: "16px", height: "20px", marginBottom: "-8px" }}
        />
        {/* Inner flame */}
        <div
          className="relative mx-auto"
          style={{ width: "8px", height: "16px" }}
        >
          {/* Blue base */}
          <div
            className="absolute bottom-0 left-1/2 -translate-x-1/2 rounded-full bg-blue-300"
            style={{ width: "4px", height: "6px" }}
          />
          {/* Orange body */}
          <div
            className="absolute bottom-1 left-1/2 -translate-x-1/2 rounded-t-full bg-amber-400"
            style={{ width: "7px", height: "12px", clipPath: "ellipse(50% 100% at 50% 100%)" }}
          />
          {/* Yellow tip */}
          <div
            className="absolute top-0 left-1/2 -translate-x-1/2 rounded-full bg-yellow-200"
            style={{ width: "3px", height: "5px" }}
          />
        </div>
      </div>

      {/* Wax body */}
      <div
        className="animate-candle-flicker rounded-sm bg-gradient-to-b from-stone-100 to-stone-200 shadow-inner"
        style={{
          width: "16px",
          height: `${height}px`,
          animationDelay: `${delay}s`,
          boxShadow: "inset -2px 0 4px rgba(0,0,0,0.2), 0 0 8px rgba(245,158,11,0.3)",
        }}
      />

      {/* Base drip */}
      <div
        className="rounded-b-sm bg-stone-300"
        style={{ width: "20px", height: "4px" }}
      />

      {/* Candle holder */}
      <div
        className="rounded bg-stone-700"
        style={{ width: "24px", height: "6px" }}
      />
    </div>
  );
}
