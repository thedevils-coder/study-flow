# Remaining external configuration

These are account actions, not application-code gaps.

| Item | Where to set it | Notes |
| --- | --- | --- |
| Supabase URL + publishable key | EAS secrets / local `.env` | Public client values only. URL is the project origin (`https://<ref>.supabase.co`), not `/rest/v1/`. Production EAS builds fail if these are missing. |
| Google OAuth | Supabase Auth + Google Cloud | Callback is the Supabase URL; app scheme is `studyflow://` |
| Password recovery Redirect URLs | Supabase Dashboard → Authentication → URL Configuration | The app no longer sends Forgot Password emails. Keep `studyflow://reset-password`, `studyflow://`, and `studyflow:///` in Additional Redirect URLs so older recovery emails can still open the reset screen. Do not remove unrelated Auth settings. |
| AI_API_KEY | Supabase Edge Function secrets | Optional. OpenAI-compatible chat when set. If absent, Leo uses `GEMINI_API_KEY` for normal/fast/detailed chat, notes, quizzes, and PDF content. Never `EXPO_PUBLIC_` |
| AI_API_URL | Edge Function secret (optional) | Defaults to `https://api.openai.com/v1/chat/completions` |
| AI_MODEL | Edge Function secret (optional) | Deeper model. Default `gpt-4o-mini` |
| AI_FAST_MODEL | Edge Function secret (optional) | Fast model for simple questions |
| GEMINI_API_KEY | Edge Function secret | Sufficient for normal Leo chat and Google Search research. Also used for file analysis and Gemini image fallback. Never `EXPO_PUBLIC_` |
| GEMINI_MODEL | Edge Function secret (optional) | Default `gemini-3.6-flash`. Retired/unavailable ids including `gemini-2.0-flash` and `gemini-2.5-flash` are remapped to that default. |
| GEMINI_IMAGE_MODEL | Edge Function secret (optional) | Used only if `IMAGE_API_KEY` is not set |
| IMAGE_API_KEY | Edge Function secret (optional) | Image generation. Falls back to `AI_API_KEY` |
| IMAGE_API_URL | Edge Function secret (optional) | Defaults to OpenAI images API |
| IMAGE_MODEL | Edge Function secret (optional) | Default `dall-e-3` |
| Google Play Billing Library 8.0.0+ | `expo-iap` 6.7.2 | Play Console requires Billing Library ≥ 8.0.0. This SDK pulls OpenIAP Google 4.4.1 → `com.android.billingclient:billing:9.1.0`. Do not add a Gradle `force` override. |
| Google Play Developer API service account | Edge Function secret `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | JSON for a Play Console service account with View financial data / Manage orders and subscriptions. Never `EXPO_PUBLIC_`. |
| Google Play package name | Edge Function secret `GOOGLE_PLAY_PACKAGE_NAME` | `com.prabhjotkaur.studyflow` |
| Play Real-time developer notifications | Edge Function secret `GOOGLE_PLAY_RTDN_SECRET` | Deploy `play-billing-rtdn --no-verify-jwt`. Pub/Sub push must send `Authorization: Bearer <GOOGLE_PLAY_RTDN_SECRET>`. |
| Google Play app + subscriptions | Play Console | Required before production IAP works. Basic is free; Pro is ₹299/month or ₹2,500/year. Products `studyflow_pro_monthly` and `studyflow_pro_yearly` need active base plans. Use a license tester and install from the Play testing track. |
| AdMob Android App ID | EAS production env `EXPO_PUBLIC_ADMOB_ANDROID_APP_ID` | Production only. Development, preview, and local (`TEST_ADS`) use Google demo App ID `ca-app-pub-3940256099942544~3347511713`. |
| AdMob iOS App ID | EAS production env `EXPO_PUBLIC_ADMOB_IOS_APP_ID` | Optional unless shipping iOS. |
| AdMob Android banner / interstitial unit IDs | EAS production env `EXPO_PUBLIC_ADMOB_ANDROID_BANNER_UNIT_ID` and `EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_UNIT_ID` | Study Flow does not use native ads. Production builds fail if these are missing or set to Google demo IDs. `TEST_ADS` builds always use Google demo banner `ca-app-pub-3940256099942544/9214589741` and interstitial `ca-app-pub-3940256099942544/1033173712`. |
| AdMob iOS banner / interstitial unit IDs | EAS production env `EXPO_PUBLIC_ADMOB_IOS_BANNER_UNIT_ID` and `EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL_UNIT_ID` | Optional unless shipping iOS. Not required for an Android production AAB. |
| Resend | Supabase Auth email | Domain `auth.getstudyflow.in` |
| PayPal / Razorpay | Not for Play digital IAP | Modular stubs only |
| EAS Update | Production profile only | Preview/development use the embedded bundle. Publish with `eas update --channel production` when you want OTA. |
| Tester / Demo account | Not shown in the public app or website | Existing Supabase tester data is left in place. |

Android package: `com.prabhjotkaur.studyflow`

### Google Play Console and Pub/Sub (manual)

1. Play Console → Monetize → Products: keep `studyflow_pro_monthly` and `studyflow_pro_yearly` Active with Active base plans. Do not change product IDs or prices.
2. Create or reuse a Google Cloud service account. In Play Console → Users and permissions, grant it financial / order access for `com.prabhjotkaur.studyflow`. Enable the Android Publisher API.
3. Put the service-account JSON in the Edge Function secret `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`. Set `GOOGLE_PLAY_PACKAGE_NAME=com.prabhjotkaur.studyflow`.
4. Create a Cloud Pub/Sub topic. Add a push subscription to `https://<project-ref>.supabase.co/functions/v1/play-billing-rtdn` with a secret header `Authorization: Bearer <GOOGLE_PLAY_RTDN_SECRET>` (or an equivalent push auth token that the function receives as that Bearer value).
5. Play Console → Monetization setup → Real-time developer notifications → that Pub/Sub topic. Use `verify_jwt=false` on the Pub/Sub push if Google cannot mint a Supabase JWT.
6. Deploy `play-billing-sync` (JWT required) and `play-billing-rtdn` (`--no-verify-jwt`). Apply `supabase/migrations/202612050001_google_play_billing.sql`.
7. After this Play path is live, delete any leftover public SDK keys or webhook secrets from the previous purchase provider. Do not keep those values in EAS or Edge Function env.
