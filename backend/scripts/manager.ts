/**
 * Adds a manager to the dashboard, or gives one a new password.
 *
 *   cd backend
 *   npm run manager
 *
 * It asks for everything it needs; the password is typed hidden and is never printed.
 * Needs backend/.env (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY) and migration 0015.
 */
import { createInterface } from 'node:readline';
import { db } from '../src/lib/supabase.js';
import { attachStaff, checkPassword, checkUsername, createStaff, setPassword } from '../src/services/staff.js';

const CTRL_C = '\u0003';

/** Reads one line; `hidden` shows a star for each character. */
function ask(question: string, hidden = false): Promise<string> {
  if (!process.stdin.isTTY) throw new Error('Run this in a terminal.');
  if (!hidden) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    return new Promise((resolve) => rl.question(question, (a) => (rl.close(), resolve(a.trim()))));
  }
  process.stdout.write(question);
  return new Promise((resolve) => {
    let value = '';
    const { stdin } = process;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    const onData = (chunk: string) => {
      for (const c of chunk) {
        if (c === CTRL_C) {
          process.stdout.write('\n');
          process.exit(1);
        }
        if (c === '\r' || c === '\n') {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off('data', onData);
          process.stdout.write('\n');
          return resolve(value);
        }
        if (c === '\u007f' || c === '\b') {
          if (value) process.stdout.write('\b \b');
          value = value.slice(0, -1);
        } else if (c >= ' ') {
          value += c;
          process.stdout.write('*');
        }
      }
    };
    stdin.on('data', onData);
  });
}

/** Asks again until the answer is accepted. */
async function until<T>(read: () => Promise<T>): Promise<T> {
  for (;;) {
    try {
      return await read();
    } catch (e) {
      console.log(`  ${e instanceof Error ? e.message : e}`);
    }
  }
}

const newPassword = (username: string) =>
  until(async () => {
    const password = await ask('Password (at least 8 characters): ', true);
    checkPassword(password, username);
    if ((await ask('The same password again: ', true)) !== password) throw new Error('The two passwords are not the same.');
    return password;
  });

const maskEmail = (e: string) => e.replace(/^(.).*(@.*)$/, '$1***$2');

async function main() {
  console.log('\nDashboard manager\n');
  const { data: staff, error } = await db().from('staff_accounts').select('id, username, level');
  if (error) {
    throw new Error(['42P01', 'PGRST205'].includes(error.code) ? 'First run supabase/migrations/0015_staff_accounts.sql in the Supabase SQL editor.' : error.message);
  }

  const username = await until(async () => checkUsername(await ask('Username (English letters, e.g. ahmed): ')));
  const existing = staff.find((s) => s.username === username);
  if (existing) {
    if (existing.level !== 'manager') throw new Error(`"${username}" is a moderator. A manager gives moderators a new password in the dashboard.`);
    console.log(`"${username}" is already a manager: choose a new password.`);
    await setPassword(existing.id, await newPassword(username), false);
    console.log('\nDone. The new password works now, and every device was signed out.\n');
    return;
  }

  // Administrators from before usernames: one of them may be this person.
  const { data: admins } = await db().from('profiles').select('id, display_name').eq('role', 'admin');
  const old: { id: string; label: string }[] = [];
  for (const a of admins ?? []) {
    if (staff.some((s) => s.id === a.id)) continue;
    const { data } = await db().auth.admin.getUserById(a.id);
    if (data.user?.email) old.push({ id: a.id, label: `${a.display_name ?? '(no name)'}  ${maskEmail(data.user.email)}` });
  }
  if (old.length) {
    console.log('\nAdministrators without a username:');
    old.forEach((a, i) => console.log(`  ${i + 1}) ${a.label}`));
    console.log('  0) None of them: a new person');
    const n = await until(async () => {
      const v = Number(await ask(`Who is "${username}"? (0-${old.length}): `));
      if (!Number.isInteger(v) || v < 0 || v > old.length) throw new Error('Type one of the numbers.');
      return v;
    });
    if (n > 0) {
      const password = await newPassword(username);
      await attachStaff(old[n - 1].id, username, 'manager');
      await setPassword(old[n - 1].id, password, false);
      console.log(`\nDone. "${username}" is a manager and signs in with the new password.\n`);
      return;
    }
  }

  const displayName = await until(async () => {
    const v = await ask('Name shown in the dashboard: ');
    if (v.length < 2 || v.length > 40) throw new Error('2 to 40 characters.');
    return v;
  });
  await createStaff({ username, displayName, level: 'manager', password: await newPassword(username), mustChange: false, createdBy: null });
  console.log(`\nDone. "${username}" is a manager.\n`);
}

main().catch((e) => {
  console.error(`\n${e instanceof Error ? e.message : e}\n`);
  process.exitCode = 1;
});
