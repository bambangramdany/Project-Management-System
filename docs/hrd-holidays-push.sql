-- ============================================================
-- Kirim kalender Hari Libur aplikasi HRD ke aplikasi Project Management (PM)
-- ------------------------------------------------------------
-- PM memakai kalender ini untuk Morning Briefing, check-in, pengingat, dan skor.
-- Dikirim setiap ada perubahan di menu Hari Libur, ditambah pencocokan tiap hari 05.15 WIB.
--
-- Jalankan di: Supabase aplikasi HRD → SQL Editor (idempotent, aman diulang).
-- Jalankan SETELAH aplikasi PM versi penerima sudah tayang.
-- Memakai secret yang sama dengan kiriman cuti (pm_absence_secret), tidak perlu secret baru.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pg_net;
CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE OR REPLACE FUNCTION push_holidays_to_pm()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_secret text;
  v_today  date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
  v_from   date := date_trunc('year', v_today::timestamp)::date;
  v_to     date := (date_trunc('year', v_today::timestamp) + interval '3 years - 1 day')::date;
  v_rows   jsonb;
BEGIN
  SELECT decrypted_secret INTO v_secret FROM vault.decrypted_secrets WHERE name = 'pm_absence_secret';
  IF v_secret IS NULL THEN
    RAISE EXCEPTION 'Secret pm_absence_secret belum diisi di Vault';
  END IF;

  -- Hanya perusahaan yang punya karyawan @watermark.co.id; satu baris per tanggal
  SELECT jsonb_agg(jsonb_build_object('date', to_char(t.date, 'YYYY-MM-DD'), 'name', t.name, 'type', t.type))
  INTO v_rows
  FROM (
    SELECT DISTINCT ON (h.date) h.date, h.name, h.type
    FROM holidays h
    WHERE COALESCE(h.is_active, true)
      AND h.date BETWEEN v_from AND v_to
      AND h.company_id IN (SELECT e.company_id FROM employees e
                           WHERE lower(e.email) LIKE '%@watermark.co.id')
    ORDER BY h.date, (h.type = 'national') DESC
  ) t;

  IF v_rows IS NULL THEN
    RETURN NULL;  -- tidak ada data: jangan kosongkan kalender PM
  END IF;

  RETURN net.http_post(
    url     := 'https://team.watermark.co.id/api/integrations/hrd-holidays',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-hrd-secret', v_secret),
    body    := jsonb_build_object('from', v_from, 'to', v_to, 'holidays', v_rows),
    timeout_milliseconds := 20000
  );
END;
$$;

REVOKE ALL ON FUNCTION push_holidays_to_pm() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION trg_push_holidays_to_pm()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  BEGIN
    PERFORM push_holidays_to_pm();
  EXCEPTION WHEN OTHERS THEN
    -- Perubahan libur tetap tersimpan; pencocokan pagi akan mengejar
    RAISE WARNING 'Kirim hari libur ke PM gagal: %', SQLERRM;
  END;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION trg_push_holidays_to_pm() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS push_holidays_to_pm ON holidays;
CREATE TRIGGER push_holidays_to_pm
  AFTER INSERT OR UPDATE OR DELETE ON holidays
  FOR EACH STATEMENT EXECUTE FUNCTION trg_push_holidays_to_pm();

SELECT cron.unschedule('push-holidays-to-pm')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'push-holidays-to-pm');

SELECT cron.schedule('push-holidays-to-pm', '15 22 * * *', $job$SELECT push_holidays_to_pm();$job$);

-- Kirim pertama kali, lalu cek hasilnya beberapa detik kemudian (status_code 200 = diterima)
SELECT push_holidays_to_pm();
-- SELECT id, status_code, content::text, created FROM net._http_response ORDER BY created DESC LIMIT 3;
