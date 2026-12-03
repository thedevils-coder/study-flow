import { BRAND } from '@/constants/brand';

export type LegalSection = {
  heading: string;
  body: string;
};

export const PRIVACY_LAST_UPDATED = '3 December 2026';
export const TERMS_LAST_UPDATED = '3 December 2026';

export const PRIVACY_SECTIONS: LegalSection[] = [
  {
    heading: 'This policy',
    body: `This Privacy Policy explains what Study Flow collects when you use the Android app and the related website at ${BRAND.website}. It is written from how the product actually works today, not from a generic template. Study Flow is the name of this application. This policy does not invent a separate company, registered office, or governing law.`,
  },
  {
    heading: 'Account creation and authentication',
    body: 'To use Study Flow you create an account with an email address and password, or you can sign in with Google. Authentication is handled by Supabase Auth. Password reset emails and other auth messages are sent through the email provider connected to that Auth project (currently Resend) from the domain auth.getstudyflow.in. We receive the email address you use to sign in, a display name if you provide one, and the identifiers Supabase needs to keep you signed in on this device.',
  },
  {
    heading: 'Email and account information',
    body: 'Your email is used to sign you in, send password-recovery and verification messages, and reply when you contact support. You can add a profile photo, which is stored in Supabase Storage on your account. We do not ask for a phone number or a home address in the app.',
  },
  {
    heading: 'Study tasks, goals, focus sessions, and related data',
    body: 'When you use Study Flow we store the study information you create: tasks and their times, goals and progress, focus-session history, notification and reminder preferences, theme preference, achievements derived from your activity, and AI Meter history. That data is tied to your account so it can follow you on another device after you sign in.',
  },
  {
    heading: 'Leo AI messages and third-party AI processing',
    body: 'Leo is Study Flow’s in-app study assistant. When you send a message, attach a file or photo, or use AI Meter tools, the prompt, recent conversation context, optional study context such as task titles and weekly focus minutes, and any attachments you include are sent to the Study Flow ai-generate server function. That function calls a third-party AI provider — Google Gemini by default, or an OpenAI-compatible API if that server secret is configured — to generate a reply, quiz, notes, image, or PDF. Those providers process the content of the request in order to return a response. Study Flow stores successful generations in your account (prompt, reply, and related metadata) so you can reopen them in AI history. API keys for those providers stay on the server. They are not shipped in the app.',
  },
  {
    heading: 'Supabase authentication, database, and storage',
    body: 'Study Flow uses Supabase for authentication, the Postgres database that holds your study records, and file storage for profile photos and AI artifacts such as generated images or PDFs. Your data is stored in that project under your user id. Study Flow does not operate a separate first-party database.',
  },
  {
    heading: 'Google AdMob advertising',
    body: 'The free Basic plan shows Google AdMob banner ads and occasional interstitial ads. Google’s advertising SDK may collect device and advertising identifiers, approximate location, and interaction data according to Google’s own policies so it can serve and measure ads. Study Flow Pro removes those in-app ads. Study Flow does not use native ads. We do not sell your study notes or Leo chats to advertisers.',
  },
  {
    heading: 'Subscriptions and RevenueCat',
    body: 'Pro is sold as an auto-renewing Google Play subscription. Play Billing processes the payment. Study Flow uses RevenueCat to check whether your Google Play account currently has the Pro entitlement, so the app can unlock Pro features and hide ads. RevenueCat and Google receive the subscription and app-account identifiers needed to restore purchases on this device. Study Flow does not see your full card number.',
  },
  {
    heading: 'What we collect and why',
    body: 'We collect account details so you can sign in. We collect study data because that is the product — a planner, timer, and progress record. We collect Leo and AI Meter prompts so the assistant can answer and so your history can be shown again. We collect subscription state so Pro can be unlocked. Advertising identifiers are collected by AdMob on the Basic plan as described above. If you email support, we receive whatever you write in that message.',
  },
  {
    heading: 'How information is processed and shared',
    body: 'Study Flow shares information with the service providers that make the app run: Supabase (auth, database, storage, and edge functions), Google Gemini and/or OpenAI (Leo and AI Meter), Google AdMob (ads on Basic), Google Play and RevenueCat (Pro subscriptions), and Resend via Supabase Auth (authentication email). Those providers process data on our behalf to provide their service. We do not sell your personal study content. We may disclose information if required to meet a lawful request we actually receive.',
  },
  {
    heading: 'Retention and account deletion',
    body: 'Your study data stays in your account while the account exists. You can delete the account in Profile → Settings → Delete account. That request removes user-owned rows Study Flow stores (including tasks, goals, focus sessions, settings, achievements, AI generations, and subscription records in our database), your profile, and the authentication identity through the delete-account function. Generated files in storage are removed with that account data where the function can reach them. Deletion is not instant across every third-party backup or advertising log we do not control. If you cannot open the app, email support from the same address as the account and ask us to help.',
  },
  {
    heading: 'Your privacy controls',
    body: 'You can update your profile photo, change reminder preferences, sign out, restore or cancel Pro in Google Play, and delete your account. You can stop using Leo or AI Meter at any time; unused daily generations simply are not created. You can contact us to ask what is in your account or to request deletion if the in-app control is unavailable.',
  },
  {
    heading: 'Security',
    body: 'Study Flow uses HTTPS, Supabase Auth with a stored session on the device, and server-side AI keys. We take ordinary care with the project, but no mobile app can promise that data will never be accessed without authorization. Do not share your password, one-time codes, or payment details with anyone claiming to represent Study Flow.',
  },
  {
    heading: 'Children',
    body: 'Study Flow is a student productivity app. It is not directed at children under 13, and we do not knowingly collect personal information from children under 13. If you believe a child under 13 has created an account, email support and we will delete it.',
  },
  {
    heading: 'Updates to this policy',
    body: `We may update this policy when the product changes. The latest version is the one in the app and at ${BRAND.website}/privacy.html. The date at the top of this page shows when it was last revised.`,
  },
  {
    heading: 'Contact',
    body: `Questions about privacy or this policy: ${BRAND.supportEmail}. We never ask for your password, API keys, card CVV, or UPI PIN.`,
  },
];

export const TERMS_SECTIONS: LegalSection[] = [
  {
    heading: 'Acceptance',
    body: 'By creating an account or using Study Flow you agree to these Terms & Conditions. If you do not agree, do not use the app. These terms describe the student productivity app named Study Flow. They do not invent a registered company, warranty, or court that is not stated here.',
  },
  {
    heading: 'Using Study Flow',
    body: 'Study Flow helps you plan study tasks, set goals, run focus sessions, track progress, and talk with Leo. It is English-language and Android-first. You may use it only for lawful personal study and teaching support.',
  },
  {
    heading: 'Accounts',
    body: 'You are responsible for the email and password you use, for activity on your account, and for keeping the reset link private. Choose a password that is at least 8 characters. Do not share sign-in details. Tell us if you think someone else is using your account.',
  },
  {
    heading: 'Acceptable and prohibited use',
    body: 'Do not misuse the app: do not try to break authentication or quotas, scrape or overload Leo, upload malware, harass others, or use the assistant to produce content you intend to pass off as your own assessed work where that is not allowed by your school. Do not attempt to extract API keys or other people’s data.',
  },
  {
    heading: 'Study tasks, goals, and focus sessions',
    body: 'Tasks, goals, reminders, and the focus timer are tools you control. Study Flow does not guarantee exam results, grades, or that a reminder will fire if the device is offline, in battery restrictions, or has notifications disabled.',
  },
  {
    heading: 'Leo and other AI features',
    body: 'Leo and AI Meter generate suggestions, explanations, quizzes, notes, diagrams, and documents from your prompts and files. That output can be incomplete, outdated, or wrong. It is not professional, medical, or academic advice. You remain responsible for checking important answers and for how you use them in coursework or exams.',
  },
  {
    heading: 'Subscriptions, payments, and Pro',
    body: 'Basic is free and includes ads and a daily AI generation limit. Pro is an auto-renewing subscription sold through Google Play (monthly or yearly). Prices shown in marketing are examples; the price Google Play shows at purchase is the price you pay. Play handles charging, renewal, taxes, and cancellation. Cancel or change Pro in Google Play. Restoring purchases uses the Google account on this device. Study Flow does not take card payments inside the app for digital Pro access.',
  },
  {
    heading: 'Availability',
    body: 'We aim to keep Study Flow available, but the app, Leo, ads, sign-in, and Play billing can be interrupted by network issues, store outages, provider limits, or maintenance. Features may change as the product develops.',
  },
  {
    heading: 'Suspension and termination',
    body: 'You can stop using Study Flow and delete your account at any time. We may suspend or close an account that clearly abuses the service, violates these terms, or puts other users or the infrastructure at risk. Deleting the account removes the in-app data described in the Privacy Policy.',
  },
  {
    heading: 'Intellectual property',
    body: 'Study Flow’s name, branding, design, and software belong to the people who make Study Flow. You keep the study content you create. AI-generated replies are produced for your use in the app; they may still be subject to the AI provider’s terms and are not guaranteed to be unique.',
  },
  {
    heading: 'Updates to these terms',
    body: `We may update these terms when the product or store rules change. The current version is in the app and at ${BRAND.website}/terms.html.`,
  },
  {
    heading: 'Support',
    body: `For help, email ${BRAND.supportEmail} with the address on your Study Flow account. We will never ask for your password, API keys, card CVV, or UPI PIN.`,
  },
];

export const SUPPORT_SECTIONS: LegalSection[] = [
  {
    heading: 'How to reach us',
    body: `Email ${BRAND.supportEmail} and we will reply from that inbox. Include the email address on your Study Flow account so we can find it. Mention whether the question is about sign-in, Pro, ads, Leo, or deleting data.`,
  },
  {
    heading: 'What we will never ask for',
    body: 'We never ask for your password, one-time codes, API keys, card CVV, or UPI PIN. If a message asks for those, it is not from Study Flow.',
  },
];
