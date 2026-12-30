import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { CONFIG } from '../config.js';

export function uid() {
  return crypto.randomUUID();
}

export function shortId() {
  return Date.now().toString(36) + crypto.randomBytes(4).toString('hex');
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function safeEqual(a, b) {
  const bufA = crypto.createHash('sha256').update(String(a ?? ''), 'utf8').digest();
  const bufB = crypto.createHash('sha256').update(String(b ?? ''), 'utf8').digest();
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(String(password), salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

// Non-blocking async password verification (runs scrypt on libuv threadpool instead of freezing Express)
export function verifyPasswordAsync(password, storedHash) {
  return new Promise((resolve) => {
    if (!storedHash || !storedHash.includes(':')) return resolve(false);
    const [salt, keyHex] = storedHash.split(':');
    const keyBuf = Buffer.from(keyHex, 'hex');
    crypto.scrypt(String(password), salt, 64, (err, derivedBuf) => {
      if (err || keyBuf.length !== derivedBuf.length) return resolve(false);
      resolve(crypto.timingSafeEqual(keyBuf, derivedBuf));
    });
  });
}

export function hashPasswordAsync(password) {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(String(password), salt, 64, (err, derivedBuf) => {
      if (err) return reject(err);
      resolve(`${salt}:${derivedBuf.toString('hex')}`);
    });
  });
}

export function signToken(payload) {
  return jwt.sign(payload, CONFIG.jwtSecret, { expiresIn: CONFIG.jwtExpiresIn });
}

export function verifyToken(token) {
  return jwt.verify(token, CONFIG.jwtSecret);
}
