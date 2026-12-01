-- Odak profilleri kaldırıldı (uygulandı): sayaç ve görevler telefonu odak profiliyle kısıtlamaz.
-- Tablo veri kaybı olmasın diye duruyor; bağlantılar temizlendi.
update orbit.activities set default_focus_id = null where default_focus_id is not null;
update orbit.tasks set orbit_focus_profile_id = null where orbit_focus_profile_id is not null;
