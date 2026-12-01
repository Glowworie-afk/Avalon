# Issue #7 — Security validation

Verified locally on 2026-11-30. No new dependencies.

## Changes

- Mock login requires explicit `NODE_ENV=development` or `test`. Debug actions also require mock login; production client builds hide mock-login and debug controls.
- Production (including an unspecified environment) rejects missing, blank, known placeholder or shorter-than-32-character `JWT_SECRET` values. Use a securely generated random secret. `TOKEN_TTL` must be a positive integer in seconds.
- Login rejects malformed codes and invalid WeChat identities. WeChat query parameters are encoded independently.
- WebSocket messages require a known event, object payload and correctly typed fields. Boolean strings/numbers are rejected rather than coerced. Binary messages are rejected; frames over 16 KiB close with code 1009.
- Room actions include `context: { roomId, actionId }` from the displayed room. The server rotates the action ID when the phase, round, proposal, configuration or game changes. Stale actions are rejected before mutations. Duplicate votes and quest submissions remain rejected by the game engine.
- One identity can belong to only one room. A newer authenticated connection replaces the previous connection (4002); the old connection's close callback cannot mark the replacement offline.
- Membership, host/leader/role permissions, targets and phase are checked server-side. Good players submitting failure cards receive an error without changing state.
- Room mutations run through a short single-process queue to prevent concurrent join/start/disconnect races.

Client and server must be updated together: older clients without action context cannot send room actions. Existing local `.env` files need `NODE_ENV=development` for mock login; copying the updated example includes it. Real WeChat credentials are still required when mock login is disabled.

## Verification

Run from the repository root:

```sh
npm test --workspace server
npm run typecheck --workspace server
AVALON_API_ORIGIN=https://ci.invalid npm run build:weapp --workspace client
```

Results: **81 tests passed, 0 failed**; backend type checking and production WeChat build passed.

`security-config.test.ts` exercises unsafe production settings and development-only flags. `security-ws.test.ts` starts a real local HTTP/WebSocket server and sends malformed, unauthorized, stale and duplicate messages. Rejection helpers compare the complete server room snapshot before and after each request, not only the returned error. Tests cover cross-room membership, session replacement, debug restrictions and oversized frames. Existing HTTP/token, private-role, voting, quest and Lady of the Lake integration tests also pass. HTTP tests additionally reject malformed login codes and upstream identities.

Game-flow tests now wait for each client's phase update before submitting an action, matching the new protocol instead of sending from an outdated screen.

## Limits

This is automated local validation, not a penetration test or a live WeChat/device acceptance test. GitHub CI was not run for this unpushed change. The backend still uses single-process in-memory storage; rate limiting, distributed storage and the separate reconnect/abort feature are outside this issue.
