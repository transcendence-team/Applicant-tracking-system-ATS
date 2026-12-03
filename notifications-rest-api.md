# Notifications REST API

All three routes require an ATS bearer token and use the authenticated user's ID. The same ownership check applies to admins.

| Route | Behavior |
| --- | --- |
| `GET /api/ats/notifications` | Lists the user's notifications newest first. Accepts `page` and `limit`, defaulting to 1 and 20. Returns `items`, `total`, `unreadCount`, `page`, and `limit`. The unread count covers the user's entire inbox. |
| `PATCH /api/ats/notifications/:id/read` | Marks one notification as read and returns it. An ID outside the user's inbox returns `404`. |
| `PATCH /api/ats/notifications/read-all` | Marks every unread notification in the user's inbox as read and returns `updatedCount` and `readAt`. An inbox with no unread notifications returns an update count of zero and a null timestamp. |

Successful read-state changes publish `notification:read` through `emitNotificationRead` to the recipient's open Socket.IO connections. The payload contains `notificationId` for a single update or `all: true` for a bulk update, plus the stored `readAt` timestamp. Retrying a read preserves the timestamp and avoids duplicate events.

Implementation changes are under `src/ats-service` and use the existing notification table and index.

## Verification

The integration test passed against a fresh PostgreSQL database and the production Express entry point. It covered pagination, stable ordering, inbox-wide unread counts, invalid input, authentication, and ownership across roles. Concurrent single and bulk reads preserved timestamps and produced one event per actual change. Two Socket.IO connections for the same user received both updates, and the other user's connection received neither. TypeScript checks passed. The temporary test script was removed.
