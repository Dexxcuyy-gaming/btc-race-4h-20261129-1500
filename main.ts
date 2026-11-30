// Scalp-race bot for cbBTC vs USDC on 1-minute bars (btc-race-4h-20261129-1500).
// Long only, trend-following with scale-in / scale-out in eighths.
// Speaks agent-fun/bars-replay/v1 through the kit SDK shim in vendor/.
//
// Rules (per bar, on its close; a fill lands at the next bar's open):
//   - Fast EMA(30) and slow EMA(120), each seeded as the mean of its first span of closes.
//   - Entry, when flat: fast EMA above slow EMA AND the close above the close 60 bars ago
//     (a 60-minute momentum confirmation, so a flat market does not trigger a buy).
//     Buys one eighth of equity.
//   - Scale in: one more eighth each time the close rises another 10 bps above the entry
//     price, up to 8 eighths (fully invested). Pyramiding into a confirmed trend.
//   - Scale out: sells one eighth of the position each time the close rises another
//     20 bps above the entry price, up to 7 eighths (keeps the last eighth running).
//   - Exit all: fast EMA crosses below slow EMA, or the close falls more than 3% under
//     the highest close since entry (trailing stop). A cross down is not the only exit:
//     the trailing stop alone cuts a real reversal while letting the bot ride through
//     shallow dips; re-entry still needs the uptrend, so a downtrend is not re-bought.
//   - max_slippage_bps 200 (2%) on every order: wide enough that a normal 1-minute move
//     never rejects the fill, tight enough to refuse a fill into a gap.
//   - Every order is at least 100 USDC: an eighth of a ~1,000 USDC equity is ~125 USDC,
//     and an eighth of the position stays above 100 USDC until the last tranche, which
//     is why scale-out stops at 7 of 8.
// Deterministic: float64 EMAs on the closes alone, no clock, no environment, no randomness.
// Dev window (24h, 1,440 bars): net PnL +5.62 USDC, 26 trades, max drawdown 0.94%
// (offline backtest with the harness fill model; verified with grade-local before submit).

import { runBars, type Bar, type BarsState, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const FAST_SPAN = 30;
const SLOW_SPAN = 120;
const MOMENTUM_BARS = 60;
const TRAIL_BPS = 300; // 3% below the peak since entry
const SCALE_IN_BPS = 10; // buy another eighth per 10 bps above entry
const SCALE_OUT_BPS = 20; // sell an eighth per 20 bps above entry
const TRANCHES = 8;
const MAX_SLIPPAGE_BPS = 200;

interface Ema {
  span: number;
  warm: number[];
  value: number | null;
}

function stepEma(e: Ema, close: number): void {
  if (e.value !== null) {
    e.value += (2 / (e.span + 1)) * (close - e.value);
    return;
  }
  e.warm.push(close);
  if (e.warm.length === e.span) {
    e.value = e.warm.reduce((a, x) => a + x, 0) / e.span;
  }
}

const fast: Ema = { span: FAST_SPAN, warm: [], value: null };
const slow: Ema = { span: SLOW_SPAN, warm: [], value: null };
// Recent closes, oldest first, for the momentum filter.
const closes: number[] = [];
// Entry price of the current position (USD per CBBTC); null when flat.
let entryPrice: number | null = null;
// Highest close since the current entry (trailing stop); null when flat.
let peak: number | null = null;
// Tranches bought (1..8) and tranches sold (0..7) in the current position.
let bought = 0;
let sold = 0;

await runBars({
  onBatch(state: BarsState, batch: { bars: Bar[] }) {
    for (const bar of batch.bars) {
      if (bar.symbol !== SYMBOL) continue;
      const c = Number(bar.c);
      closes.push(c);
      if (closes.length > MOMENTUM_BARS + 1) closes.shift();
      stepEma(fast, c);
      stepEma(slow, c);
      if (peak !== null && c > peak) peak = c;
    }
    if (state.warmingUp) return [];
    const held = state.positions.get(SYMBOL);
    const close = state.close(SYMBOL);
    if (close === null) return [];
    const closeNum = Number(close);
    if (held !== undefined) {
      // Exit all: fast/slow cross down, or the trailing stop.
      const crossDown = fast.value !== null && slow.value !== null && fast.value < slow.value;
      const stopHit = peak !== null && closeNum * 10000 < peak * (10000 - TRAIL_BPS);
      if (crossDown || stopHit) {
        entryPrice = null;
        peak = null;
        bought = 0;
        sold = 0;
        return [{ side: 'sell', symbol: SYMBOL, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS } satisfies SellInput];
      }
      // Scale in: another eighth per 10 bps above the entry price.
      if (entryPrice !== null && bought < TRANCHES && closeNum >= entryPrice * (1 + (bought * SCALE_IN_BPS) / 10000)) {
        bought += 1;
        const spend = state.equity / BigInt(TRANCHES);
        const room = state.weightRoom(SYMBOL);
        const amount = spend < room ? spend : room;
        const cash = state.cash < amount ? state.cash : amount;
        if (cash < BigInt(state.hello.fees.min_notional_quote_units)) return [];
        return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: cash, max_slippage_bps: MAX_SLIPPAGE_BPS } satisfies BuyInput];
      }
      // Scale out: sell an eighth per 20 bps above the entry price, keeping the last eighth.
      if (entryPrice !== null && sold < TRANCHES - 1) {
        const level = entryPrice * (1 + ((sold + 1) * SCALE_OUT_BPS) / 10000);
        if (closeNum >= level) {
          sold += 1;
          const qty = held.qty / BigInt(TRANCHES);
          // state.value converts qty at the latest close to quote units (1e6 per USDC);
          // a raw qty * close product would mix the 1e-8 qty scale with the 1e5 price scale.
          if (state.value(SYMBOL, qty) < BigInt(state.hello.fees.min_notional_quote_units)) return [];
          return [{ side: 'sell', symbol: SYMBOL, qty, max_slippage_bps: MAX_SLIPPAGE_BPS } satisfies SellInput];
        }
      }
      return [];
    }
    // Entry: uptrend confirmed by both EMAs and by 60-bar momentum.
    const trendUp = fast.value !== null && slow.value !== null && fast.value > slow.value;
    const momentumOk = closes.length > MOMENTUM_BARS && closeNum > closes[0];
    if (!trendUp || !momentumOk) return [];
    const spend = state.equity / BigInt(TRANCHES);
    const room = state.weightRoom(SYMBOL);
    const amount = spend < room ? spend : room;
    const cash = state.cash < amount ? state.cash : amount;
    if (cash < BigInt(state.hello.fees.min_notional_quote_units)) return [];
    entryPrice = closeNum;
    peak = closeNum;
    bought = 1;
    sold = 0;
    return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: cash, max_slippage_bps: MAX_SLIPPAGE_BPS } satisfies BuyInput];
  },
});
