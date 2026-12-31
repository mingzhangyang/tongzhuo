import { isPersonToken } from '../shared/protocol';

const TOKEN_KEY = 'tongzhuo.token';
const NAME_KEY = 'tongzhuo.name';
const memory = new Map<string, string>();

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return memory.get(key) ?? null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // 无痕模式可能不让存，那就只在这个页面里记着。
    memory.set(key, value);
  }
}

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
