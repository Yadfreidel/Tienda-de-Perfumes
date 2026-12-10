import { z } from "zod";
import { displayAnnouncement } from "@/features/anuncios/model";
import { isSupabaseConfigured } from "@/lib/env";
import { getServerSupabase } from "@/lib/supabase/server";

const requestSchema = z.object({
  guest: z.array(z.uuid()).max(10000).default([]),
  viewed: z.array(z.uuid()).max(250).default([]),
  account: z.uuid().nullable().optional(),
  select: z.boolean(),
});
const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  if (!isSupabaseConfigured) return Response.json({ ad: null, account: null }, { headers });
  if (request.headers.get("sec-fetch-site") === "cross-site") return new Response(null, { status: 403 });
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return new Response(null, { status: 415 });
  }
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });

  const { viewed, guest, account } = parsed.data;
  const supabase = await getServerSupabase();
  const { data: claims } = await supabase.auth.getClaims();
  const user = claims?.claims?.sub ?? null;
  const ownViews = user && account === user ? viewed : [];
  const seenIds = [...new Set([...guest, ...ownViews])];
  for (let offset = 0; user && offset < seenIds.length; offset += 250) {
    const { error } = await supabase.from("announcement_views").upsert(
      seenIds.slice(offset, offset + 250).map((announcement_id) => ({ announcement_id })),
      {
        onConflict: "user_id,announcement_id",
        ignoreDuplicates: true,
      },
    );
    if (error) return new Response(null, { status: 503, headers });
  }
  if (!parsed.data.select) return Response.json({ account: user }, { headers });

  const { data, error } = await supabase.rpc("next_announcement", { p_seen: seenIds });
  if (error) return new Response(null, { status: 503, headers });
  const ad = displayAnnouncement.safeParse(data);
  return Response.json({ ad: ad.success ? ad.data : null, account: user }, { headers });
}
