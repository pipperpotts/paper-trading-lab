# 0002 How the like-for-like Claude test is run and read

Date: 19 Dec 2026. Status: accepted. Written before any result on this period was seen.

## Context

In the first Claude run, Claude passed on 253 of 255 reviews, because the prompt let it. The random reviewer can't pass. So the run said nothing about whether Claude's suggestions are any good. Its final-test period has now been looked at, and three coins are too few: beating typical luck on all three happens by chance one time in eight.

## Decision

1. **Same rule for both.** Claude must suggest one change every week (`--must-suggest`), limited to the same six settings as the random reviewer.
2. **Unseen period.** 180 days ending 21 June 2026, the day before the first run's data starts. The last 30% is the final test.
3. **Ten coins, five Claude runs each, 200 random runs each.** BTC, ETH, SOL, BNB, XRP, ADA, DOGE, AVAX, LINK, LTC. Haiku 5.5.
4. **The score.** On each coin, does Claude's middle run beat the middle random run?
   - 9 or 10 of 10: better than luck (chance of this by luck is about 1 in 100).
   - 0 or 1 of 10: worse than luck.
   - 2 to 8: can't tell it from luck.
5. **One shot.** The result stands whatever it is. No changing the prompt, coins or period and quoting the better run.

## Limits

Coins tend to move together, so ten coins are worth fewer than ten independent tests, and the 1 in 100 is flattering. One period and one simple strategy can't show that Claude can or can't trade in general. A win would justify repeating the test on another period, not trusting it with money.

## Result (added after the run, 19 Dec 2026)

Claude won 7 of 10, so **it can't be told from luck**. Luck alone gets 7 or more about 17% of the time. Run once, 850 reviews, $0.56, no failed replies. Claude's middle run still lost money on 6 of the 10 coins. The rule above was committed (33bee9f) before the run.

Noticed afterwards, so not part of the test: the judge kept 27% of Claude's suggestions (227 of 850) and 21% of the random ones (7,071 of 34,000).
