export function adUnitLooksConfigured(unitId: string | null | undefined) {
  return /^ca-app-pub-\d+[~/]\d+$/.test(String(unitId ?? '').trim());
}
