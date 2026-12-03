/**
 * Android edge-to-edge often reports a keyboard without shrinking the window.
 * If the window already resized, extra padding would double-offset the composer.
 */
export function androidKeyboardAvoidanceInset(input: {
  keyboardHeight: number;
  windowHeightBefore: number;
  windowHeightNow: number;
}) {
  const keyboardHeight = Math.max(0, Math.round(input.keyboardHeight));
  if (keyboardHeight <= 0) return 0;
  const shrunk = input.windowHeightBefore - input.windowHeightNow;
  if (shrunk >= keyboardHeight * 0.4) return 0;
  return keyboardHeight;
}
