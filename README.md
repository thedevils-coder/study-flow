# Study Flow

**BUILT FOR DREAMERS. MADE FOR ACHIEVERS.**

Study Flow is an Android-first student productivity app: tasks, planner, Focus, Progress, goals, achievements, Leo, AI Meter, and ads. The app is free. Every signed-in user has 20 successful AI generations per UTC day.

Official website: [https://getstudyflow.in](https://getstudyflow.in)

This tree is a clean rebuild. The previous implementation remains on `main` and `origin/cursor/study-flow-production-cf55` as UI/product reference only. See `reference/README.md`.

## Run

```bash
npm install
npx expo start
```

Primary Android build:

```bash
npx eas-cli build --platform android --profile preview
```

Development does not require Android Studio or a local Android SDK. Use Expo + EAS cloud builds.

## Architecture

- `app/` — Expo Router screens (tabs: Home, Plan, Focus, Progress, Profile)
- `components/` — shared UI
- `providers/` — auth, study data, theme
- `services/` — auth, tasks, focus, goals, AI, notifications
- `lib/` — entitlements, streak, progress, validation
- `supabase/migrations/` — PostgreSQL + RLS
- `supabase/functions/` — `ai-generate`, `delete-account`, `play-billing-sync`, `play-billing-rtdn`, `admin-stats`
- `website/` — public site for getstudyflow.in
- English only. There is no language switcher.

## What you still need to configure

Do not paste secrets into the app, git, or chat. Configure them in the provider dashboards.

1. **Supabase**
   - Project URL + publishable key → `EXPO_PUBLIC_SUPABASE_*`
   - Apply migrations with `supabase db push`
   - Enable Email and Google providers
   - Google redirect: the Supabase callback URL, not an arbitrary extra URL
   - App return scheme: `studyflow://`
   - Edge Function secrets: `SUPABASE_SERVICE_ROLE_KEY`, `AI_API_KEY`, optional `AI_API_URL` / `AI_MODEL`
   - Deploy: `ai-generate`, `delete-account`, `admin-stats`
   - Play Billing Edge Functions and secrets remain in the project as unused leftovers. Do not delete them from this change. The Android app no longer sells subscriptions.

2. **Google AdMob**
   - Keep the existing production App ID and banner/interstitial unit IDs. Preview/development use Google test IDs.
   - Do not change the AdMob publisher account, payment profile, or payout settings.

3. **Resend**
   - Auth email from `auth.getstudyflow.in`
   - API keys stay in Supabase/Resend, never in the app

Until those values exist, the app shows configuration states instead of fake success.

## Tester account

The public app and website do not show a tester login or tester badge. The existing Supabase tester user is left in place and is not used as a customer-facing entry point.

## EAS profiles

`development`, `preview`, and `production` (auto-increment) are in `eas.json`.

Preview and development builds do **not** download a remote EAS Update on launch. They run the JavaScript embedded in the APK. Production builds keep EAS Update enabled (`https://u.expo.dev/<projectId>`, `appVersion` runtime, `production` channel) for a later production release.

After changing native/update config, install a new Android preview build:

```bash
npx eas-cli build --platform android --profile preview
```
