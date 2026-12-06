-- Telefonun verdiği izinler (arama süzme / yönlendirme, konum)
alter table orbit.device_status add column if not exists caps jsonb;
