-- Rollback for 202612290006_add_dns_tls_cdn_curated_course.sql
delete from public.courses where slug = 'dns-tls-cdn-en' and visibility = 'curated';
