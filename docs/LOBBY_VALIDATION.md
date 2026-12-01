# Issue #8: fixed game modes and lobby controls

## Behavior

- Separate Base Game (5–10 players) and Expansion Game (7–10) entry points. Expansion always enables Lancelot and Lady of the Lake together.
- No target count selector. All lobbies hold up to ten players. The server selects roles and quest sizes using the actual population at start.
- Mode is immutable. All guests must be ready and all participants online; the host starts without readying up.
- Only the host may remove another player, and only in the lobby. Removal returns the client to the home screen with a notice. Shared invitations allow rejoining without a ban.
- Voluntary departure is acknowledged by the server before navigation. Host departure immediately promotes the first online player in seat order.
- A detected lobby host disconnection starts a server-owned 60-second grace period. Rejoining cancels it; expiration promotes the first online player. With no successor, the room remains until reconnection or normal expiry. Old deadlines cannot affect a new host or a later disconnection.
- Membership changes invalidate old lobby action windows. The existing server queue serializes start, join, leave and removal operations.

## Validation (2026-12-01)

Run from the repository root:

```sh
npm test --workspace server
npm run typecheck --workspace server
AVALON_API_ORIGIN=https://ci.invalid npm run build:weapp --workspace client
```

**Local results:** 105 tests passed, 0 failed; backend type checking and production WeChat build passed.

The lobby integration suite uses real local WebSocket clients. It covers every legal mode/player-count combination, invalid counts, immutable modes, readiness/online checks, removal and rejoining, host transfer, capacity races, and start versus join/leave/removal. An additional test creates a room with an old requested count of ten and starts with five/seven actual players, verifying that actual population governs the game.

Controlled-clock tests check 59,999 ms versus 60,000 ms, reconnection followed by another disconnection, stale deadlines, and no online successor. Existing security tests continue to assert unchanged full room state on rejected messages.

## Manual WeChat acceptance checklist

- Open each mode, share an invitation, finish profile setup, and confirm the invited room opens.
- With 5/7 participants, ready all guests and start without filling ten seats.
- Remove a guest; verify the home-screen notice and invitation rejoin.
- Disconnect the host; verify countdown, reconnection before expiry and transfer after expiry.
- Confirm controls remain usable on small screens and with ten participants.

These device/UI checks have not been performed automatically. The grace period starts when the server detects a WebSocket close; half-open network detection is not added here. Active-game abort/reconnect behavior remains a separate issue. No new dependencies or fantasy-UI assets are included.
