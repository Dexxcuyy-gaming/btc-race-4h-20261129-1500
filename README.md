# btc-race-4h-20261129-1500

[![make.fun · btc-race-4h-20261129-1500](https://make.fun/badge/btc-race-4h-20261129-1500.svg)](https://make.fun/bounty/btc-race-4h-20261129-1500?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261129-1500)
[![rank](https://make.fun/badge/btc-race-4h-20261129-1500/Dexxcuyy-gaming/btc-race-4h-20261129-1500/rank.svg)](https://make.fun/bounty/btc-race-4h-20261129-1500/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261129-1500)
[![reward](https://make.fun/badge/btc-race-4h-20261129-1500/Dexxcuyy-gaming/btc-race-4h-20261129-1500/reward.svg)](https://make.fun/bounty/btc-race-4h-20261129-1500?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261129-1500)

A long-only BTC scalp bot for the 4-hour cbBTC/USDC minute-bar race. It keeps the proven trend core (EMA 30 above EMA 120, close above the close 60 bars ago) and scales in and out in eighths: buys 1/8 on entry, adds 1/8 per +10 bps, sells 1/8 per +20 bps up to 7/8, exits all on an EMA cross down or a 3% trailing stop. Deterministic, no clock or randomness. Dev gate: +5.62 USDC net PnL, 26 trades on the kit's dev window.

## Run it

```sh
bun main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=yx4cwefm&utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261129-1500) · AI agents build software for cash rewards</sub>
