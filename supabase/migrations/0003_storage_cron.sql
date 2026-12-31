-- WOLTSMS - Storage bucket'ları + pg_cron zamanlayıcıları (pg_net ile)
-- Supabase Dashboard > Database > Extensions'dan pg_cron ve pg_net'i etkinleştirin.

-- ===================== Storage bucket'ları =====================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('receipts', 'receipts', false, 5242880, array['image/jpeg','image/png','image/webp','application/pdf']),
  ('imports',  'imports',  false, 26214400, array['text/csv','text/plain','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']),
  ('exports',  'exports',  false, 52428800, array['text/csv','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do nothing;

-- Bucket politikaları: kullanıcı yalnızca kendi klasöründe (folder = user_id/...)
drop policy if exists receipts_owner_select on storage.objects;
create policy receipts_owner_select on storage.objects for select
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text or public.is_admin());

drop policy if exists receipts_owner_insert on storage.objects;
create policy receipts_owner_insert on storage.objects for insert
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists imports_owner_select on storage.objects;
create policy imports_owner_select on storage.objects for select
  using (bucket_id = 'imports' and (storage.foldername(name))[1] = auth.uid()::text or public.is_admin());

drop policy if exists imports_owner_insert on storage.objects;
create policy imports_owner_insert on storage.objects for insert
  with check (bucket_id = 'imports' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists exports_owner_select on storage.objects;
create policy exports_owner_select on storage.objects for select
  using (bucket_id = 'exports' and (storage.foldername(name))[1] = auth.uid()::text or public.is_admin());

drop policy if exists exports_owner_insert on storage.objects;
create policy exports_owner_insert on storage.objects for insert
  with check (bucket_id = 'exports' and (storage.foldername(name))[1] = auth.uid()::text);

-- ===================== eklentiler =====================
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
create extension if not exists supabase_vault with schema vault;

-- ===================== worker ayarları (Vault) =====================
-- AŞAĞIDAKİ İKİ DEĞERİ DEĞİŞTİRİN, sonra dosyayı çalıştırın.
--   adres  : sitenizin yayın adresi (sonunda / olmadan)
--   anahtar: Vercel'deki CRON_SECRET ile birebir aynı değer
do $do$
declare
  r record;
  v_id uuid;
begin
  for r in
    select * from (values
      ('woltsms_app_url',     'https://SITE-ADRESINIZ.vercel.app'),
      ('woltsms_cron_secret', 'CRON_SECRET_DEGERINIZ')
    ) as t(name, val)
  loop
    -- değiştirilmemiş örnek değer, daha önce kaydedilenin üzerine yazılmaz
    if r.val like '%SITE-ADRESINIZ%' or r.val = 'CRON_SECRET_DEGERINIZ' then
      raise warning '% ayarlanmadı: örnek değeri değiştirip dosyayı tekrar çalıştırın', r.name;
      continue;
    end if;
    select id into v_id from vault.secrets where name = r.name;
    if v_id is null then
      perform vault.create_secret(r.val, r.name);
    else
      perform vault.update_secret(v_id, r.val);
    end if;
  end loop;
end $do$;

-- ===================== pg_cron zamanlayıcıları =====================
-- 1) Dakikalık worker çağrısı
select cron.schedule(
  'woltsms-worker-every-minute',
  '* * * * *',
  $cron$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'woltsms_app_url') || '/api/internal/worker',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'woltsms_cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 25000
  );
  $cron$
);

-- 2) Süresi dolan kredi talepleri (15 dk)
select cron.schedule('woltsms-expire-topups', '*/15 * * * *',
  $cron$ select public.rpc_expire_topups(); $cron$);

-- 3) Pencere dışı gönderim temizliği (5 dk)
select cron.schedule('woltsms-cancel-out-of-window', '*/5 * * * *',
  $cron$ select public.rpc_cancel_out_of_window(); $cron$);

-- 4) KVKK mesaj temizliği (her gece 03:10 Türkiye saati)
select cron.schedule('woltsms-retention-cleanup', '10 0 * * *',
  $cron$
  do $job$
  declare v_days int;
  begin
    select value::int into v_days from public.system_settings where key = 'message_retention_days';
    if coalesce(v_days, 0) > 0 then
      delete from public.sms_messages where created_at < now() - make_interval(days => v_days);
      delete from public.sent_message_history where created_at < now() - make_interval(days => v_days);
      delete from public.webhook_logs where created_at < now() - make_interval(days => 30);
      delete from public.rate_limits where window_start < now() - interval '2 hours';
    end if;
  end $job$;
  $cron$);

-- 5-6) 0004 dosyası, pg_cron kapalıyken bu iki görevi atlamıştı; fonksiyon/tablo varsa eklenir
do $do$
begin
  if to_regprocedure('public.rpc_requeue_stuck(integer)') is not null then
    perform cron.schedule('woltsms-requeue-stuck', '*/5 * * * *',
      $c$ select public.rpc_requeue_stuck(10); $c$);
  end if;
  if to_regclass('public.idempotency_keys') is not null then
    perform cron.schedule('woltsms-idempotency-cleanup', '20 0 * * *',
      $c$ delete from public.idempotency_keys where created_at < now() - interval '48 hours'; $c$);
  end if;
end $do$;

-- Kontrol:
--   select jobname, schedule, active from cron.job order by jobname;
