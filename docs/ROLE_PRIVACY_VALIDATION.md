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
