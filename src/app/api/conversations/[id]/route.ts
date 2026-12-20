import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/automations/admin-client';
import { isUuid } from '@/lib/api/v1/pagination';
import { getT } from '@/lib/i18n/translate';

const t = getT('Api');

// Delete a conversation and its cascaded messages/reactions.
// Restricted to account `admin` and `owner` roles, scoped by `account_id`.
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  let ctx;
  try {
    ctx = await requireRole('admin');
  } catch (err) {
    return toErrorResponse(err);
  }

  if (!isUuid(id)) {
    return NextResponse.json({ error: t('common.notFound') }, { status: 404 });
  }

  const admin = supabaseAdmin();

  // `deals.conversation_id` does not have ON DELETE SET NULL in the schema,
  // so unlink any deals pointing at this conversation first.
  const { error: dealErr } = await admin
    .from('deals')
    .update({ conversation_id: null })
    .eq('conversation_id', id)
    .eq('account_id', ctx.accountId);

  if (dealErr) {
    return NextResponse.json({ error: dealErr.message }, { status: 500 });
  }

  const { data: deleted, error } = await admin
    .from('conversations')
    .delete()
    .eq('id', id)
    .eq('account_id', ctx.accountId)
    .select('id')
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!deleted) {
    return NextResponse.json({ error: t('common.notFound') }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
