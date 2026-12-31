"use client";
import { useEffect, useState } from "react";
import { PageTitle, Card } from "@/components/ui";
import type { SiteConfig } from "@/lib/site";

type Pkg = { name: string; sms: string; priceTl: string };
const num = (v: string) => Number(v.trim().replace(",", "."));

export default function SiteAyarlariPage() {
  const [f, setF] = useState<{ unitPrice: string; telegram: string; email: string; phone: string; packages: Pkg[] } | null>(null);
  const [applyToPanel, setApply] = useState(true);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/panel/admin/site").then((r) => r.json()).then((j) => {
      if (!j.success) return setMsg(j.message);
      const c: SiteConfig = j.data;
      setF({
        unitPrice: String(c.unitPrice), telegram: c.telegram, email: c.email, phone: c.phone,
        packages: c.packages.map((p) => ({ name: p.name, sms: String(p.sms), priceTl: p.priceTl === null ? "" : String(p.priceTl) })),
      });
    }).catch(() => setMsg("Ayarlar yüklenemedi."));
  }, []);

  if (!f) return <div><PageTitle>Site Ayarları</PageTitle><p className="text-sm">{msg || "Yükleniyor…"}</p></div>;

  const setPkg = (i: number, patch: Partial<Pkg>) => setF({ ...f, packages: f.packages.map((p, n) => (n === i ? { ...p, ...patch } : p)) });

  const save = async () => {
    setBusy(true); setMsg("");
    const body = {
      ...f, applyToPanel, unitPrice: num(f.unitPrice),
      packages: f.packages.map((p) => ({ name: p.name, sms: num(p.sms), priceTl: p.priceTl.trim() ? num(p.priceTl) : null })),
    };
    try {
      const r = await fetch("/api/panel/admin/site", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      setMsg((await r.json()).message);
    } catch {
      setMsg("Kaydedilemedi, bağlantınızı kontrol edin.");
    }
    setBusy(false);
  };

  const input = (label: string, value: string, onChange: (v: string) => void, placeholder = "") => (
    <label className="block">
      <span className="label">{label}</span>
      <input className="input" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </label>
  );

  return (
    <div>
      <PageTitle>Site Ayarları</PageTitle>
      <Card className="mb-4">
        <h3 className="font-bold mb-3">İletişim Bilgileri</h3>
        <div className="grid md:grid-cols-3 gap-3">
          {input("Telegram kullanıcı adı", f.telegram, (v) => setF({ ...f, telegram: v }))}
          {input("E-posta", f.email, (v) => setF({ ...f, email: v }))}
          {input("Telefon (boşsa gösterilmez)", f.phone, (v) => setF({ ...f, phone: v }))}
        </div>
      </Card>
      <Card className="mb-4">
        <h3 className="font-bold mb-3">Fiyatlar</h3>
        <div className="max-w-xs mb-2">{input("SMS birim fiyatı (TL)", f.unitPrice, (v) => setF({ ...f, unitPrice: v }))}</div>
        <label className="flex items-center gap-2 text-[13px] mb-4">
          <input type="checkbox" checked={applyToPanel} onChange={(e) => setApply(e.target.checked)} />
          Bu fiyatı paneldeki varsayılan satış fiyatına da uygula
        </label>
        {f.packages.map((p, i) => (
          <div key={i} className="grid md:grid-cols-3 gap-3 mb-3">
            {input("Paket adı", p.name, (v) => setPkg(i, { name: v }))}
            {input("SMS adedi", p.sms, (v) => setPkg(i, { sms: v }))}
            {input("Paket fiyatı (TL)", p.priceTl, (v) => setPkg(i, { priceTl: v }), "boş = adet × birim fiyat")}
          </div>
        ))}
      </Card>
      <button onClick={save} disabled={busy} className="btn-primary px-6 py-2.5 text-sm">{busy ? "Kaydediliyor…" : "Kaydet"}</button>
      {msg && <p className="text-sm mt-3" role="status">{msg}</p>}
    </div>
  );
}
