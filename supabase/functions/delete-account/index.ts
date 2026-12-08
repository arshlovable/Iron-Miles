// Permanently deletes the authenticated user's Iron Miles account and all
// associated data (Google Play account-deletion compliance).
//
// Identity comes ONLY from the caller's own JWT (Authorization header) —
// never from a client-supplied user id — so a user can only delete their
// own account.
//
// Deleting the auth.users row cascades (via FK ON DELETE CASCADE, see
// supabase/migrations/20260913010000_account_deletion_cascades.sql) through:
//   profiles -> generated_workouts -> generated_workout_exercises
//   profiles -> workout_sessions
//   profiles -> iron_miles_log
//   profiles -> saved_workouts -> saved_workout_exercises
//   auth.users -> fuel_logs
// No RevenueCat or Google Play billing changes are made here.

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function jsonResponse(status: number, payload: Record<string, unknown>) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders },
  });
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse(405, { error: "Method not allowed. Use POST." });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      return jsonResponse(500, { error: "Supabase function secrets are not configured." });
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonResponse(401, { error: "Missing Authorization header." });
    }

    // Identify the caller strictly from their own access token.
    const callerClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: userError } = await callerClient.auth.getUser();
    if (userError || !userData?.user) {
      return jsonResponse(401, { error: "Invalid or expired session." });
    }

    const userId = userData.user.id;

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Hard delete (not soft delete) so the row is actually removed and the
    // FK cascades fire.
    const { error: deleteError } = await adminClient.auth.admin.deleteUser(userId, false);
    if (deleteError) {
      console.error("delete-account: auth.admin.deleteUser failed", deleteError);
      return jsonResponse(500, {
        error: "Failed to delete account.",
        details: deleteError.message,
      });
    }

    return jsonResponse(200, { success: true, deleted_user_id: userId });
  } catch (error) {
    console.error("delete-account function error", error);
    return jsonResponse(500, {
      error: "Unexpected error while deleting account.",
      details: error instanceof Error ? error.message : String(error),
    });
  }
});
