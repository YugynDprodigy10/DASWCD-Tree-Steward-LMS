CREATE TABLE IF NOT EXISTS courseMaterials (
    materialID SERIAL PRIMARY KEY,
    moduleID INTEGER NOT NULL REFERENCES modules(moduleID) ON DELETE CASCADE,
    title VARCHAR(150) NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    content JSONB NOT NULL DEFAULT '[]'::jsonb,
    published BOOLEAN NOT NULL DEFAULT FALSE,
    createdBy INTEGER NOT NULL REFERENCES users(userID),
    createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updatedAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS course_materials_module_published_idx
    ON courseMaterials (moduleID, published, materialID);
