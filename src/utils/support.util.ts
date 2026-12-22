/** Admin contact shown to guests; null until the operator sets SUPPORT_ZALO. */
export function getSupportZalo(): string | null {
  return process.env.SUPPORT_ZALO?.trim() || null;
}
