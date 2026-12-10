# RESPECT FANS — Architecture & Evolution Notes

## 1. Translation & Closed Captions Control (`ON/OFF`)
- **Browser Auto-Translate Lock**:
  - Default state in `/index.html` and `DEFAULT_SETTINGS` is `translationEnabled: false` (`<meta id="rf-google-translate-meta" name="google" content="notranslate" />`, `html[translate="no"]`, and `.notranslate`).
  - Users can toggle auto-translation **ON/OFF** from the Header quick toggle or **Settings**, persisted per-user in `users/{uid}/settings/preferences` and local storage.
- **Stream Captions (`CC`) Control**:
  - Default state is `captionsEnabled: false`.
  - Users can toggle **CC ON/OFF** from **Settings** and directly inside `SmartPlayer` controls (`hls.subtitleDisplay`, `hls.subtitleTrack = -1`, and native `video.textTracks` synchronization).
- **Admin Global Enforcement**:
  - `site_config/global` includes `enableTranslation` and `enableCaptions`, manageable in `AdminPanelView` (`modules` and `player` tabs) and enforced in `firestore.rules` + `firebase-blueprint.json`.
  - Turning either switch **OFF** in the Admin Panel locks the corresponding translation/captions behavior **OFF** across all visitors.

## 2. Security, Streaming & Reliability Hardening
- **Shared Backend Core (`/api/_lib/kickShared.ts`)**: Single canonical source for Kick upstream requests, Cloudflare Worker fallback chain, SSRF validation (`isAllowedHlsUrl`, `fetchAllowedHlsUpstream` with manual redirect validation), MIME/size checks (`2MB` playlist / `25MB` segment limits), security headers, and verified founder token checks (`verifyAdminBearerToken`) shared by both `server.ts` and `/api/*`.
- **Bounded Caches & Storage**: Express/Vercel caches enforce bounded sizes with TTL eviction; client hydrated avatar cache (`src/lib/kickApi.ts`) enforces 14-day TTL and a 250-entry cap.
- **Resource & Audio Lifecycle**: `SmartPlayer.tsx` closes `AudioContext` on unmount and defers `URL.revokeObjectURL` for snapshots/exports; `App.tsx` merges live hydrated streams seamlessly across Firestore roster updates and dispatches PWA-safe `serviceWorker.ready` notifications.
- **Non-Fatal Error Handling**: Replaced unhandled throwing `handleFirestoreError` calls in async user interactions across `App.tsx`, `PlayerWorkspace.tsx`, `ProfileView.tsx`, `ChannelRequestModal.tsx`, `ChannelChat.tsx`, and `AdminPanelView.tsx` with structured `logFirestoreError` + inline feedback banners/toasts.

## 3. Modular Admin Studio (`src/components/admin/`)
- Split `AdminPanelView.tsx` into cohesive subcomponents (`adminShared.tsx`, `AdminOverviewTab.tsx`, `AdminBrandThemeTabs.tsx`, `AdminModulesPlayerTabs.tsx`, `AdminCatalogTab.tsx`, `AdminUsersTab.tsx`, `AdminCommunityTab.tsx`) with lazy per-tab Firestore loading (`loadedTabsRef`), responsive user management cards, inline two-click confirmation for destructive actions, and live dynamic `RESPECT_ROSTER.length` diagnostics.
