import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as Linking from 'expo-linking';

import { getTier } from '@/lib/entitlements';
import { isAuthCallbackUrl, isPasswordRecoveryUrl } from '@/lib/auth-callback';
import { isSupabaseConfigured } from '@/lib/config';
import { authService } from '@/services/auth';
import { hydrateProfile } from '@/services/profile';
import { testerService } from '@/services/tester';
import { snapshotFromSession, type SubscriptionSnapshot } from '@/lib/billing-snapshot';
import {
  configurePurchases,
  purchaseProduct,
  resetPurchases,
  restorePurchases,
} from '@/services/subscriptions';
import { applyTesterDemoAccess, isTesterBuildEnabled, isTesterEmail } from '@/lib/tester';
import { leoSessionStore } from '@/services/leo-session';
import type { ProductId, SubscriptionTier, UserSession } from '@/types';

const PASSWORD_RECOVERY_KEY = 'studyflow.password-recovery';

type AuthContextValue = {
  session: UserSession | null;
  ready: boolean;
  configured: boolean;
  tier: SubscriptionTier;
  passwordRecovery: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, name: string) => Promise<{ needsVerification: boolean }>;
  signInTester: () => Promise<void>;
  signInWithGoogle: () => Promise<{ cancelled: boolean }>;
  updatePassword: (password: string) => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshSubscription: () => Promise<void>;
  purchase: (productId: ProductId) => Promise<void>;
  restore: () => Promise<void>;
  applySubscription: (snapshot: SubscriptionSnapshot) => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<UserSession | null>(null);
  const [ready, setReady] = useState(false);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const establishing = useRef(false);
  const handledUrls = useRef(new Set<string>());

  const markPasswordRecovery = useCallback(async (active: boolean) => {
    setPasswordRecovery(active);
    if (active) {
      await AsyncStorage.setItem(PASSWORD_RECOVERY_KEY, '1');
      return;
    }
    await AsyncStorage.removeItem(PASSWORD_RECOVERY_KEY);
  }, []);

  const applySubscription = useCallback((snapshot: SubscriptionSnapshot) => {
    setSession((current) => (current ? applyTesterDemoAccess({ ...current, ...snapshot }) : current));
  }, []);

  const establish = useCallback(async (seed: UserSession) => {
    establishing.current = true;
    try {
      if (isTesterBuildEnabled() && isTesterEmail(seed.email)) {
        await testerService.ensureSeeded(seed).catch(() => undefined);
      }
      const profile = await hydrateProfile(seed);
      try {
        await configurePurchases(profile.id);
      } catch {
        // Purchases are optional in Expo Go / unconfigured builds.
      }
      try {
        const sub = await restorePurchases(profile);
        setSession(applyTesterDemoAccess({ ...profile, ...sub }));
      } catch {
        setSession(applyTesterDemoAccess(profile));
      }
    } finally {
      establishing.current = false;
    }
  }, []);

  useEffect(() => {
    let live = true;

    const fromUrl = async (url: string) => {
      if (!isAuthCallbackUrl(url) || handledUrls.current.has(url)) return;
      handledUrls.current.add(url);
      if (isPasswordRecoveryUrl(url)) {
        await markPasswordRecovery(true);
      }
      const signedIn = await authService.completeAuthCallback(url);
      if (signedIn && live) await establish(signedIn);
    };

    authService
      .restore()
      .then(async (current) => {
        const pending = await AsyncStorage.getItem(PASSWORD_RECOVERY_KEY);
        if (pending && live) setPasswordRecovery(true);
        if (current && live) await establish(current);
        const initial = await Linking.getInitialURL();
        if (initial) await fromUrl(initial);
      })
      .finally(() => live && setReady(true));

    const linking = Linking.addEventListener('url', (event) => {
      fromUrl(event.url).catch(() => undefined);
    });

    const authSub = authService.onAuthChange((next, event) => {
      if (!next || event === 'SIGNED_OUT') {
        void leoSessionStore.clearShared();
        setSession(null);
        if (event === 'SIGNED_OUT') void markPasswordRecovery(false);
        return;
      }
      if (event === 'PASSWORD_RECOVERY') {
        void markPasswordRecovery(true);
      }
      if (!establishing.current) {
        void establish(next);
      }
    });

    return () => {
      live = false;
      linking.remove();
      authSub.data.subscription.unsubscribe();
    };
  }, [establish, markPasswordRecovery]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || !session) return;
      void hydrateProfile(session)
        .then((profile) => applySubscription(snapshotFromSession(profile)))
        .catch(() => undefined);
    });
    return () => sub.remove();
  }, [session, applySubscription]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      ready,
      configured: isSupabaseConfigured,
      tier: getTier(session),
      passwordRecovery,
      applySubscription,

      async signIn(email, password) {
        const next = await authService.signInWithPassword(email.trim(), password);
        await markPasswordRecovery(false);
        if (next) await establish(next);
      },

      async signInTester() {
        const next = await testerService.signIn();
        await markPasswordRecovery(false);
        try {
          await testerService.ensureSeeded(next);
        } catch (error) {
          await establish(next);
          throw error;
        }
        await establish(next);
      },

      async signUp(email, password, name) {
        const result = await authService.signUpWithPassword(email.trim(), password, name);
        if (result.session) {
          await markPasswordRecovery(false);
          await establish(result.session);
        }
        return { needsVerification: result.needsVerification };
      },

      async signInWithGoogle() {
        const result = await authService.signInWithGoogle();
        if (result.session) {
          await markPasswordRecovery(false);
          await establish(result.session);
        }
        return { cancelled: result.cancelled };
      },

      async updatePassword(password) {
        await authService.updatePassword(password);
      },

      async signOut() {
        await authService.signOut();
        await leoSessionStore.clearShared();
        await resetPurchases();
        await markPasswordRecovery(false);
        setSession(null);
      },

      async deleteAccount() {
        await authService.deleteAccount();
        await leoSessionStore.clearShared();
        await resetPurchases();
        await markPasswordRecovery(false);
        setSession(null);
      },

      async refreshProfile() {
        if (!session) return;
        const profile = await hydrateProfile(session);
        setSession(applyTesterDemoAccess(profile));
      },

      async refreshSubscription() {
        if (!session) return;
        try {
          applySubscription(await restorePurchases(session));
        } catch {
          applySubscription(snapshotFromSession(await hydrateProfile(session)));
        }
      },

      async purchase(productId) {
        if (!session) throw new Error('Sign in before purchasing Pro.');
        applySubscription(await purchaseProduct(productId, session));
      },

      async restore() {
        if (!session) throw new Error('Sign in before restoring purchases.');
        applySubscription(await restorePurchases(session));
      },
    }),
    [session, ready, passwordRecovery, establish, applySubscription, markPasswordRecovery],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider is missing.');
  return value;
}
