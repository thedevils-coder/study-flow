import { BRAND } from '@/constants/brand';

export const SUPPORT_EMAIL = BRAND.supportEmail;
export const SUPPORT_SUBJECT = 'Study Flow Support';

export function supportMailto(subject = SUPPORT_SUBJECT) {
  return `mailto:${BRAND.supportEmail}?subject=${encodeURIComponent(subject)}`;
}
