import Constants from 'expo-constants';

export function readExpoExtra(): Record<string, unknown> {
  const expoConfig = Constants.expoConfig as { extra?: Record<string, unknown> } | null | undefined;
  const manifest = Constants.manifest as { extra?: Record<string, unknown> } | null | undefined;
  return expoConfig?.extra ?? manifest?.extra ?? {};
}

export function extraString(extra: Record<string, unknown>, key: string) {
  const value = extra[key];
  return typeof value === 'string' && value.trim() ? value.trim() : '';
}

export function extraRecord(extra: Record<string, unknown>, key: string) {
  const value = extra[key];
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}
