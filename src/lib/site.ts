// Ana sayfa ayarlarının tipi ve varsayılanları.
// Güncel değerler Panel > Site Ayarları'ndan girilir ve system_settings tablosunda saklanır.

export type SitePackage = { name: string; sms: number; priceTl: number | null };
export type SiteConfig = {
  unitPrice: number; // SMS başına TL
  telegram: string; // @ işaretsiz kullanıcı adı
  email: string;
  phone: string;
  packages: SitePackage[];
};

export const SITE = { name: "WOLTSMS" } as const;
export const SITE_SETTINGS_KEY = "site_config";

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  unitPrice: 0.4,
  telegram: "WoltSmsAdmin",
  email: "Enkyryyss@gmail.com",
  phone: "",
  packages: [
    { name: "Mini Paket", sms: 10_000, priceTl: null },
    { name: "Standart Paket", sms: 500_000, priceTl: null },
    { name: "Premium Paket", sms: 1_000_000, priceTl: null },
  ],
};

export const telegramUrl = (c: SiteConfig) => `https://t.me/${c.telegram}`;
export const telHref = (phone: string) => `tel:${phone.replace(/[^0-9+]/g, "")}`;

// özel paket fiyatı girilmediyse: adet × birim fiyat
export const packagePriceTl = (p: SitePackage, unitPrice: number) =>
  p.priceTl ?? Math.round(p.sms * unitPrice * 100) / 100;

export const tl = (n: number, digits = 0) =>
  n.toLocaleString("tr-TR", { minimumFractionDigits: digits, maximumFractionDigits: Math.max(digits, 2) });
