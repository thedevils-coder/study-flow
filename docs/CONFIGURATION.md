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
| Google Play Billing leftovers | Unused | The Android app no longer sells subscriptions and no longer ships `expo-iap`. Leave Play Console products, Edge Function secrets, and billing tables in place. Do not delete them from this change. |
| Google Play Developer API service account | Edge Function secret `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | Leftover unused secret. Never `EXPO_PUBLIC_`. Do not delete it from this change. |
| Google Play package name | Edge Function secret `GOOGLE_PLAY_PACKAGE_NAME` | `com.prabhjotkaur.studyflow`. Leftover unused secret. |
| Play Real-time developer notifications | Edge Function secrets `GOOGLE_PLAY_RTDN_SERVICE_ACCOUNT` and `GOOGLE_PLAY_RTDN_AUDIENCE` | Leftover unused RTDN wiring. Do not delete from this change. |
| AdMob Android App ID | EAS production env `EXPO_PUBLIC_ADMOB_ANDROID_APP_ID` | Production only. Development, preview, and local (`TEST_ADS`) use Google demo App ID `ca-app-pub-3940256099942544~3347511713`. |
| AdMob iOS App ID | EAS production env `EXPO_PUBLIC_ADMOB_IOS_APP_ID` | Optional unless shipping iOS. |
| AdMob Android banner / interstitial unit IDs | EAS production env `EXPO_PUBLIC_ADMOB_ANDROID_BANNER_UNIT_ID` and `EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_UNIT_ID` | Study Flow does not use native ads. Production builds fail if these are missing or set to Google demo IDs. `TEST_ADS` builds always use Google demo banner `ca-app-pub-3940256099942544/9214589741` and interstitial `ca-app-pub-3940256099942544/1033173712`. |
| AdMob iOS banner / interstitial unit IDs | EAS production env `EXPO_PUBLIC_ADMOB_IOS_BANNER_UNIT_ID` and `EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL_UNIT_ID` | Optional unless shipping iOS. Not required for an Android production AAB. |
| Resend | Supabase Auth email | Domain `auth.getstudyflow.in` |
| PayPal / Razorpay | Unused | Not used. The app does not sell in-app subscriptions. |
| EAS Update | Production profile only | Preview/development use the embedded bundle. Publish with `eas update --channel production` when you want OTA. |
| Tester / Demo account | Not shown in the public app or website | Existing Supabase tester data is left in place. |

Android package: `com.prabhjotkaur.studyflow`

### Google Play Console and Pub/Sub (manual)

Standard Cloud Pub/Sub push subscriptions **cannot** attach a custom static `Authorization: Bearer <secret>` header. The only supported request authentication is a Google OIDC JWT (`PushConfig.oidcToken`).

1. Play Console → Monetize → Products: keep `studyflow_pro_monthly` and `studyflow_pro_yearly` Active with Active base plans. Do not change product IDs or prices.
2. Create or reuse a Google Cloud service account for the **Play Developer API**. In Play Console → Users and permissions, grant it View financial data / Manage orders and subscriptions for `com.prabhjotkaur.studyflow`. Enable the Android Publisher API.
3. Put that service-account JSON in the Edge Function secret `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`. Set `GOOGLE_PLAY_PACKAGE_NAME=com.prabhjotkaur.studyflow`.
4. Create a **dedicated** Pub/Sub push service account, for example `studyflow-rtdn@<gcp-project>.iam.gserviceaccount.com`. Do not reuse the Play Developer API key as the push identity.
5. Grant `roles/iam.serviceAccountTokenCreator` on that push service account to the Pub/Sub service agent `service-<PROJECT_NUMBER>@gcp-sa-pubsub.iam.gserviceaccount.com`. The principal creating the subscription also needs `iam.serviceAccounts.actAs` on the push service account.
6. Create a Pub/Sub topic. Create a **push** subscription:
   - Endpoint: `https://bcrvslngdgtxhnvzntjy.supabase.co/functions/v1/play-billing-rtdn`
   - Enable authentication
   - Service account: the dedicated RTDN push service account from step 4
   - Audience: `https://bcrvslngdgtxhnvzntjy.supabase.co/functions/v1/play-billing-rtdn` (must match the Edge secret exactly)
   - Example: `gcloud pubsub subscriptions create studyflow-play-rtdn --topic=<topic> --push-endpoint=https://bcrvslngdgtxhnvzntjy.supabase.co/functions/v1/play-billing-rtdn --push-auth-service-account=studyflow-rtdn@<gcp-project>.iam.gserviceaccount.com --push-auth-token-audience=https://bcrvslngdgtxhnvzntjy.supabase.co/functions/v1/play-billing-rtdn`
7. Set Edge secrets `GOOGLE_PLAY_RTDN_SERVICE_ACCOUNT` (exact push service-account email) and `GOOGLE_PLAY_RTDN_AUDIENCE` (exact audience from step 6).
8. Deploy `play-billing-sync` (Supabase JWT required) and `play-billing-rtdn` with `--no-verify-jwt`. `verify_jwt=false` is required because Pub/Sub sends a Google OIDC JWT, not a Supabase user JWT. `play-billing-rtdn` verifies signature, issuer (`https://accounts.google.com` or `accounts.google.com`), expiry, audience, and service-account email itself.
9. Play Console → Monetization setup → Real-time developer notifications → the Pub/Sub topic from step 6.
10. Apply `supabase/migrations/202612050001_google_play_billing.sql`.
11. After this Play path is live, delete leftover public SDK keys or webhook secrets from the previous purchase provider. Do not keep those values in EAS or Edge Function env.
