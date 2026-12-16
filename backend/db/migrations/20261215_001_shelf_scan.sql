-- Shelf scan jobs: bulk identification of books from shelf photos.
-- Photos are private processing inputs, deleted after the job; only spine crops are kept.

CREATE TABLE shelf_scan_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_uuid UUID NOT NULL,
    shelf_id INTEGER REFERENCES shelves(id) ON DELETE SET NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'processing',
    photo_count INTEGER NOT NULL DEFAULT 0,
    result_summary JSONB,
    error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at TIMESTAMPTZ
);

CREATE INDEX idx_shelf_scan_jobs_owner ON shelf_scan_jobs(owner_uuid);

CREATE TABLE shelf_scan_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id UUID NOT NULL REFERENCES shelf_scan_jobs(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    crop_path TEXT NOT NULL,
    photo_index INTEGER NOT NULL,
    box JSONB,
    reading JSONB,
    match JSONB,
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    dedupe_key VARCHAR(500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_shelf_scan_items_job ON shelf_scan_items(job_id);
