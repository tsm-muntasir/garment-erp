-- =============================================================================
-- GARMENT ERP SAAS — MASTER DATA SCHEMA
-- Database: PostgreSQL 15
-- Strategy: Multi-tenant, Row-Level Security, UUID primary keys
-- Author: Database Architect
-- =============================================================================

-- =============================================================================
-- EXTENSIONS
-- =============================================================================
CREATE EXTENSION IF NOT EXISTS "pgcrypto";   -- gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS "pg_trgm";    -- trigram index for ILIKE search

-- =============================================================================
-- CUSTOM ENUM TYPES
-- =============================================================================

CREATE TYPE plan_type_enum       AS ENUM ('starter', 'professional', 'enterprise');
CREATE TYPE user_role_enum       AS ENUM ('admin', 'merchandiser', 'production_manager', 'qc_officer', 'finance', 'hr', 'store_manager');
CREATE TYPE payment_terms_enum   AS ENUM ('LC', 'TT', 'DP');
CREATE TYPE supplier_type_enum   AS ENUM ('fabric', 'trim', 'both');
CREATE TYPE style_category_enum  AS ENUM ('woven', 'knit');
CREATE TYPE gender_enum          AS ENUM ('men', 'women', 'kids', 'unisex');
CREATE TYPE style_status_enum    AS ENUM ('active', 'development', 'discontinued');
CREATE TYPE colorway_status_enum AS ENUM ('pending', 'approved', 'rejected');
CREATE TYPE bom_item_type_enum   AS ENUM ('fabric', 'lining', 'interlining', 'button', 'zipper', 'label', 'thread', 'other');
CREATE TYPE uom_enum             AS ENUM ('meter', 'kg', 'pcs', 'yard', 'dozen');

-- =============================================================================
-- SEQUENCE HELPERS
-- Per-tenant auto-code sequences are managed via a dedicated sequences table
-- and a helper function, avoiding global serial collisions across tenants.
-- =============================================================================

CREATE TABLE tenant_sequences (
    tenant_id   UUID        NOT NULL,
    seq_key     TEXT        NOT NULL,   -- e.g. 'buyer_code', 'supplier_code', 'style_code'
    last_value  INTEGER     NOT NULL DEFAULT 0,
    PRIMARY KEY (tenant_id, seq_key)
);

-- Function: get_next_seq(tenant_id, seq_key) → next integer, thread-safe
CREATE OR REPLACE FUNCTION get_next_seq(
    p_tenant_id UUID,
    p_seq_key   TEXT
) RETURNS INTEGER
LANGUAGE plpgsql AS $$
DECLARE
    v_next INTEGER;
BEGIN
    INSERT INTO tenant_sequences (tenant_id, seq_key, last_value)
    VALUES (p_tenant_id, p_seq_key, 1)
    ON CONFLICT (tenant_id, seq_key)
    DO UPDATE SET last_value = tenant_sequences.last_value + 1
    RETURNING last_value INTO v_next;
    RETURN v_next;
END;
$$;

-- =============================================================================
-- 1. TENANTS
-- Top-level table. No tenant_id FK on this table (it IS the tenant).
-- =============================================================================

CREATE TABLE tenants (
    id           UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    name         TEXT          NOT NULL,
    subdomain    TEXT          NOT NULL UNIQUE,
    plan_type    plan_type_enum NOT NULL DEFAULT 'starter',
    is_active    BOOLEAN       NOT NULL DEFAULT TRUE,
    created_at   TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ   NOT NULL DEFAULT NOW(),

    CONSTRAINT tenants_subdomain_format CHECK (subdomain ~ '^[a-z0-9-]+$')
);

CREATE INDEX idx_tenants_subdomain ON tenants (subdomain);
CREATE INDEX idx_tenants_is_active ON tenants (is_active);

COMMENT ON TABLE tenants IS 'Top-level tenant registry. One row per subscribed company.';
COMMENT ON COLUMN tenants.subdomain IS 'Used for tenant routing: {subdomain}.garment-erp.com';

-- =============================================================================
-- 2. USERS
-- =============================================================================

CREATE TABLE users (
    id              UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID            NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
    email           TEXT            NOT NULL,
    password_hash   TEXT            NOT NULL,
    full_name       TEXT            NOT NULL,
    role            user_role_enum  NOT NULL DEFAULT 'merchandiser',
    is_active       BOOLEAN         NOT NULL DEFAULT TRUE,
    is_deleted      BOOLEAN         NOT NULL DEFAULT FALSE,
    last_login_at   TIMESTAMPTZ,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    created_by      UUID,   -- nullable on first admin (bootstrapping)

    CONSTRAINT users_email_lower CHECK (email = lower(email))
);

-- Email must be unique per tenant (same email can exist in different tenants)
CREATE UNIQUE INDEX idx_users_tenant_email ON users (tenant_id, email) WHERE is_deleted = FALSE;
CREATE INDEX idx_users_tenant_id    ON users (tenant_id);
CREATE INDEX idx_users_role         ON users (tenant_id, role);
CREATE INDEX idx_users_is_active    ON users (tenant_id, is_active) WHERE is_deleted = FALSE;

COMMENT ON TABLE users IS 'Application users scoped to a tenant.';
COMMENT ON COLUMN users.email IS 'Stored lowercase. Unique per tenant.';
COMMENT ON COLUMN users.created_by IS 'NULL only for the bootstrapped first admin user.';

-- =============================================================================
-- 3. DEPARTMENTS
-- =============================================================================

CREATE TABLE departments (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id   UUID        NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
    name        TEXT        NOT NULL,
    code        TEXT        NOT NULL,
    is_deleted  BOOLEAN     NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by  UUID        NOT NULL REFERENCES users(id)
);

CREATE UNIQUE INDEX idx_departments_tenant_code ON departments (tenant_id, code) WHERE is_deleted = FALSE;
CREATE UNIQUE INDEX idx_departments_tenant_name ON departments (tenant_id, name) WHERE is_deleted = FALSE;
CREATE INDEX idx_departments_tenant_id ON departments (tenant_id);

COMMENT ON TABLE departments IS 'Organisational departments per tenant (e.g. Production, QC, Merchandising).';

-- =============================================================================
-- 4. BUYERS
-- =============================================================================

CREATE TABLE buyers (
    id              UUID                PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID                NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
    buyer_code      TEXT                NOT NULL,           -- auto: BUY-0001
    company_name    TEXT                NOT NULL,
    contact_person  TEXT,
    email           TEXT,
    phone           TEXT,
    country         CHAR(2),                                -- ISO 3166-1 alpha-2
    currency        CHAR(3),                                -- ISO 4217 e.g. USD
    payment_terms   payment_terms_enum  NOT NULL DEFAULT 'TT',
    is_active       BOOLEAN             NOT NULL DEFAULT TRUE,
    is_deleted      BOOLEAN             NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ         NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ         NOT NULL DEFAULT NOW(),
    created_by      UUID                NOT NULL REFERENCES users(id),

    CONSTRAINT buyers_email_format CHECK (email IS NULL OR email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);

CREATE UNIQUE INDEX idx_buyers_tenant_code    ON buyers (tenant_id, buyer_code)    WHERE is_deleted = FALSE;
CREATE UNIQUE INDEX idx_buyers_tenant_company ON buyers (tenant_id, company_name)  WHERE is_deleted = FALSE;
CREATE INDEX idx_buyers_tenant_id             ON buyers (tenant_id);
CREATE INDEX idx_buyers_is_active             ON buyers (tenant_id, is_active) WHERE is_deleted = FALSE;

-- Trigger to auto-generate buyer_code = 'BUY-0001'
CREATE OR REPLACE FUNCTION set_buyer_code()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.buyer_code IS NULL OR NEW.buyer_code = '' THEN
        NEW.buyer_code := 'BUY-' || LPAD(get_next_seq(NEW.tenant_id, 'buyer_code')::TEXT, 4, '0');
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_buyers_set_code
    BEFORE INSERT ON buyers
    FOR EACH ROW EXECUTE FUNCTION set_buyer_code();

COMMENT ON TABLE buyers IS 'Brands and retailers who place orders.';
COMMENT ON COLUMN buyers.buyer_code IS 'Auto-generated per tenant: BUY-0001, BUY-0002 ...';
COMMENT ON COLUMN buyers.country IS 'ISO 3166-1 alpha-2 country code.';
COMMENT ON COLUMN buyers.currency IS 'ISO 4217 currency code for this buyer.';

-- =============================================================================
-- 5. SUPPLIERS
-- =============================================================================

CREATE TABLE suppliers (
    id               UUID                NOT NULL DEFAULT gen_random_uuid(),
    tenant_id        UUID                NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
    supplier_code    TEXT                NOT NULL,          -- auto: SUP-0001
    company_name     TEXT                NOT NULL,
    contact_person   TEXT,
    email            TEXT,
    phone            TEXT,
    country          CHAR(2),
    supplier_type    supplier_type_enum  NOT NULL,
    certifications   TEXT[]              NOT NULL DEFAULT '{}',   -- e.g. ['GOTS','OEKO-TEX']
    rating           SMALLINT            CHECK (rating BETWEEN 1 AND 5),
    is_active        BOOLEAN             NOT NULL DEFAULT TRUE,
    is_deleted       BOOLEAN             NOT NULL DEFAULT FALSE,
    created_at       TIMESTAMPTZ         NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ         NOT NULL DEFAULT NOW(),
    created_by       UUID                NOT NULL REFERENCES users(id),

    PRIMARY KEY (id),
    CONSTRAINT suppliers_email_format CHECK (email IS NULL OR email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);

CREATE UNIQUE INDEX idx_suppliers_tenant_code    ON suppliers (tenant_id, supplier_code)   WHERE is_deleted = FALSE;
CREATE UNIQUE INDEX idx_suppliers_tenant_company ON suppliers (tenant_id, company_name)    WHERE is_deleted = FALSE;
CREATE INDEX idx_suppliers_tenant_id             ON suppliers (tenant_id);
CREATE INDEX idx_suppliers_type                  ON suppliers (tenant_id, supplier_type)   WHERE is_deleted = FALSE;
CREATE INDEX idx_suppliers_certifications        ON suppliers USING GIN (certifications);  -- fast array search

-- Trigger to auto-generate supplier_code = 'SUP-0001'
CREATE OR REPLACE FUNCTION set_supplier_code()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.supplier_code IS NULL OR NEW.supplier_code = '' THEN
        NEW.supplier_code := 'SUP-' || LPAD(get_next_seq(NEW.tenant_id, 'supplier_code')::TEXT, 4, '0');
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_suppliers_set_code
    BEFORE INSERT ON suppliers
    FOR EACH ROW EXECUTE FUNCTION set_supplier_code();

COMMENT ON TABLE suppliers IS 'Fabric, trim, and accessory suppliers.';
COMMENT ON COLUMN suppliers.certifications IS 'Array of certification codes e.g. {GOTS, OEKO-TEX, BSCI}';
COMMENT ON COLUMN suppliers.rating IS 'Internal supplier rating 1 (poor) to 5 (excellent).';

-- =============================================================================
-- 6. STYLE MASTER
-- =============================================================================

CREATE TABLE style_master (
    id           UUID                PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id    UUID                NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
    style_code   TEXT                NOT NULL,             -- auto: ST-2025-0001
    style_name   TEXT                NOT NULL,
    buyer_id     UUID                NOT NULL REFERENCES buyers(id),
    season       TEXT,                                     -- e.g. 'SS25', 'AW24'
    year         SMALLINT            NOT NULL DEFAULT EXTRACT(YEAR FROM NOW())::SMALLINT,
    category     style_category_enum NOT NULL,
    gender       gender_enum         NOT NULL,
    description  TEXT,
    status       style_status_enum   NOT NULL DEFAULT 'development',
    is_deleted   BOOLEAN             NOT NULL DEFAULT FALSE,
    created_at   TIMESTAMPTZ         NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ         NOT NULL DEFAULT NOW(),
    created_by   UUID                NOT NULL REFERENCES users(id),

    CONSTRAINT style_year_range CHECK (year BETWEEN 2000 AND 2100)
);

CREATE UNIQUE INDEX idx_style_master_tenant_code ON style_master (tenant_id, style_code) WHERE is_deleted = FALSE;
CREATE INDEX idx_style_master_tenant_id          ON style_master (tenant_id);
CREATE INDEX idx_style_master_buyer_id           ON style_master (tenant_id, buyer_id) WHERE is_deleted = FALSE;
CREATE INDEX idx_style_master_status             ON style_master (tenant_id, status)   WHERE is_deleted = FALSE;
CREATE INDEX idx_style_master_year_season        ON style_master (tenant_id, year, season);
-- Trigram index for style name search
CREATE INDEX idx_style_master_name_trgm          ON style_master USING GIN (style_name gin_trgm_ops);

-- Trigger to auto-generate style_code = 'ST-2025-0001'
CREATE OR REPLACE FUNCTION set_style_code()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    v_year TEXT;
    v_seq  TEXT;
BEGIN
    IF NEW.style_code IS NULL OR NEW.style_code = '' THEN
        v_year := EXTRACT(YEAR FROM NOW())::TEXT;
        v_seq  := LPAD(get_next_seq(NEW.tenant_id, 'style_code_' || v_year)::TEXT, 4, '0');
        NEW.style_code := 'ST-' || v_year || '-' || v_seq;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_style_master_set_code
    BEFORE INSERT ON style_master
    FOR EACH ROW EXECUTE FUNCTION set_style_code();

COMMENT ON TABLE style_master IS 'Core style/product master. Parent of BOM, colorways, orders.';
COMMENT ON COLUMN style_master.style_code IS 'Auto-generated per tenant per year: ST-2025-0001';
COMMENT ON COLUMN style_master.season IS 'Free text season label e.g. SS25, AW24, Holiday.';

-- =============================================================================
-- 7. COLORWAYS
-- =============================================================================

CREATE TABLE colorways (
    id            UUID                  PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     UUID                  NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
    style_id      UUID                  NOT NULL REFERENCES style_master(id) ON DELETE RESTRICT,
    color_name    TEXT                  NOT NULL,
    color_code    TEXT,                                   -- internal color code
    pantone_code  TEXT,                                   -- e.g. 'PMS 186 C'
    status        colorway_status_enum  NOT NULL DEFAULT 'pending',
    is_deleted    BOOLEAN               NOT NULL DEFAULT FALSE,
    created_at    TIMESTAMPTZ           NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ           NOT NULL DEFAULT NOW(),
    created_by    UUID                  NOT NULL REFERENCES users(id)
);

CREATE UNIQUE INDEX idx_colorways_style_name ON colorways (tenant_id, style_id, color_name) WHERE is_deleted = FALSE;
CREATE INDEX idx_colorways_tenant_id         ON colorways (tenant_id);
CREATE INDEX idx_colorways_style_id          ON colorways (tenant_id, style_id) WHERE is_deleted = FALSE;
CREATE INDEX idx_colorways_status            ON colorways (tenant_id, status)   WHERE is_deleted = FALSE;

COMMENT ON TABLE colorways IS 'Color variants for a style. Each colorway can be approved/rejected independently.';
COMMENT ON COLUMN colorways.pantone_code IS 'Pantone Matching System code for accurate color communication with suppliers.';

-- =============================================================================
-- 8. SIZE SETS
-- =============================================================================

CREATE TABLE size_sets (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id   UUID        NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
    name        TEXT        NOT NULL,                   -- e.g. 'Standard US', 'EU Kids'
    sizes       TEXT[]      NOT NULL,                   -- e.g. '{S,M,L,XL}' or '{28,30,32,34}'
    is_default  BOOLEAN     NOT NULL DEFAULT FALSE,
    is_deleted  BOOLEAN     NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by  UUID        NOT NULL REFERENCES users(id),

    CONSTRAINT size_sets_non_empty CHECK (array_length(sizes, 1) > 0)
);

CREATE UNIQUE INDEX idx_size_sets_tenant_name    ON size_sets (tenant_id, name) WHERE is_deleted = FALSE;
-- Only one default size set per tenant
CREATE UNIQUE INDEX idx_size_sets_tenant_default ON size_sets (tenant_id) WHERE is_default = TRUE AND is_deleted = FALSE;
CREATE INDEX idx_size_sets_tenant_id             ON size_sets (tenant_id);

COMMENT ON TABLE size_sets IS 'Named size run templates reused across styles and orders.';
COMMENT ON COLUMN size_sets.sizes IS 'Ordered array of size labels: {XS,S,M,L,XL} or {28,30,32,34}.';
COMMENT ON COLUMN size_sets.is_default IS 'Exactly one default per tenant enforced by partial unique index.';

-- =============================================================================
-- 9. BOM HEADER (Bill of Materials)
-- =============================================================================

CREATE TABLE bom_header (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id   UUID        NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
    style_id    UUID        NOT NULL REFERENCES style_master(id) ON DELETE RESTRICT,
    version     INTEGER     NOT NULL DEFAULT 1,
    is_active   BOOLEAN     NOT NULL DEFAULT TRUE,
    is_deleted  BOOLEAN     NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by  UUID        NOT NULL REFERENCES users(id),

    CONSTRAINT bom_version_positive CHECK (version > 0)
);

-- Only one active BOM per style per tenant
CREATE UNIQUE INDEX idx_bom_header_active_style  ON bom_header (tenant_id, style_id) WHERE is_active = TRUE AND is_deleted = FALSE;
-- Version must be unique per style
CREATE UNIQUE INDEX idx_bom_header_style_version ON bom_header (tenant_id, style_id, version) WHERE is_deleted = FALSE;
CREATE INDEX idx_bom_header_tenant_id            ON bom_header (tenant_id);
CREATE INDEX idx_bom_header_style_id             ON bom_header (tenant_id, style_id);

COMMENT ON TABLE bom_header IS 'BOM version header. One active BOM per style at any time. Previous versions are retained for audit.';
COMMENT ON COLUMN bom_header.version IS 'Monotonically increasing. New version created on any BOM change — previous kept for history.';

-- =============================================================================
-- 10. BOM LINES
-- =============================================================================

CREATE TABLE bom_lines (
    id                  UUID              PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID              NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
    bom_header_id       UUID              NOT NULL REFERENCES bom_header(id) ON DELETE RESTRICT,
    item_type           bom_item_type_enum NOT NULL,
    item_code           TEXT              NOT NULL,
    item_description    TEXT              NOT NULL,
    uom                 uom_enum          NOT NULL,
    quantity_per_piece  NUMERIC(12, 5)    NOT NULL,
    wastage_percent     NUMERIC(5, 2)     NOT NULL DEFAULT 0,
    supplier_id         UUID              REFERENCES suppliers(id),    -- nullable
    is_deleted          BOOLEAN           NOT NULL DEFAULT FALSE,
    created_at          TIMESTAMPTZ       NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ       NOT NULL DEFAULT NOW(),
    created_by          UUID              NOT NULL REFERENCES users(id),

    CONSTRAINT bom_lines_qty_positive      CHECK (quantity_per_piece > 0),
    CONSTRAINT bom_lines_wastage_range     CHECK (wastage_percent BETWEEN 0 AND 100)
);

CREATE INDEX idx_bom_lines_tenant_id     ON bom_lines (tenant_id);
CREATE INDEX idx_bom_lines_bom_header_id ON bom_lines (tenant_id, bom_header_id) WHERE is_deleted = FALSE;
CREATE INDEX idx_bom_lines_item_type     ON bom_lines (tenant_id, item_type)     WHERE is_deleted = FALSE;
CREATE INDEX idx_bom_lines_supplier_id   ON bom_lines (tenant_id, supplier_id)   WHERE supplier_id IS NOT NULL AND is_deleted = FALSE;

COMMENT ON TABLE bom_lines IS 'Individual material lines within a BOM version.';
COMMENT ON COLUMN bom_lines.quantity_per_piece IS 'Net quantity required per finished garment.';
COMMENT ON COLUMN bom_lines.wastage_percent IS 'Cutting/process wastage %. Gross qty = qty_per_piece * (1 + wastage_percent/100).';
COMMENT ON COLUMN bom_lines.supplier_id IS 'Preferred/nominated supplier for this material. Nullable.';

-- =============================================================================
-- 11. UOM MASTER
-- =============================================================================

CREATE TABLE uom_master (
    id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id        UUID        NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
    code             TEXT        NOT NULL,               -- e.g. 'MTR', 'KG', 'PCS'
    name             TEXT        NOT NULL,               -- e.g. 'Meter', 'Kilogram'
    base_conversion  NUMERIC(15, 8) NOT NULL DEFAULT 1,  -- conversion factor to SI base unit
    is_deleted       BOOLEAN     NOT NULL DEFAULT FALSE,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by       UUID        NOT NULL REFERENCES users(id)
);

CREATE UNIQUE INDEX idx_uom_master_tenant_code ON uom_master (tenant_id, code) WHERE is_deleted = FALSE;
CREATE INDEX idx_uom_master_tenant_id          ON uom_master (tenant_id);

COMMENT ON TABLE uom_master IS 'Unit of Measure master. base_conversion allows cross-UOM calculations (e.g. 1 yard = 0.9144 meters).';
COMMENT ON COLUMN uom_master.base_conversion IS 'Factor to convert this UOM to the SI base. Meter=1, Yard=0.9144, Dozen=12, Piece=1.';

-- =============================================================================
-- AUDIT TRIGGER HELPER
-- Automatically updates updated_at on every row modification.
-- =============================================================================

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$$;

-- Apply updated_at trigger to all tenant-scoped tables
DO $$
DECLARE
    t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'users', 'departments', 'buyers', 'suppliers',
        'style_master', 'colorways', 'size_sets',
        'bom_header', 'bom_lines', 'uom_master'
    ] LOOP
        EXECUTE format(
            'CREATE TRIGGER trg_%I_updated_at
             BEFORE UPDATE ON %I
             FOR EACH ROW EXECUTE FUNCTION set_updated_at()',
            t, t
        );
    END LOOP;
END;
$$;

-- =============================================================================
-- ROW LEVEL SECURITY (RLS)
-- Applied to every tenant-scoped table. Tenant_id is set from JWT via
-- SET app.tenant_id = '<uuid>' at the start of every API session.
-- =============================================================================

-- Enable RLS on all tenant-scoped tables
ALTER TABLE users         ENABLE ROW LEVEL SECURITY;
ALTER TABLE departments   ENABLE ROW LEVEL SECURITY;
ALTER TABLE buyers        ENABLE ROW LEVEL SECURITY;
ALTER TABLE suppliers     ENABLE ROW LEVEL SECURITY;
ALTER TABLE style_master  ENABLE ROW LEVEL SECURITY;
ALTER TABLE colorways     ENABLE ROW LEVEL SECURITY;
ALTER TABLE size_sets     ENABLE ROW LEVEL SECURITY;
ALTER TABLE bom_header    ENABLE ROW LEVEL SECURITY;
ALTER TABLE bom_lines     ENABLE ROW LEVEL SECURITY;
ALTER TABLE uom_master    ENABLE ROW LEVEL SECURITY;

-- Create isolation policies for each table
DO $$
DECLARE
    t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'users', 'departments', 'buyers', 'suppliers',
        'style_master', 'colorways', 'size_sets',
        'bom_header', 'bom_lines', 'uom_master'
    ] LOOP
        EXECUTE format(
            'CREATE POLICY tenant_isolation ON %I
             USING (tenant_id = current_setting(''app.tenant_id'')::UUID)',
            t
        );
    END LOOP;
END;
$$;

-- =============================================================================
-- SEED DATA — Default UOM master (applies at tenant onboarding)
-- Called with tenant_id and created_by as parameters.
-- =============================================================================

CREATE OR REPLACE FUNCTION seed_default_uom(
    p_tenant_id  UUID,
    p_created_by UUID
) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO uom_master (tenant_id, code, name, base_conversion, created_by) VALUES
        (p_tenant_id, 'MTR',  'Meter',     1.000000,  p_created_by),
        (p_tenant_id, 'YRD',  'Yard',      0.914400,  p_created_by),
        (p_tenant_id, 'KG',   'Kilogram',  1.000000,  p_created_by),
        (p_tenant_id, 'GM',   'Gram',      0.001000,  p_created_by),
        (p_tenant_id, 'PCS',  'Pieces',    1.000000,  p_created_by),
        (p_tenant_id, 'DOZ',  'Dozen',     12.000000, p_created_by),
        (p_tenant_id, 'SET',  'Set',       1.000000,  p_created_by)
    ON CONFLICT DO NOTHING;
END;
$$;

-- =============================================================================
-- VIEWS
-- Convenience views for the application layer (non-deleted records only).
-- =============================================================================

-- Active buyers per tenant
CREATE VIEW v_active_buyers AS
    SELECT * FROM buyers
    WHERE is_deleted = FALSE AND is_active = TRUE;

-- Active suppliers with cert count
CREATE VIEW v_active_suppliers AS
    SELECT *, array_length(certifications, 1) AS cert_count
    FROM suppliers
    WHERE is_deleted = FALSE AND is_active = TRUE;

-- Styles with buyer company name
CREATE VIEW v_styles_with_buyer AS
    SELECT
        sm.*,
        b.company_name  AS buyer_name,
        b.buyer_code,
        b.country       AS buyer_country
    FROM style_master sm
    JOIN buyers b ON b.id = sm.buyer_id AND b.tenant_id = sm.tenant_id
    WHERE sm.is_deleted = FALSE;

-- Active BOM with line count
CREATE VIEW v_active_bom AS
    SELECT
        bh.*,
        COUNT(bl.id) AS line_count
    FROM bom_header bh
    LEFT JOIN bom_lines bl ON bl.bom_header_id = bh.id AND bl.is_deleted = FALSE
    WHERE bh.is_active = TRUE AND bh.is_deleted = FALSE
    GROUP BY bh.id;

-- Full BOM detail (header + lines + supplier name)
CREATE VIEW v_bom_detail AS
    SELECT
        bh.id           AS bom_id,
        bh.tenant_id,
        bh.style_id,
        bh.version,
        bl.id           AS line_id,
        bl.item_type,
        bl.item_code,
        bl.item_description,
        bl.uom,
        bl.quantity_per_piece,
        bl.wastage_percent,
        ROUND(bl.quantity_per_piece * (1 + bl.wastage_percent / 100), 5) AS gross_quantity,
        s.company_name  AS supplier_name,
        s.supplier_code
    FROM bom_header bh
    JOIN bom_lines bl  ON bl.bom_header_id = bh.id  AND bl.is_deleted  = FALSE
    LEFT JOIN suppliers s ON s.id = bl.supplier_id  AND s.is_deleted   = FALSE
    WHERE bh.is_deleted = FALSE;

-- =============================================================================
-- END OF SCHEMA
-- =============================================================================
