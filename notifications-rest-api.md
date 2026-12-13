# Notifications REST API

The current `dev` branch provides:

- `GET /api/ats/notifications` for a paginated inbox and its unread count.
- `PATCH /api/ats/notifications/:id/read` to mark one notification as read.
- `PATCH /api/ats/notifications/read-all` to mark all unread notifications as read.

The API scopes reads and updates to the signed-in user. It emits `notification:read` to that user's Socket.IO connections when read state changes.

The ATS integration suite passed listing, unread counts, ownership checks, repeat reads, bulk reads, and Socket.IO read-state delivery on this branch.
