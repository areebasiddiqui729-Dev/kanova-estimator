// Deletes the caller's account. If they are the only member of their business, the business and all its
// data (quotes, price list, estimate log, requests) go too via ON DELETE CASCADE. Required by the Play Store
// and expected under the Australian Privacy Act.
import { withSupabase } from 'npm:@supabase/server@1';

const error = (status: number, message: string) => Response.json({ error: message }, { status });

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
    if (req.method !== 'POST') return error(405, 'Use POST');
    const userId = ctx.userClaims?.id;
    if (!userId) return error(401, 'Not signed in');

    const admin = ctx.supabaseAdmin;

    const { data: memberships, error: mErr } = await admin
      .from('business_members')
      .select('business_id')
      .eq('user_id', userId);
    if (mErr) return error(500, 'Could not look up your business');

    for (const { business_id } of memberships ?? []) {
      const { count } = await admin
        .from('business_members')
        .select('user_id', { count: 'exact', head: true })
        .eq('business_id', business_id);
      if (count === 1) {
        const { error: bErr } = await admin.from('businesses').delete().eq('id', business_id);
        if (bErr) {
          console.error('business delete failed', bErr.message);
          return error(500, 'Could not delete your business data');
        }
      }
    }

    const { error: uErr } = await admin.auth.admin.deleteUser(userId);
    if (uErr) {
      console.error('user delete failed', uErr.message);
      return error(500, 'Could not delete your account');
    }
    return Response.json({ deleted: true });
  }),
};
