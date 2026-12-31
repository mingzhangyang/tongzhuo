import { isPersonToken } from '../shared/protocol';
import { read, write } from './storage';

const TOKEN_KEY = 'tongzhuo.token';
const NAME_KEY = 'tongzhuo.name';
/** 这个浏览器的匿名身份。凭它断线后能坐回原位。 */
export function personToken(): string {
  const stored = read(TOKEN_KEY);
  if (isPersonToken(stored)) {
    return stored;
  }
  const token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
  write(TOKEN_KEY, token);
  return token;
}

export function savedName(): string {
  return read(NAME_KEY) ?? '';
}

export function saveName(name: string): void {
  write(NAME_KEY, name);
}
