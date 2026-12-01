-- Tek seferlik veri düzeltmesi (uygulandı): Sabah Bölümü 07:10'da biter (Tam Kilitli ile çakışmasın);
-- Canva / ibisPaint X → Yaratıcı, Temu / Kleinanzeigen → Alışveriş grubu
update orbit.profile_sections set end_time = '07:10' where name = 'Sabah Bölümü' and end_time = '07:20';
