/**
 * Headers for Supabase's admin APIs (auth admin, Storage). New secret keys (sb_secret_...)
 * aren't JWTs: they go in `apikey` only, and Supabase signs the request for us. Legacy
 * service_role keys are JWTs and go in both.
 */
export function supabaseHeaders(serviceRoleKey: string): Record<string, string> {
  return serviceRoleKey.startsWith('sb_')
    ? { apikey: serviceRoleKey }
    : { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` };
}
