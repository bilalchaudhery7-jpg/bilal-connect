# Bilal Connect Release Gates

Production must not be replaced until every applicable gate is evidenced as passed.

## Integration
- [ ] Firebase Web App config from the existing project is correctly registered and used.
- [ ] Google provider, authorized domains, Gmail-only checks, and email verification are tested.
- [ ] Existing OneSignal app ID, web worker path/scope, origin, and user identity mapping are verified.
- [ ] Push notifications tested on supported browsers and real Android devices; permission state documented.
- [ ] No private keys or server credentials in repository/client bundle.

## Core functionality
- [ ] Sign-up/sign-in/sign-out and returning-user login.
- [ ] Profile create/edit/privacy and Gmail contact lookup.
- [ ] One-to-one text messaging, delivery/read states, reply/edit/delete/forward.
- [ ] Image/video/document/voice-note upload and download.
- [ ] Group creation, membership, roles, and group messaging.
- [ ] Status creation, expiry, audience controls, views, replies, and moderation.
- [ ] Audio/video calls, permissions, reconnect, call end, and call history on real devices.
- [ ] Notification center, push deep links, preferences, and duplicate-send prevention.
- [ ] Admin authorization and all admin actions tested against rules/server enforcement.

## Security
- [ ] Firestore and Storage rules tests for unauthenticated, ordinary user, group member, non-member, and admin.
- [ ] No user can self-assign admin/moderator or change another user's profile.
- [ ] Private chats and media inaccessible to non-members.
- [ ] Abuse controls, file validation, and rate limits verified.
- [ ] Destructive admin actions require confirmation and are auditable.

## Reliability and performance
- [ ] No console errors or unhandled promise rejections in core journeys.
- [ ] No listener leaks after repeated navigation, sign-out, or chat switching.
- [ ] Paginated queries and indexes verified.
- [ ] Low-memory Android and slow/unstable network tests pass.
- [ ] Offline/reconnect and bounded retry behavior pass.
- [ ] Accessibility and responsive layout checks pass.

## Release and rollback
- [ ] Production backup/tag recorded before deployment.
- [ ] Web build and automated tests pass.
- [ ] Real-device smoke test passes on the production-like build.
- [ ] Android APK installs, opens, signs in, receives notifications, and completes core flows.
- [ ] Deployment uses the existing URL and a documented rollback commit.
- [ ] Production is switched only after owner approval of the tested release.
