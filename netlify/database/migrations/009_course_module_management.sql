-- Persist administrator-managed module details and archive state.
ALTER TABLE modules
  ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';

ALTER TABLE modules
  ADD COLUMN IF NOT EXISTS archived BOOLEAN NOT NULL DEFAULT FALSE;

-- Keep the starter course available on a new database. Existing module records
-- are left untouched, including their visibility settings and course content.
INSERT INTO modules (moduleID, name) VALUES
  (1, 'Welcome to tree stewardship'),
  (2, 'Tree identification'),
  (3, 'Getting to know your soil'),
  (4, 'Choosing the right tree'),
  (5, 'Planting with purpose'),
  (6, 'Water-wise care'),
  (7, 'Capturing rainwater'),
  (8, 'Mulch and healthy roots'),
  (9, 'Pruning fundamentals'),
  (10, 'Recognizing tree stress'),
  (11, 'Trees and community'),
  (12, 'Your stewardship journey')
ON CONFLICT (moduleID) DO NOTHING;

SELECT setval(
  pg_get_serial_sequence('modules', 'moduleid'),
  COALESCE((SELECT MAX(moduleID) FROM modules), 1),
  EXISTS (SELECT 1 FROM modules)
);

CREATE UNIQUE INDEX IF NOT EXISTS modules_name_case_insensitive_unique
  ON modules (LOWER(name));

