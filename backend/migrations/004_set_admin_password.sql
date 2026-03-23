-- ============================================================
-- Run this in pgAdmin Query Tool
-- Sets the admin password to:  Admin@1234
-- ============================================================

UPDATE users
SET password_hash = '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TiGX9KEFBcTH2IjIBCxO/8WgFuKa'
WHERE email = 'admin@myfactory.com';

-- Verify it worked:
SELECT id, email, full_name, role, is_active
FROM users
WHERE email = 'admin@myfactory.com';

-- ============================================================
-- If you want a DIFFERENT password, generate a hash with:
--
--   node -e "require('bcrypt').hash('YourPass123!',12).then(console.log)"
--
-- Then paste the output above instead.
-- ============================================================