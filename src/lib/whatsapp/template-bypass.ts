/**
 * Comma-separated template names to bypass persisting/displaying in chat
 * messages (e.g. OTPs or noisy system alerts). Configured via
 * `NEXT_PUBLIC_BYPASS_TEMPLATES` (or server-only `BYPASS_TEMPLATES`).
 *
 * Authentication-category templates (e.g. OTPs) are bypassed automatically
 * unless `NEXT_PUBLIC_BYPASS_AUTH_TEMPLATES=false` / `BYPASS_AUTH_TEMPLATES=false`.
 */
export function getBypassedTemplates(): Set<string> {
  const raw =
    process.env.NEXT_PUBLIC_BYPASS_TEMPLATES ??
    process.env.BYPASS_TEMPLATES ??
    '';
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
}

export function isBypassedTemplate(
  templateName?: string | null,
  category?: string | null
): boolean {
  const authBypassDisabled =
    (process.env.NEXT_PUBLIC_BYPASS_AUTH_TEMPLATES ??
      process.env.BYPASS_AUTH_TEMPLATES) === 'false';

  if (
    !authBypassDisabled &&
    category &&
    category.trim().toLowerCase() === 'authentication'
  ) {
    return true;
  }

  if (!templateName) return false;
  return getBypassedTemplates().has(templateName.trim().toLowerCase());
}
