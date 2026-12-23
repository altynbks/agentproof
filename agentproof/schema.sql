CREATE TABLE IF NOT EXISTS purchase_orders (
    po_number TEXT PRIMARY KEY,
    supplier TEXT NOT NULL,
    amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0)
) STRICT;

CREATE TABLE IF NOT EXISTS batches (
    id INTEGER PRIMARY KEY,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    agent_report TEXT,
    status TEXT NOT NULL DEFAULT 'unconfirmed'
        CHECK (status IN ('unconfirmed', 'confirmed'))
) STRICT;

CREATE TABLE IF NOT EXISTS documents (
    batch_id INTEGER NOT NULL REFERENCES batches(id),
    source_file TEXT NOT NULL,
    retry_count INTEGER NOT NULL DEFAULT 0 CHECK (retry_count IN (0, 1)),
    PRIMARY KEY (batch_id, source_file)
) STRICT;

-- A document can be in the input manifest even if its register write was lost.
CREATE TABLE IF NOT EXISTS register_entries (
    batch_id INTEGER NOT NULL,
    source_file TEXT NOT NULL,
    invoice_number TEXT,
    supplier TEXT,
    amount_cents INTEGER CHECK (amount_cents >= 0),
    po_number TEXT,
    disposition TEXT NOT NULL CHECK (disposition IN ('draft', 'review')),
    review_reason TEXT,
    decision TEXT CHECK (decision IN ('approved', 'rejected')),
    decided_at TEXT,
    PRIMARY KEY (batch_id, source_file),
    FOREIGN KEY (batch_id, source_file) REFERENCES documents(batch_id, source_file),
    CHECK ((decision IS NULL) = (decided_at IS NULL)),
    CHECK ((disposition = 'draft' AND invoice_number IS NOT NULL AND supplier IS NOT NULL
            AND amount_cents IS NOT NULL AND po_number IS NOT NULL
            AND review_reason IS NULL AND decision IS NULL)
        OR (disposition = 'review' AND length(trim(coalesce(review_reason, ''))) > 0))
) STRICT;

CREATE INDEX IF NOT EXISTS register_invoice ON register_entries(supplier, invoice_number);
