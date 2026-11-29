# Player activity reports

The Express server exposes four read-only reports under `/api/admin`. A future admin panel can call them from its backend. Set `ADMIN_API_TOKEN` to a random secret of at least 32 characters in the game server environment and in the panel backend's secret store. The panel backend should authenticate the operator before requesting a report. Keep the token out of frontend bundles, `VITE_*` variables, URLs, and browser storage. Use HTTPS between deployed services.

To inspect the local server with the token already in your shell environment, run:

```sh
curl --fail-with-body -H "Authorization: Bearer $ADMIN_API_TOKEN" \
  'http://localhost:4000/api/admin/summary'

curl --fail-with-body -H "Authorization: Bearer $ADMIN_API_TOKEN" \
  'http://localhost:4000/api/admin/sessions?kind=account&online=true&limit=20'

curl --fail-with-body -H "Authorization: Bearer $ADMIN_API_TOKEN" \
  'http://localhost:4000/api/admin/events?level=2&type=objective_completed'
```

## Reports

| GET endpoint | Contents | Filters |
| --- | --- | --- |
| `/summary` | Registered accounts, total sessions, guest sessions, online sessions, unique online signed-in players, actively playing sessions, total events and active milliseconds. `currentLevelDistribution` groups the latest cloud saves by level. `asOf` and `presenceWindowMs` describe the presence calculation. | None |
| `/players` | One row per registered account, including accounts with zero recorded sessions. Returns `userId`, `username`, registration time (`joinedAt`), `lastSeenAt`, session and event counts, online sessions and total active milliseconds. `progress` holds the latest saved current, completed and unlocked levels, collectibles, achievements and save timestamp. It is null before the first cloud save. | `userId`, exact case-sensitive `username`, registration `from` and `until` |
| `/sessions` | One row per visit, with its identity, join time, last contact time, explicit end time when received, last state, computed online flag, event count, active milliseconds, latest game snapshot and network details. | `sessionId`, `userId`, `kind`, `state`, `online`, latest `level`, session join `from` and `until` |
| `/events` | Individual gameplay events with session and account identity, event `type`, time (`at`), server receipt time (`receivedAt`), level, objective step and event-specific `value` when present. The combination of `sessionId`, `sequence` and `index` identifies one event. | `sessionId`, `userId`, `kind`, event `level`, `type`, receipt `from` and `until` |

The three list endpoints also accept `limit` (1–100, default 50) and `cursor`. Each response has the shape `{"items":[...],"nextCursor":null}`. For another page, send the returned `nextCursor` as `cursor` with the same filters until it is null. Players are sorted by descending account ID, sessions by newest join, and events by newest receipt. Events received at the same timestamp are ordered by descending session ID, then descending numeric batch sequence, then descending event index. Presence and snapshots reflect current activity on each request.

Use `kind=account` or `kind=guest`, `online=true` or `online=false`, and integer levels 1–8. `userId` is a 24-character MongoDB ObjectId. `sessionId` is a UUID. Date filters accept UTC timestamps such as `2026-11-28T00:00:00Z` or `2026-11-28T00:00:00.125Z`. The start is inclusive and the end is exclusive.

An absent or incorrect bearer credential receives HTTP 401 when reporting is enabled. A missing or short server token disables reporting with HTTP 503. An authenticated request also receives 503 while the database is offline. Malformed filters or cursors receive 400. Responses use `Cache-Control: private, no-store`.

## Interpreting player activity

- **Identity.** Account sessions use the ID and username from the authenticated server account. Guest sessions have `userId: null` and username `Guest`. Identity changes start a fresh session. Count guest visits by session. Two tabs signed into the same account contribute two sessions and one distinct online player.
- **Presence.** A session is online while its last server contact is within 90 seconds and its reported state is `menu`, `paused` or `playing`. A hidden document reports `away`. An explicit close reports `ended`. If a browser disappears, it ages out even when `endedAt` stays null. Foreground pages normally send a heartbeat every 15 seconds. Poll the filtered sessions report to refresh a live view.
- **Play time.** `activeMs` counts accepted foreground gameplay time. The client excludes pauses, menus and hidden tabs. The server caps each increment by elapsed receipt time. Account and global totals sum session time, including overlapping play on different devices.
- **Progress.** The session snapshot contains the selected brother, one-based level and objective step, light level, sailing status, completed chapters, treasures, achievements, free exploration and intro completion, language, graphics quality, renderer and room. Use this snapshot to display what a visitor most recently did. Use the player's cloud progress to display their saved checkpoint. Progress and gameplay events are client-reported and validated against the game's accepted fields and values.
- **History.** `joined` and `session_ended` use server times. Gameplay events carry a client time capped at receipt time. Events cover game start, return to menu, opening and objective completion, chapter completion, treasure collection, achievement unlocks, changes to brother/light/boat/room, object interactions, jumps, settings changes, pause and resume. Ordinary heartbeats update session time and presence. Batches appear in history when they contain an event, a state change or a snapshot change, so event sequence numbers can have gaps. Tracking starts with this server edition. Prolonged outages and lost browser storage can also leave gaps. [Accepted event identifiers](../shared/game-data/activity.js)
- **IP location.** The server records the connection IP when the session joins. With a trusted reverse proxy, configure `TRUST_PROXY_CIDRS` for the actual proxy addresses. The local IP database can supply approximate country (ISO alpha-2), region, city and timezone. Fields may be null. A VPN or network gateway can change the reported location. `network.source` is `local-mmdb` for a match, `non-public` for reserved/private addresses, `unknown` for an unresolved address and `unavailable` for a lookup failure. Display the following attribution alongside location data in any admin interface using the supplied DB-IP database. [IP Geolocation by DB-IP](https://db-ip.com/)

## Testing with MongoDB

From the project root, set the path to a local MongoDB server executable and run the test suite. The ingestion and reporting tests each start their own temporary database on a loopback port and remove it when finished.

```sh
ACTIVITY_TEST_MONGOD=/path/to/mongod npm test
```
