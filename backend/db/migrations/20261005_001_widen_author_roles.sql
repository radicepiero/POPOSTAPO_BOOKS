-- Widen author_roles.role/name_ita and referencing columns:
-- external sources (Google Books) return long/compound role strings
ALTER TABLE works_authors ALTER COLUMN role TYPE VARCHAR(50);
ALTER TABLE editions_authors ALTER COLUMN role TYPE VARCHAR(50);
ALTER TABLE edition_contents ALTER COLUMN role TYPE VARCHAR(50);
ALTER TABLE author_roles ALTER COLUMN role TYPE VARCHAR(50);
ALTER TABLE author_roles ALTER COLUMN name_ita TYPE VARCHAR(50);
