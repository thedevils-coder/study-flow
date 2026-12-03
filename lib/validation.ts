const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_PASSWORD_LENGTH = 8;

export function isValidEmail(email: string) {
  return EMAIL_RE.test(email.trim());
}

export function validateEmailAddress(email: string) {
  const trimmed = email.trim();
  if (!trimmed) {
    return { ok: false as const, error: 'Enter the email for your account.' };
  }
  if (!isValidEmail(trimmed)) {
    return { ok: false as const, error: 'Enter a valid email address.' };
  }
  return { ok: true as const, email: trimmed };
}

export function validateNewPassword(password: string, confirmation: string) {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      ok: false as const,
      error: `Use a password of at least ${MIN_PASSWORD_LENGTH} characters.`,
    };
  }
  if (password !== confirmation) {
    return { ok: false as const, error: 'The passwords do not match.' };
  }
  return { ok: true as const, password };
}

export function isPasswordResetUnknownUserError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /user not found|unable to (find|locate)|email not found|does not exist/i.test(message);
}

export function validateTaskTitle(title: string) {
  const trimmed = title.trim();
  if (!trimmed) {
    return { ok: false as const, error: 'Enter a task title.' };
  }
  if (trimmed.length > 160) {
    return { ok: false as const, error: 'Task titles can be up to 160 characters.' };
  }
  return { ok: true as const, title: trimmed };
}

export function validateGoalInput(title: string, target: string, unit: string) {
  const cleanTitle = title.trim();
  const cleanUnit = unit.trim() || 'hours';
  const targetValue = Number(target);

  if (!cleanTitle) {
    return { ok: false as const, error: 'Enter a goal title.' };
  }
  if (cleanTitle.length > 160) {
    return { ok: false as const, error: 'Goal titles can be up to 160 characters.' };
  }
  if (!Number.isInteger(targetValue) || targetValue < 1) {
    return { ok: false as const, error: 'Enter a positive whole-number target.' };
  }
  return { ok: true as const, title: cleanTitle, targetValue, unit: cleanUnit };
}

export function clampGoalProgress(value: number) {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.floor(value);
}

export function shouldRecordFocusSession(input: {
  completedNaturally: boolean;
  reset: boolean;
  alreadyRecorded: boolean;
  durationSeconds: number;
}) {
  if (input.reset || input.alreadyRecorded || !input.completedNaturally) {
    return false;
  }
  return input.durationSeconds > 0;
}
