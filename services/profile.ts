import { signedAvatarUrl } from '@/services/avatar';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase';
import type { UserSession } from '@/types';

type ProfileRow = {
  display_name: string | null;
  role: 'user' | 'admin' | null;
  avatar_path?: string | null;
};

export async function hydrateProfile(session: UserSession): Promise<UserSession> {
  if (!isSupabaseConfigured) return session;

  const client = getSupabase();
  const { data: profile } = await client
    .from('profiles')
    .select('display_name, role, avatar_path')
    .eq('id', session.id)
    .maybeSingle()
    .then((result) => {
      if (result.error && /avatar_path|PGRST204|42703/i.test(result.error.message)) {
        return getSupabase().from('profiles').select('display_name, role').eq('id', session.id).maybeSingle();
      }
      return result;
    });

  const next: UserSession = {
    ...session,
    plan: 'basic',
    subscriptionStatus: 'none',
    entitlements: [],
    productId: null,
    willRenew: false,
    expiresAt: null,
    trialEndsAt: null,
  };
  const profileRow = profile as ProfileRow | null;

  if (profileRow) {
    next.name = profileRow.display_name || session.name;
    next.role = profileRow.role === 'admin' ? 'admin' : 'user';
    next.avatarPath = profileRow.avatar_path ?? null;
    next.avatarUrl = (await signedAvatarUrl(profileRow.avatar_path)) ?? null;
  }

  return next;
}

export async function updateDisplayName(userId: string, name: string) {
  if (!isSupabaseConfigured) throw new Error('Supabase is not configured.');
  const { error } = await getSupabase()
    .from('profiles')
    .update({ display_name: name.trim() || 'Student' })
    .eq('id', userId);
  if (error) throw error;
}
