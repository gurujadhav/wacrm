/**
 * Comma-separated template names to bypass persisting/displaying in chat
 * messages (e.g. OTPs or noisy system alerts). Configured via
 * `NEXT_PUBLIC_BYPASS_TEMPLATES` (or server-only `BYPASS_TEMPLATES`).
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

export function isBypassedTemplate(templateName?: string | null): boolean {
  if (!templateName) return false;
  return getBypassedTemplates().has(templateName.trim().toLowerCase());
}
