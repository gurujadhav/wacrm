import { supabaseAdmin } from '@/lib/flows/admin-client'
import { decrypt } from '@/lib/whatsapp/encryption'
import { verifyPhoneNumber } from '@/lib/whatsapp/meta-api'
import { CHECK_TIMEOUT_MS, type CheckStatus } from './public'

// A few numbers, so one account's expired token does not show Meta as down.
const SAMPLE_SIZE = 3

/**
 * Can WACRM reach the Meta Graph API with its configured WhatsApp credentials?
 * 'ok' when any sampled connected number answers. Ids, tokens and errors stay here.
 */
export async function metaCheck(): Promise<CheckStatus> {
  const { data, error } = await supabaseAdmin()
    .from('whatsapp_config')
    .select('phone_number_id, access_token')
    .eq('status', 'connected')
    .not('phone_number_id', 'is', null)
    .order('updated_at', { ascending: false })
    .limit(SAMPLE_SIZE)
    .abortSignal(AbortSignal.timeout(CHECK_TIMEOUT_MS))
  if (error || !data?.length) return 'down'

  try {
    await Promise.any(
      data.map(async (row) =>
        verifyPhoneNumber({
          phoneNumberId: row.phone_number_id as string,
          accessToken: decrypt(row.access_token as string),
        }),
      ),
    )
    return 'ok'
  } catch {
    return 'down'
  }
}
