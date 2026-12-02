CREATE TABLE IF NOT EXISTS moduleLessons(
    lessonID INT PRIMARY KEY,
    pageType TEXT NOT NULL DEFAULT 'activity' CHECK (pageType = 'activity'),
    content JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(content) = 'array'),
    createdBy INT NOT NULL REFERENCES users(userID),
    createdAt TIMESTAMPTZ NOT NULL DEFAULT now(),
    updatedAt TIMESTAMPTZ NOT NULL DEFAULT now(), FOREIGN KEY (lessonID, pageType)
        REFERENCES modulePages(modulePageID, pageType)
);

CREATE TABLE IF NOT EXISTS lessonFiles(
    fileID SERIAL PRIMARY KEY,
    uploadID TEXT,
    moduleID INT NOT NULL REFERENCES modules(moduleID),
    lessonID INT REFERENCES moduleLessons(lessonID),
    s3Key TEXT NOT NULL UNIQUE,
    fileName TEXT NOT NULL,
    contentType TEXT NOT NULL CHECK(contentType IN ('application/pdf', 'video/mp4', 'video/webm')),
    -- PDFs up to 100 mb, videos up to 500 mb. must match limits in s3.js, lessons.js, and frontend
    sizeBytes BIGINT NOT NULL CONSTRAINT lessonfiles_size_limit CHECK(
        sizeBytes > 0 AND (
            (contentType = 'application/pdf' AND sizeBytes <= 104857600)
            OR (contentType IN ('video/mp4', 'video/webm') AND sizeBytes <= 524288000)
        )
    ),
    uploadedBy INT NOT NULL REFERENCES users(userID),
    uploaded BOOLEAN NOT NULL DEFAULT FALSE,
    createdAt TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS lessonFiles_lessonID_idx ON lessonFiles (lessonID);