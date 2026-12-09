-- Validation issues shown in the preview (empty = clean).
alter table recipients add column issues text[] default '{}';
