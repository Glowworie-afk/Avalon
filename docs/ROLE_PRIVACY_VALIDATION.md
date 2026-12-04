# Issue #10: role dealing and private information

## Changes

- First identity presentation starts face down. A tap reveals the role and initial night information; players can close it and enter the game.
- The game board has explicit View Identity and Close controls, initially closed. Restored ROLE_INFO messages bypass the initial deal screen.
- Room entry resets local role/results state so a previous room cannot supply identity content to a new room.
- Night knowledge is derived from immutable dealt roles, not mutable allegiance. Merlin excludes Mordred but sees initial Evil Lancelot; Percival sees Merlin/Morgana without distinguishing them; Oberon and Evil Lancelot receive no fellow-Evil information. Other participating Evil roles see Evil Lancelot, excluding Oberon.
- A loyalty switch updates the player's current allegiance without changing initial knowledge. UI labels distinguish initial identity/knowledge from current allegiance.

No additional snapshot storage is needed: roles remain unchanged within a game, and each private view is freshly projected into independent arrays. Public projections still omit role, allegiance, night knowledge, quest cards and private inspection results. Normal end-of-game role revelation remains intentional.

## Automated verification — 2026-12-03

- **129 tests passed, 0 failed.** Backend type checking and production WeChat build passed.
- Exact role tables and initial ratios checked for Base Game 5–10 and Expansion Game 7–10.
- Every player's permitted private payload checked; loyalty changes preserve initial knowledge.
- Every participant reconnects through real local WebSockets without changing roles, seats or game state. Re-entry carries the restored marker.
- Public reconnect broadcasts checked for private fields; existing Lady inspection tests verify holder-only delivery.
- Actual React components rendered with native component/hook test boundaries: card backs omit secrets until the reveal click; the game board starts with its role panel closed and supports opening/closing it.
- New deals derive fresh knowledge, returned arrays cannot modify later views, and unknown identities cannot request a private view.

```sh
npm test --workspace server
npm run typecheck --workspace server
AVALON_API_ORIGIN=https://ci.invalid npm run build:weapp --workspace client
```

## Manual acceptance remaining

On WeChat devices: verify first reveal, identity controls, small-screen layout and reconnect into a running game without the deal screen. Native visual behavior has not been claimed as tested.

This issue covers dealing/privacy, not the full expansion turn sequence, random initial leader, or general reconnect/abort implementation. Existing follow-up issues retain those tasks. No new dependencies or background auto-hiding behavior were added.

## Approved artwork implementation — 2026-12-04

The first reveal and later identity view now share one card overlay on the live game board. The visual layer includes a castle background, two vertical player rails, compact quest markers, an eye-icon entry, parchment information cards, a sealed envelope and a 0.5-second reveal (disabled when reduced motion is requested). Returning to the game shows the existing reconnect toast.

The card has no internal scrolling. Optional action advice has been removed; illustration space is flexible while role, allegiance and private target information remain present. The icon-only back control remains anchored to the card's top edge and has an accessibility label. Neutral masked avatars are identical across roles and used only when the player has no uploaded avatar.

Merlin, Percival and Loyal Servant have illustrated portraits; remaining roles use a generic heraldic design. Artwork provenance and generation prompts are in `client/src/assets/identity/README.md`. Assets are local, compressed JPEG files; no network image dependency was introduced.

Visual browser acceptance could not be completed: automatic browser approval failed because its usage allowance was exhausted. This is not a verified pixel-perfect implementation. WeChat device checks should include 5/10-player rails, three or four private target cards, short screens, image crops, return controls and task actions. Backend privacy/role logic was not changed by the artwork work.

Latest artwork verification: **130 tests passed, 0 failed**; backend type checking and production WeChat build passed. Compiled output is approximately 1.25 MiB locally. Browser screenshots and real-device visual acceptance remain pending.
