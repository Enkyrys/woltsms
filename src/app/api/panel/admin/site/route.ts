import { z } from "zod";
import { getSession } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { ok, unauthorized, forbidden, badRequest } from "@/lib/api-response";
import { SITE_SETTINGS_KEY } from "@/lib/site";
import { getSiteConfig } from "@/lib/site-server";

export const runtime = "nodejs";

// Ana sayfa fiyat ve iletişim ayarları — yalnızca admin.
const Schema = z.object({
  unitPrice: z.number({ invalid_type_error: "Birim fiyat sayı olmalı." }).positive("Birim fiyat 0'dan büyük olmalı.").max(1000),
  telegram: z.string().trim()
    .transform((v) => v.replace(/^(https?:\/\/)?t\.me\//i, "").replace(/^@/, ""))
    .pipe(z.string().regex(/^[A-Za-z0-9_]{4,32}$/, "Telegram kullanıcı adı geçersiz.")),
  email: z.string().trim().email("Geçerli bir e-posta girin."),
  phone: z.string().trim().max(25).regex(/^[0-9+()\s-]*$/, "Telefon numarası geçersiz."),
  packages: z.array(z.object({
    name: z.string().trim().min(1, "Paket adı boş olamaz.").max(40),
    sms: z.number().int("SMS adedi tam sayı olmalı.").positive("SMS adedi 0'dan büyük olmalı."),
    priceTl: z.number().positive("Paket fiyatı 0'dan büyük olmalı.").nullable(),
  })).min(1).max(6),
  applyToPanel: z.boolean(),
});

export async function GET() {
  const s = await getSession();
  if (!s) return unauthorized();
  if (!s.isAdmin) return forbidden();
  return ok(await getSiteConfig());
}

export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return unauthorized();
  if (!s.isAdmin) return forbidden();
  const parsed = Schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return badRequest(parsed.error.errors[0]?.message || "Geçersiz istek.");
  const { applyToPanel, ...config } = parsed.data;
  const admin = createAdminClient();
  const fail = (message: string) => Response.json({ success: false, code: 500, message }, { status: 500 });

  const { error } = await admin.from("system_settings")
    .upsert({ key: SITE_SETTINGS_KEY, value: JSON.stringify(config) }, { onConflict: "key" });
  if (error) return fail(error.message);

  // panelin varsayılan satış fiyatı (bayiye özel fiyatlar değişmez)
  if (applyToPanel) {
    const { error: e1 } = await admin.from("pricing").update({ unit_price: config.unitPrice }).is("user_id", null);
    if (e1) return fail(e1.message);
    const { error: e2 } = await admin.from("system_settings")
      .upsert({ key: "default_unit_price", value: String(config.unitPrice) }, { onConflict: "key" });
    if (e2) return fail(e2.message);
  }
  await admin.from("audit_logs").insert({ actor_id: s.id, action: "settings.site", payload: { ...config, applyToPanel } as never });
  return ok({ saved: true }, "Site ayarları kaydedildi.");
}
