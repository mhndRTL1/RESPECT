# RESPECT ZONE — Pre-Launch Audit & Architectural Walkthrough

# Security Summary

**Reviewed Files**: 14 core security, rules, backend, PWA, and auth files (plus automated static & live endpoint verification across all `/api/*` routes)
**Issues Resolved**: 7

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Self-Update Field Restriction | `firestore.rules` | 1665 | Member profile self-updates checked added keys instead of modified keys, allowing direct edits to progress counters beyond safe bounds. | High | Fixed | Switched to `affectedKeys().hasOnly(...)` excluding protected role/moderation fields and added per-write increment bounds for XP, points, streak days, and referrals. |
| Mute Status Bypass | `firestore.rules` & `src/context/AuthContext.tsx` | 1721 / 880 | Private member updates checked added keys including `mutedUntil`, and the client helper accepted `mutedUntil` in self-update payloads. | High | Fixed | Switched to `affectedKeys().hasOnly(...)` excluding `mutedUntil`, `uid`, and `email` for owners (reserved for admins/staff with `muteOrBan`), and removed `mutedUntil` from the client preference updater. |
| Staff Role Verification Mismatch | `api/_lib/communityRoutes.ts` | 292 | Staff middleware queried a non-existent `members` collection instead of `users`, causing delegated moderators to be rejected by staff AI endpoints. | Medium | Fixed | Updated lookup to `users/{uid}` with verified email check and enforced optional `expiresAt` expiration checks on `admins/{uid}` documents. |
| Prediction Bet Pool Integrity | `firestore.rules` | 2178 | Prediction bet updates checked a numeric range rather than matching the exact bet document created in the same batch and verifying point balance deduction. | Medium | Fixed | Bound `poolA`/`poolB` and `countA`/`countB` updates directly to the newly created `bets/{uid}` record and atomically verified `respectPoints` balance and deduction. |
| Admin Self-Check Permission Error | `firestore.rules` | 1412 | Signed-in members listen to their own `admins/{uid}` record, which previously required admin status to read and blocked optional RBAC fields. | Medium | Fixed | Allowed owners to read only their own `admins/{uid}` document (list remains admin-only) and permitted validated optional `role`, `permissions`, `expiresAt`, and `updatedAt` fields. |
| Image Proxy DNS Rebinding Guard | `api/_lib/createApiApp.ts` | 548 | The image proxy validated hostnames against an allowlist and private-IP strings without resolving DNS before fetching upstream targets or redirects. | Medium | Fixed | Added `dns.lookup(..., { all: true })` validation on every target and redirect hop to block resolved private, loopback, or link-local addresses. |
| Poll Voter Key Header Trust | `api/_lib/siteStateRoutes.ts` | 271 | Anonymous quick-poll voting derived fallback IP hashes from raw `x-forwarded-for` instead of Express's proxy-aware client IP. | Low | Fixed | Switched to Express `req.ip` (backed by `trust proxy = 1`). |
| PWA Precache Bloat (Performance) | `vite.config.ts` | 54 / 106 | ~9.5 MB of temporary/TikTok screenshots in `src/assets/images/` were copied into `dist/` and precached by the service worker for all visitors. | Medium | Fixed | Added `globIgnores` and a copy filter for `real_rz_*`, `rz_live_*`, and `rz_tiktok_*`, and set PWA manifest `lang: 'ar'` and `dir: 'rtl'`. |

### Items Flagged for Follow-Up
- **CRON_SECRET Environment Variable**: `/api/cron/tick` operates openly when `CRON_SECRET` is unset. Set a strong secret in Vercel environment settings before enabling external cron pings.
- **Stored Legacy Display Name**: Live Firestore `site_config/global` still holds `siteName: "RESPECT LIVE"` (automatically displayed as `RESPECT ZONE` by the client normalizer). Click **Save** once in the Admin Panel General tab to update the stored string too.
- **Dev Dependency Advisories**: `bun audit` reports 3 moderate advisories in transitive build/lint tooling (`glob`, `minimatch` via `vite-plugin-pwa`/`eslint`), with zero runtime app vulnerabilities. Defer major upgrades until post-launch to avoid breaking the build pipeline.

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Admin & Staff Endpoints | `api/_lib/createApiApp.ts`, `api/_lib/communityRoutes.ts` | All 13 tested admin/staff GET and POST routes returned `401 Unauthorized` without a verified Firebase ID token. |
| Security & PiP Headers | `api/_lib/kickShared.ts` | Confirmed `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: camera=(), microphone=(), geolocation=(), picture-in-picture=(self)`. |
| SSRF & Path Traversal | `api/_lib/createApiApp.ts`, `api/_lib/hlsProxyCore.ts`, `api/_lib/autoBackup.ts` | Localhost, cloud metadata (`169.254.169.254`), non-allowlisted image hosts, and backup path traversal probes returned `400`/`403`/`401`. |
| Branding & SEO | `index.html`, `server.ts`, `vite.config.ts` | Verified `RESPECT ZONE — بثوث ريسبكت` title, live short-link OpenGraph tags (`/drb7h`), daily SVG card branding, Arabic RTL PWA manifest, and zero old-brand leftovers in served HTML. |
| Safe Rendering | `src/`, `api/` | Static scan found zero uses of `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, `window.open`, `window.alert`, or `window.confirm`. |
| Live App Stability | Runtime Check (`http://127.0.0.1:3000`) | Zero uncaught page errors, zero internal 404s, live Kick directory and hero stream rendered cleanly, and `maintenanceMode` is now `false` in Firestore. |

---

## PoC Verification

### 1. Member Self-Unmute via `userPrivate` Update
#### Summary
| Field | Value |
|---|---|
| Issue Type | Privilege / Moderation Bypass (`affectedKeys` gap) |
| Impact | High |
| Affected File | `firestore.rules:1721`, `src/context/AuthContext.tsx:880` |
| Test Scenario | A muted member sends `updateDoc(doc(db, 'userPrivate', uid), { mutedUntil: Timestamp.fromMillis(0), updatedAt: serverTimestamp() })`. |

#### How It Was Fixed
Switched the `userPrivate/{uid}` update rule from `addedKeys()` to `affectedKeys()`, removed `mutedUntil` from the owner allowlist, and required `incoming().mutedUntil == existing().mutedUntil` for owner updates.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Update enters `match /userPrivate/{uid}` `allow update`. | Authenticated owner passes `isVerified()` and `isValidUserPrivate()`. |
| 2 | Evaluates staff branch `isAdmin() \|\| hasPermission('muteOrBan')`. | Returns `false` for regular member. |
| 3 | Evaluates owner branch `incoming().mutedUntil == existing().mutedUntil` and `affectedKeys().hasOnly([...])` (without `'mutedUntil'`). | Returns `false` because `mutedUntil` was modified. |
| 4 | Final result | **Handled Safely (`PERMISSION_DENIED`)** |

#### Conclusion
**Fix Verified** - Regular members can update notification/theme preferences normally, while `mutedUntil` can only be altered by authorized staff.

---

### 2. Prediction Bet Pool Inflation Without Matching Deduction
#### Summary
| Field | Value |
|---|---|
| Issue Type | Atomic Counter & Virtual Point Integrity |
| Impact | Medium |
| Affected File | `firestore.rules:2178` |
| Test Scenario | A user submits a batch creating a `10`-point bet on option `A` while updating `poolA` by `+500` or skipping `respectPoints` deduction on `usersPublic`. |

#### How It Was Fixed
Bound `predictions/{predictionId}` updates to exact equality with `getAfter(.../bets/{uid}).data.amount` and `option`, and bound `bets/{uid}` creation to verifying and atomically deducting `amount` from `usersPublic/{uid}.respectPoints`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Batch enters `predictions/{id}` update and `bets/{uid}` create. | Checks `option == 'A'` and `status == 'open'`. |
| 2 | Checks `incoming().poolA == existing().poolA + bet.amount` (`+500 != +10`). | Rejects mismatched pool inflation. |
| 3 | Checks `getAfter(usersPublic/{uid}).data.respectPoints == existing - bet.amount`. | Rejects bets without matching balance deduction. |
| 4 | Final result | **Handled Safely (`PERMISSION_DENIED`)** |

#### Conclusion
**Fix Verified** - Every prediction bet must atomically deduct the exact virtual point amount and increment only the chosen pool by that same value.

---

### 3. SSRF & Unauthenticated Admin Route Checks
#### Summary
| Field | Value |
|---|---|
| Issue Type | SSRF / Access Control Verification |
| Impact | High |
| Affected File | `api/_lib/createApiApp.ts:548`, `api/_lib/communityRoutes.ts:292` |
| Test Scenario | Live HTTP requests to `/api/image-proxy` with `127.0.0.1`, `169.254.169.254`, and unallowlisted hosts, plus unauthenticated requests to 13 admin/staff routes and backup path traversal. |

#### How It Was Fixed
Added DNS resolution validation blocking resolved private/loopback/link-local IPs in `/api/image-proxy` across every redirect hop, and aligned staff middleware with the real `users/{uid}` collection.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Live `curl` probes hit `/api/image-proxy` with `127.0.0.1`, `169.254.169.254`, and `evil.example.com`. | Returned `400`, `403`, and `403`. |
| 2 | Live `curl` probes hit `/api/admin/*`, `/api/kick/channel/drb7h/probe`, `/api/ai/draft-post`, `/api/ai/triage-report`. | All 13 returned `401 Unauthorized`. |
| 3 | Backup download traversal probe `/api/admin/backups/download/../../package.json`. | Returned `401 Unauthorized`. |
| 4 | Final result | **Handled Safely** |

#### Conclusion
**Fix Verified** - Protected endpoints reject unauthenticated access and proxy routes block internal/unallowlisted targets including DNS-resolved private IPs.
