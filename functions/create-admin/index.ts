// @ts-nocheck 
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    // Qualquer pessoa logada no painel pode criar contas.
    const authHeader = req.headers.get("Authorization") || "";
    const caller = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
    const { data: { user }, error: authError } = await caller.auth.getUser();
    if (authError || !user) return json({ error: "Não autenticado. Saia do painel e entre de novo." }, 401);

    const body = await req.json();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!email || password.length < 8) return json({ error: "Informe um e-mail e uma senha com pelo menos 8 caracteres." }, 400);

    const adminDb = createClient(url, service);
    const { data, error } = await adminDb.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) {
      const m = error.message || "";
      if (/already|registered|exists/i.test(m)) return json({ error: "Esse e-mail já tem conta." }, 400);
      return json({ error: m || "Não foi possível criar a conta." }, 400);
    }

    const { error: insertError } = await adminDb.from("admins").upsert({ user_id: data.user.id, email });
    if (insertError) {
      await adminDb.auth.admin.deleteUser(data.user.id);
      return json({ error: insertError.message }, 400);
    }
    return json({ success: true, user: { id: data.user.id, email } });
  } catch (e) {
    return json({ error: (e as Error).message || "Erro interno" }, 400);
  }
});