# Bilal Connect — Product Scope

## Release principle
The existing production site and existing Firebase/OneSignal projects remain untouched until the replacement passes the release gates. Build and validate on the isolated `fresh-start` branch. Keep a recoverable production backup and rollback path.

## Identity and integrations
- Firebase project: existing `bilal-connect` project; do not create a replacement project.
- Existing Android application/package: `com.bilalconnect.app`; retain its registration.
- OneSignal: retain the existing app, App ID, sender relationship, web origin, and notification identity.
- Admin account: `bilalchaudhery7@gmail.com`.
- Gmail-only Google authentication; enforce verified email and role authorization server-side/rules-side.
- Never put OneSignal REST credentials, service-account private keys, or other server secrets in client code.
- A Firebase Web App registration/config is required for browser Firebase SDK initialization; Android appId is not a Web App appId.

## User-facing feature requirements

### Accounts and profiles
- Google/Gmail sign-in and sign-out; account/profile creation and edit.
- Profile photo, display name, bio/about, email identity, privacy preferences.
- Online/last-seen visibility, read receipts, profile visibility controls.
- Block, unblock, report, contact discovery by Gmail, account/session management.

### Personal chat
- One-to-one conversations; text, emoji, reactions, stickers/GIF integration.
- Reply, edit, delete-for-me, delete-for-everyone (policy/time-bound), forward, copy.
- Voice notes, image/video/document/file attachments, upload progress and retry.
- Typing indicators, delivery/read state, pinned/starred messages.
- Chat search, archive, mute, clear/export history, disappearing-message options.
- Robust empty, loading, offline, retry, and error states.

### Groups and communities
- Create/edit groups, group photo/description, invite/add/remove members.
- Owner/admin/moderator roles and permissions; join links/invites.
- Group messages, replies, reactions, media, pinned announcements, member controls.
- Communities containing groups; community announcements and moderation.

### Status / updates
- Text, photo, and video status; expiry after 24 hours.
- Audience/privacy controls, viewers list, view timestamps, replies/reactions.
- Delete own status; report inappropriate status; admin moderation.

### Calls
- One-to-one audio/video calling, incoming/outgoing call states.
- Mute, speaker, camera on/off, camera switch, call duration and call history.
- Group calling only after signaling, TURN/STUN, permissions, and real-device tests pass.
- WebRTC calls require reliable signaling and network traversal; never present a decorative call button as a working call.

### Notifications
- Preserve existing OneSignal app and push identity.
- Notification preferences, in-app notification center, deep links to relevant chat/status.
- Avoid duplicate sends; notification delivery must be authorized server-side.
- Respect browser/OS permission prompts; never claim they can be bypassed.

### Settings and accessibility
- Light/dark theme, notification/privacy controls, storage and media settings.
- Responsive layouts, keyboard support, accessible labels, reduced-motion support.
- Offline-aware experience and clear connection state.

### Admin console
- Admin-only route and server/rules-enforced authorization.
- Overview/health metrics, user lookup, suspend/restore, reports and moderation queue.
- Group/community/channel moderation and role management.
- Announcement/notification tools with audit trail and rate limits.
- Maintenance mode, configuration, logs, backup/export, and safe destructive-action confirmations.
- Admin access must not be granted based only on a hidden UI button.

## Security and data rules
- Least-privilege Firestore/Storage rules; private data visible only to authorized participants/admins as appropriate.
- Validate all user-controlled fields, file types, sizes, ownership, and membership.
- Prevent role escalation and arbitrary member injection.
- Use server-side trusted operations for privileged actions and push delivery.
- Rate-limit abuse-prone actions and record auditable admin operations.
- Do not claim end-to-end encryption unless a reviewed cryptographic protocol and key lifecycle are implemented.

## Performance requirements
- Paginated chat history; never load an entire conversation at once.
- Realtime listeners only for visible/active views; unsubscribe on navigation/sign-out.
- Debounce search; avoid unbounded queries and duplicate subscriptions.
- Lazy-load routes and media; use thumbnails, image resizing, and upload limits.
- Avoid duplicate scripts, duplicate event handlers, and unnecessary DOM re-renders.
- Use Firestore indexes for actual query shapes and monitor reads/writes.
- Handle offline, reconnect, transient errors, and bounded retries with backoff.
- Measure mobile startup, memory, long tasks, network usage, and list rendering.

## Delivery sequence
1. Audit current branch, integrations, and existing production deployment; preserve rollback.
2. Implement design system, app shell, auth, profile, navigation, and data layer.
3. Implement chat and media; add groups/communities and status.
4. Implement notifications and admin controls.
5. Implement WebRTC calling and device-specific Capacitor integration.
6. Add automated tests, security-rule tests, accessibility and performance checks.
7. Test on real Android devices and browsers; verify OneSignal delivery.
8. Only after all release gates pass, deploy to the existing URL and build/sign the Android release artifact.
