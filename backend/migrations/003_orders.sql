-- Get a style id first, then insert colorways
INSERT INTO colorways (
  id, tenant_id, style_id, color_name, color_code, status, created_by
)
SELECT
  gen_random_uuid(), 'TENANT_ID', id, 'Navy Blue', '#1e3a5f', 'approved', '2212682c-18c4-480a-b8e0-dc94a6bc42af'
FROM style_master WHERE tenant_id = 'ef233970-b24d-4bbc-8061-e2de1f5204ed' AND style_name = 'Men Slim Fit Shirt'
UNION ALL
SELECT
  gen_random_uuid(), 'ef233970-b24d-4bbc-8061-e2de1f5204ed', id, 'White', '#ffffff', 'approved', '2212682c-18c4-480a-b8e0-dc94a6bc42af'
FROM style_master WHERE tenant_id = 'ef233970-b24d-4bbc-8061-e2de1f5204ed' AND style_name = 'Women Polo Tee';  