# Dune UI review v2 — critique + Surpay rebuild (22 Dec 2026)

Direction: Jake approved rebuilding per the design critique, then sent Surpay
inspo (IMG_3006): "something professional. i still fw the sky tho". Reconciled:
sky stays as brand foundation but calm/professional — muted blue gradient,
fine grain, rounded frame, translucent pill nav, white restrained headline,
envelope product cards. Critique governs everything else.

## Design system tokens
- Colour: ivory #F7F5F0, ink #15171B, sky #78AEE0, mist #E5E9EE, action
  #397FC6, success #27845B, warning #9A6B12, error #B3261E. Hero sky gradient
  #46688A → #527BA3 → #A9C4DE → ivory (deepened past Surpay's wash so white
  body text passes contrast: white on #527BA3 = 4.45:1, on #46688A ≈ 5.6:1).
- Type: Inter only, self-hosted 400–800. Display 500–600, sentence case, no
  shouting uppercase headlines. Body 16–17.5px, nothing essential under 14px.
- Radius: pill = CTA/nav, 16 = cards, 12 = controls/inputs, 8 = chips.
- Spacing: 8px scale. Borders over shadows; one soft shadow token.
- Buttons: primary ink pill / white pill on hero, secondary bordered, ghost.
  Focus-visible ring, disabled, busy spinner + plain status text.

## Per page
- Home: badge pill, calm white headline "Insurance that doesn't ask you to
  tell.", subline, white + outline CTAs, live pool note, envelope with three
  product rows (quote priced / policy active / pool solvent — amounts shown
  as •••• because they are encrypted, solvency row uses live contract state).
  Below: ivory trust sections — why privacy, covered/not-covered plainly,
  pool status component, when a wallet is actually needed.
- App dashboard: pool status + next-step, shortcut rows, wallet explainer.
- Get cover: guided wizard, Step 1–6 of 6 + progress bar, 640px column,
  question + explanation + grouped radio answers (selected = border + tint +
  check, not colour alone), Continue gating, cover step, then Review
  (premium, term, covers/doesn't cover, five wallet steps explained) →
  purchase → confirmation. Rejection/disconnect copy designed.
- My policy / Claim: neutral structured record cards, labelled inputs,
  holder-only decrypt, jury state, honest mock notes.
- Pool: dark data surface, solvency answer centrepiece, real fields only
  (solvency, counts, last proof, read time). Reserves/exposure are encrypted
  by design and the page says so instead of inventing numbers.
- How it works: numbered rows, who-decrypts-what rows, honest limits.
- Nav: logo left, primary centre, wallet right in translucent pill bar;
  inner pages switch to ink-on-frosted for contrast; mobile bottom nav
  (Home/Get cover/Policy/Pool/More sheet with Claim/How/About). Naming:
  "Get cover" everywhere.

## Removed
Fennec/dog, beach umbrella, tropical island, coins, keychain, sticker,
ticket, butterfly, star, collage animation, parallax, Archivo shouting,
sky-photo background, boxed cream column. No gradient text, no orbit circles.

## Data honesty fixes found during rebuild
- Counts were displaying next IDs as totals (2 policies). Contract next IDs
  are 2/2/2, so real totals are 1 policy, 1 quote, 1 claim. Fixed to next−1.
- Pool error state is now deliberate: "Pool data temporarily unavailable" +
  what it does/doesn't affect + retry. Loading state labelled, no squares.
- Live read verified from shell 22 Dec: solvencyKnown=true, solvent=true,
  last proof 22 Dec 2026 12:42 UTC. Headless screenshots show the error state
  because the sandbox proxy blocks BSC RPC from the browser — same code path,
  and it proves the error state renders as designed. Jake still has not seen
  a screenshot with live numbers in the UI; that needs deploy or his browser.

## Verification
- Production build passes. Main chunk 462 kB (ethers + FHE lazy chunks) —
  still heavy, unchanged by this rebuild.
- Screenshots: screenshots/pages-v2/, all 7 pages desktop 1440 + mobile 390,
  plus cover selected-state and cover-amount steps.
- Click test: 159 clicks, 0 failures, 0 page errors, both widths. Cover
  wizard driven through all 6 steps both widths. Connect-wallet buttons
  skipped in headless (no injected wallet) — wallet flows remain
  browser-unproven with a real wallet, as before.
- Contrast spot-checks: ink/ivory 16.5, muted/white 7.5, faint/white 4.9,
  action-dark/white 6.0, success/white 4.6, error 5.9, pool lede/dark 9.6,
  white/hero-sky 4.45–5.6. Touch targets ≥44px after fixing hero retry link.

## Brutal verdict vs critique
P0 done: identity metaphors removed, type system, nav hierarchy, quote
journey with progress/review, pool as data, error/loading states, wallet UX
copy, mobile independent layout, consistent naming.
P1 done: palette/radius/spacing tokens, sky disciplined (brand hero + light
wash inner + dark pool), accessibility pass.
Remaining weaknesses, not hidden:
1. Hero sky is deeper than Surpay's pale wash — contrast forced it. It reads
   professional, slightly more corporate-blue than dreamy. Jake's call.
2. Envelope is CSS-drawn; flaps are subtle to the point of near-invisible on
   mobile. It reads as stacked product cards, which is fine, but it is not
   yet a distinctive brand object.
3. Logo mark is a generic crescent. Needs a real mark eventually.
4. Quote/buy/claim browser flows still unproven end-to-end with a real
   wallet; RainbowKit dormant until Jake creates the Reown project ID;
   attestor endpoint needs ATTESTOR_PRIVATE_KEY on deploy.
5. Dashboard still leads with pool before the user's own policy (encrypted
   cover needs wallet decrypt) — honest, but returning users see pool first.
6. No deploy, no GitHub push — blockers unchanged: Reown ID, Vercel +
   attestor env, first real wallet run.

## v3 — sky collage redesign (22 Dec 2026, Jake's brief 23:44 WAT)

Direction: UglyCash + humble + the liked homepage as anchor. Surpay/ivory v2 superseded.
Every page now: bright sky (sky-v2, tint varied per route — pool deepest), floating animated
3D collage at edges, Archivo 900 uppercase headlines, black pill CTAs, white paper cards,
humble-style pill header + white mobile bottom pill nav. No gradient text, no orbit circles.

Assets used (existing, judged): policy card, CONFIDENTIAL keychain, QUOTE WITHOUT TELLING
sticker, banknote butterfly, COVERED star, CLAIM PAID ticket, yellow umbrella, gold coins,
oasis, umbrella coin. Dropped: envelope (white halo), fennec (stock-3D), gradient umbrella,
orbit avatars. No new generation needed — set is consistent and text-clean.

Per page: Home = restored collage hero (YOUR INSURER WON'T DO THIS / QUOTE WITHOUT TELLING)
+ cream trust sections with asset cards + real pool status. Dashboard = card/keychain/butterfly
collage, pool status + shortcut cards with assets. Get cover = sticker + umbrella, wizard kept
(progress, selected = black fill + lime check), cover amount huge. Policy = card + star, black
tilted record card. Pool = oasis + coins + coin, white headline on deep sky, real fields only,
reserves/exposure stated encrypted. Claim = ticket + star. How = keychain/sticker, numbered
step cards each with asset, who-decrypts-what + honest limits kept.

Verified: production build passes; screenshots all 7 pages desktop 1440 + mobile 390 in
frontend/screenshots/pages-v3/ (incl. cover-selected + cover-amount); click-test 153 clicks,
0 failures, 0 page errors; wizard driven to Step 6 both widths; animations bob/swing/flutter
with reduced-motion off-switch.

Brutal weaknesses: (1) Screenshots still show "Pool data temporarily unavailable" — sandbox
proxy blocks BSC RPC from headless browser; live reads verified from shell before, Jake has
not seen live numbers in UI until deploy/his browser. (2) Mobile collage star sits behind
headline first letters on Claim/Policy — readable, intentional layering, but busiest spot.
(3) Quote/buy/claim still unproven in real browser wallet; attestor env + Reown ID pending
Jake. (4) Card asset has small confetti doodles; oasis reads slightly miniature-island.
(5) Main chunk still large (ethers + FHE wasm lazy chunks).
