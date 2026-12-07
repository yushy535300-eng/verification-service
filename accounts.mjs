import { DatabaseSync } from 'node:sqlite';
import { randomBytes, createHash, scryptSync, timingSafeEqual } from 'node:crypto';
import { isIP, BlockList } from 'node:net';

const db = new DatabaseSync(process.env.DATABASE_PATH ?? 'verification.sqlite');
db.exec(`
  PRAGMA journal_mode=WAL;
  PRAGMA foreign_keys=ON;
  CREATE TABLE IF NOT EXISTS accounts (
    id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member', active INTEGER NOT NULL DEFAULT 0,
    balance INTEGER NOT NULL DEFAULT 0 CHECK(balance>=0), price INTEGER
  );
  CREATE TABLE IF NOT EXISTS login_sessions (
    sid TEXT PRIMARY KEY, account INTEGER NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS keys (
    hash TEXT PRIMARY KEY, account INTEGER NOT NULL REFERENCES accounts(id),
    prefix TEXT NOT NULL, ips TEXT NOT NULL, mode TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS request_records (
    account INTEGER NOT NULL REFERENCES accounts(id), request_id TEXT PRIMARY KEY,
    mode TEXT NOT NULL, reason TEXT NOT NULL, status INTEGER NOT NULL,
    ms INTEGER NOT NULL, time TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS request_records_account_time ON request_records(account,time DESC);
  CREATE TABLE IF NOT EXISTS config (name TEXT PRIMARY KEY, amount INTEGER NOT NULL);
  INSERT OR IGNORE INTO config VALUES ('price', 15);
  CREATE TABLE IF NOT EXISTS ledger (
    id INTEGER PRIMARY KEY, account INTEGER NOT NULL REFERENCES accounts(id),
    request_id TEXT UNIQUE, kind TEXT NOT NULL, amount INTEGER NOT NULL,
    balance INTEGER NOT NULL, time TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);
const existingColumns = new Set(db.prepare('PRAGMA table_info(keys)').all().map(x=>x.name));
db.exec('BEGIN IMMEDIATE');
try {
  for (const [name,type] of [
    ['key_id','TEXT'],['name',"TEXT NOT NULL DEFAULT '正式'"],['created_at','TEXT'],
    ['last_used_at','TEXT'],['revoked_at','TEXT']
  ]) if (!existingColumns.has(name)) db.exec('ALTER TABLE keys ADD COLUMN '+name+' '+type);
  db.exec('UPDATE keys SET key_id=lower(hex(randomblob(16))) WHERE key_id IS NULL');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS keys_public_id ON keys(key_id)');
  db.exec('COMMIT');
} catch(error) { db.exec('ROLLBACK'); throw error; }

function ipRule(value) {
  if (typeof value !== 'string' || value.length > 100) return null;
  const [address,prefix,...extra] = value.split('/');
  const version = isIP(address);
  if (!version || extra.length || (prefix !== undefined && (!/^\d{1,3}$/.test(prefix) || +prefix > (version===4 ? 32 : 128)))) return null;
  return {address,version,prefix};
}
export function keyAllowsIp(ips, address) {
  if (!ips.length) return true;
  const candidate = typeof address === 'string' ? address.replace(/^::ffff:(?=\d+\.)/i,'') : '';
  const version = isIP(candidate);
  if (!version) return false;
  const list = new BlockList();
  for (const value of ips) {
    const rule = ipRule(value);
    if (!rule) continue;
    const family = rule.version===4?'ipv4':'ipv6';
    if (rule.prefix === undefined) list.addAddress(rule.address,family);
    else list.addSubnet(rule.address,+rule.prefix,family);
  }
  return list.check(candidate,version===4?'ipv4':'ipv6');
}
export function markKeyUsed(id) {
  db.prepare('UPDATE keys SET last_used_at=? WHERE key_id=?').run(new Date().toISOString(),id);
}
const validKeyName = name => typeof name === 'string' && name.trim().length > 0 && name.trim().length <= 48;
const validIps = ips => Array.isArray(ips) && ips.length <= 20 && ips.every(ipRule);

const hash = value => createHash('sha256').update(value).digest('hex');
const passHash = (value, salt) => scryptSync(value, salt, 32);
function encodePassword(value) {
  const salt = randomBytes(16).toString('hex');
  return salt+':'+passHash(value,salt).toString('hex');
}
const emailValid = email => typeof email === 'string' && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
const passwordValid = password => typeof password === 'string' && password.length >= 8 && password.length <= 128;
const usernameValid = name => typeof name === 'string' && /^[a-z0-9][a-z0-9_.-]{2,31}$/.test(name);
const adminUsername = (process.env.ADMIN_USERNAME ?? 'admin').trim().toLowerCase();
const adminPassword = process.env.ADMIN_PASSWORD;
if (process.env.ADMIN_USERNAME !== undefined || adminPassword !== undefined) {
  const problems = [];
  if (!usernameValid(adminUsername)) problems.push('ADMIN_USERNAME missing or invalid');
  if (!passwordValid(adminPassword)) problems.push('ADMIN_PASSWORD must contain 8 to 128 characters');
  if (problems.length) {
    console.warn('Admin bootstrap skipped: '+problems.join('; '));
  } else {
    const existing = db.prepare('SELECT role FROM accounts WHERE email=?').get(adminUsername);
    if (existing && existing.role !== 'admin') {
      console.warn('Admin bootstrap skipped: configured username already belongs to a member');
    } else if (!existing) {
      db.prepare("INSERT INTO accounts(email,password,role,active) VALUES (?,?,'admin',1)").run(adminUsername,encodePassword(adminPassword));
      console.info('Admin bootstrap completed');
    }
  }
}


// One-time restoration for an explicitly selected existing member.
const activateEmail = process.env.ACTIVATE_MEMBER_ONCE?.trim().toLowerCase();
if (emailValid(activateEmail)) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const migration = db.prepare('INSERT OR IGNORE INTO config(name,amount) VALUES (?,0)').run('activated:'+hash(activateEmail));
    if (migration.changes) db.prepare("UPDATE accounts SET active=1 WHERE email=? AND role='member'").run(activateEmail);
    db.exec('COMMIT');
  } catch(error) { db.exec('ROLLBACK'); throw error; }
}
const roleCookie = /(?:^|;\s*)studio_account=([a-f0-9]{64})(?:;|$)/;
function loggedIn(req) {
  const raw = req.headers.cookie?.match(roleCookie)?.[1];
  return raw && db.prepare('SELECT a.* FROM accounts a JOIN login_sessions s ON a.id=s.account WHERE s.sid=? AND s.expires>?').get(hash(raw),Date.now());
}
function sessionCookie(value, age) {
  return 'studio_account='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+age+(process.env.SECURE_COOKIE === '1' ? '; Secure' : '');
}
const validModes = new Set(['none','adaptive','image','turnstile']);
export const defaultPrice = () => db.prepare("SELECT amount FROM config WHERE name='price'").get().amount;
const amountValid = amount => Number.isSafeInteger(amount) && amount >= 0 && amount <= 100000000;

function logVerification(account, record) {
  db.prepare('INSERT INTO request_records VALUES (?,?,?,?,?,?,?)').run(account,record.requestId,record.mode,record.reason,record.status,record.ms,record.time);
}
export function apiClient(req) {
  if (typeof req.headers.apikey !== 'string' || req.headers.apikey.length !== 67) return null;
  const key = db.prepare('SELECT k.*, a.active, a.price, a.balance FROM keys k JOIN accounts a ON a.id=k.account WHERE k.hash=? AND k.revoked_at IS NULL').get(hash(req.headers.apikey));
  return key && {...key, price:key.price ?? defaultPrice(), ips:JSON.parse(key.ips)};
}
export function completeVerification(account, cents, record) {
  db.exec('BEGIN IMMEDIATE');
  try {
    if (record.status === 200) {
      const updated = db.prepare('UPDATE accounts SET balance=balance-? WHERE id=? AND active=1 AND balance>=? RETURNING balance').get(cents,account,cents);
      if (!updated) {
        record.status = 402;
        record.reason = 'billing_or_account_unavailable';
      } else if (cents) {
        db.prepare("INSERT INTO ledger(account,request_id,kind,amount,balance) VALUES (?,?,'verification',?,?)").run(account,record.requestId,-cents,updated.balance);
      }
    }
    logVerification(account,record);
    db.exec('COMMIT');
  } catch(error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
const dummy = encodePassword(randomBytes(24).toString('hex'));
export async function accountRoute(req,res,path,send,body) {
  const account = loggedIn(req);
  if (req.method === 'GET' && path === '/api/account') {
    if (!account) return send(401,{reason:'login_required'});
    const keys = db.prepare('SELECT key_id,name,prefix,ips,mode,created_at,last_used_at,revoked_at FROM keys WHERE account=? ORDER BY revoked_at IS NOT NULL,created_at DESC,rowid DESC LIMIT 50').all(account.id).map(key=>({...key,ips:JSON.parse(key.ips)}));
    const ledger = db.prepare('SELECT request_id,kind,amount,balance,time FROM ledger WHERE account=? ORDER BY id DESC LIMIT 50').all(account.id);
    const members = account.role === 'admin' ? db.prepare("SELECT id,email,active,balance,price FROM accounts WHERE role='member' ORDER BY id DESC LIMIT 100").all() : undefined;
    const requests = db.prepare('SELECT request_id,mode,reason,status,ms,time FROM request_records WHERE account=? ORDER BY time DESC LIMIT 100').all(account.id);
    return send(200,{requests,email:account.email,role:account.role,active:Boolean(account.active),balance:account.balance,price:account.price ?? defaultPrice(),defaultPrice:defaultPrice(),keys,ledger,members});
  }
  if (req.method !== 'POST') return send(404,{reason:'not_found'});
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? '')) return send(415,{reason:'json_required'});
  const data = await body(req).catch(()=>null);
  if (!data) return send(400,{reason:'bad_request'});
  if (path === '/api/account/register' || path === '/api/account/login') {
    const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
    const registering = path.endsWith('/register');
    if (!(emailValid(email) || (!registering && usernameValid(email))) || !passwordValid(data.password)) {
      return send(400,{reason:'invalid_credentials_format'});
    }
    let user = db.prepare('SELECT * FROM accounts WHERE email=?').get(email);
    if (registering) {
      if (user) return send(409,{reason:'account_exists'});
      const result = db.prepare('INSERT INTO accounts(email,password,active) VALUES (?,?,1)').run(email,encodePassword(data.password));
      user = {id:result.lastInsertRowid};
    } else {
      const [salt, digest] = (user?.password ?? dummy).split(':');
      if (!timingSafeEqual(passHash(data.password,salt),Buffer.from(digest,'hex')) || !user) return send(401,{reason:'invalid_credentials'});
    }
    db.prepare('DELETE FROM login_sessions WHERE expires <= ?').run(Date.now());
    const token = randomBytes(32).toString('hex');
    db.prepare('INSERT INTO login_sessions VALUES (?,?,?)').run(hash(token),user.id,Date.now()+86400000);
    res.setHeader('Set-Cookie',sessionCookie(token,86400));
    return send(200,{ok:true});
  }
  if (!account) return send(401,{reason:'login_required'});
  if (path === '/api/account/logout') {
    db.prepare('DELETE FROM login_sessions WHERE sid=?').run(hash(req.headers.cookie.match(roleCookie)[1]));
    res.setHeader('Set-Cookie',sessionCookie('',0));
    return send(200,{ok:true});
  }
  if (path === '/api/account/key' || path.startsWith('/api/account/key/')) {
    if (!account.active) return send(403,{reason:'account_not_enabled'});
    if (path === '/api/account/key') {
      if (!validKeyName(data.name) || !validIps(data.ips) || !validModes.has(data.mode)) return send(400,{reason:'invalid_key_settings'});
      const token = 'vs_'+randomBytes(32).toString('hex');
      const inserted = db.prepare(`INSERT INTO keys(hash,account,prefix,ips,mode,key_id,name,created_at)
        SELECT ?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM keys WHERE account=? AND revoked_at IS NULL)<5`)
        .run(hash(token),account.id,token.slice(0,12),JSON.stringify(data.ips),data.mode,randomBytes(16).toString('hex'),data.name.trim(),new Date().toISOString(),account.id);
      return inserted.changes ? send(201,{key:token}) : send(409,{reason:'key_limit'});
    }
    if (typeof data.id !== 'string' || !/^[a-f0-9]{32}$/.test(data.id)) return send(400,{reason:'bad_request'});
    const key = db.prepare('SELECT key_id FROM keys WHERE key_id=? AND account=? AND revoked_at IS NULL').get(data.id,account.id);
    if (!key) return send(404,{reason:'key_not_found'});
    if (path.endsWith('/rename') && validKeyName(data.name)) {
      db.prepare('UPDATE keys SET name=? WHERE key_id=? AND account=?').run(data.name.trim(),data.id,account.id);
    } else if (path.endsWith('/ips') && validIps(data.ips)) {
      db.prepare('UPDATE keys SET ips=? WHERE key_id=? AND account=?').run(JSON.stringify(data.ips),data.id,account.id);
    } else if (path.endsWith('/rotate')) {
      const token = 'vs_'+randomBytes(32).toString('hex');
      db.prepare('UPDATE keys SET hash=?,prefix=?,last_used_at=NULL WHERE key_id=? AND account=?').run(hash(token),token.slice(0,12),data.id,account.id);
      return send(200,{key:token});
    } else if (path.endsWith('/revoke')) {
      db.prepare('UPDATE keys SET revoked_at=? WHERE key_id=? AND account=?').run(new Date().toISOString(),data.id,account.id);
    } else {
      return send(400,{reason:'invalid_key_settings'});
    }
    return send(200,{ok:true});
  }
  if (account.role !== 'admin') return send(403,{reason:'admin_required'});
  if (path === '/api/account/admin/price' && amountValid(data.price)) {
    db.prepare("UPDATE config SET amount=? WHERE name='price'").run(data.price);
    return send(200,{ok:true});
  }
  if (path === '/api/account/admin/member' && Number.isSafeInteger(data.id) && typeof data.active === 'boolean' && (data.price === null || amountValid(data.price)) && amountValid(data.credit)) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const member = db.prepare("UPDATE accounts SET active=?,price=?,balance=balance+? WHERE id=? AND role='member' RETURNING balance").get(Number(data.active),data.price,data.credit,data.id);
      if (member && data.credit) db.prepare("INSERT INTO ledger(account,kind,amount,balance) VALUES (?,'credit',?,?)").run(data.id,data.credit,member.balance);
      db.exec('COMMIT');
      return member ? send(200,{ok:true}) : send(404,{reason:'member_not_found'});
    } catch(error) { db.exec('ROLLBACK'); throw error; }
  }
  return send(400,{reason:'bad_request'});
}
