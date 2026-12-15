// Super Admin is a hidden role: it can only be created here (or directly in the database), never in the app.
import { z } from 'zod';
import { hashPassword } from '../src/lib/password.js';
import { query, pool, transaction } from '../src/config/database.js';
import { audit } from '../src/models/audit.model.js';
if (!process.argv.includes('--super')) { console.error('Use npm run db:super-admin. Other roles are created in the app.'); process.exit(1); }
try {
  const email = z.email().max(190).parse(String(process.env.ADMIN_EMAIL || '').trim()).toLowerCase();
  const existing = (await query('SELECT id,role,active FROM users WHERE email=?', [email]))[0];
  if (existing) {
    await transaction(async c => {
      await query("UPDATE users SET role='super_admin',lecturer_id=NULL,active=TRUE WHERE id=?", [existing.id], c);
      await query("DELETE FROM sessions WHERE JSON_EXTRACT(data,'$.userId')=?", [existing.id], c);
      await audit(c, existing.id, 'super_admin_promoted', 'user', existing.id, { previous_role: existing.role, source: 'local_cli' });
    });
    console.log('Existing account is now Super Admin. Password unchanged. Sign in again.');
  } else {
    const data = z.object({ name: z.string().min(1).max(140), password: z.string().min(12).max(200) }).parse({ name: process.env.ADMIN_NAME || 'System Owner', password: process.env.ADMIN_PASSWORD });
    const result = await query("INSERT INTO users(name,email,password_hash,role) VALUES (?,?,?,'super_admin')", [data.name, email, await hashPassword(data.password)]);
    await audit(null, result.insertId, 'super_admin_created', 'user', result.insertId, { source: 'local_cli' });
    console.log('Super Admin created. Remove ADMIN_PASSWORD from .env now.');
  }
} catch (error) { console.error(error instanceof z.ZodError ? 'Set a valid ADMIN_EMAIL; a new account also needs ADMIN_PASSWORD (at least 12 characters).' : error.message); process.exitCode = 1; }
finally { await pool.end(); }
