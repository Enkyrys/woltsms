import { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_SITE_CONFIG, SITE_SETTINGS_KEY, type SiteConfig } from "@/lib/site";

// Yalnızca sunucuda kullanılır. Veritabanına ulaşılamazsa varsayılanlar döner.
export async function getSiteConfig(): Promise<SiteConfig> {
  try {
    const { data } = await createAdminClient()
      .from("system_settings").select("value").eq("key", SITE_SETTINGS_KEY).maybeSingle();
    if (data?.value) return { ...DEFAULT_SITE_CONFIG, ...(JSON.parse(data.value) as Partial<SiteConfig>) };
  } catch (e) {
    console.error("site ayarları okunamadı", e);
  }
  return DEFAULT_SITE_CONFIG;
}
