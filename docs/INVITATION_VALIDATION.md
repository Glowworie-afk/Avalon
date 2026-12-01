# Issue #9: WeChat invitation and login

## Implemented flow

Share card → validate target room ID → validate/renew login → check nickname → optional nickname setup → join the same target room. There is no room-code input or spectator entry.

New players use the native `input type="nickname"` suggestion or enter a game nickname; avatars are optional. The app does not silently fetch WeChat nicknames. The normalized invitation stays in the URL through profile setup. Existing profiles skip setup.

Concurrent app/page login attempts share one operation. Expired credentials are renewed only after HTTP 401; other network/server errors are surfaced. Socket initialization waits for authenticated WELCOME, shares a pending connection and replaces connections using an older token.

When already in another lobby, the server returns a confirmation context. After confirmation, it rechecks the target's capacity/status and the old lobby's action window, then performs the switch in the existing mutation queue. A failed switch preserves old membership. Active-game participants cannot switch; returning members retain identity, role and seat.

Invalid invitations, missing/full/started rooms, cancelled switching and connection failures display an explicit error with Return Home. Hidden pages and unrelated room broadcasts cannot replace the invitation target.

## Local verification — 2026-12-01

- 116 tests passed, 0 failed.
- Backend type checking passed.
- Production WeChat build passed.
- Client tests execute the real auth/socket utilities with a stubbed Taro native boundary: concurrent login, expired/valid credentials, non-auth failures, authenticated handshake and token renewal.
- Invitation tests cover login/profile ordering, URL continuity, malformed links, confirmed/cancelled/stale switching, unavailable targets, active-game rejection and returning-member identity.
- HTTP tests use different WeChat codes returning the same mocked openid and verify profile continuity and optional avatar. Upstream code parameters remain independently encoded.

```sh
npm test --workspace server
npm run typecheck --workspace server
AVALON_API_ORIGIN=https://ci.invalid npm run build:weapp --workspace client
```

## Required real-device acceptance

1. Configure real WeChat credentials and HTTPS/WSS legal domains; open a shared card on a second device.
2. With no local token/profile, select a WeChat nickname (or type one), skip the avatar and confirm entry into the original room.
3. Repeat with a valid profile and expired application token.
4. Open another invitation while in a lobby: cancel, then confirm; verify host transfer and only one membership.
5. Exercise missing/full/started room errors and Return Home; reopen an active game's invitation as an existing member.
6. Confirm production builds have no mock-login or debug controls.

These real-device checks are not claimed as executed. No new dependencies, room-code join UI, automatic in-game switching, or general reconnect subsystem were added. This branch depends on Issue #8's fixed-mode and lobby controls.
