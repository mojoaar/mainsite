import {
  hash as argon2Hash,
  verify as argon2Verify,
  type Options,
} from '@node-rs/argon2';

const HASH_OPTIONS: Options = {
  // Argon2id is variant 2; literal avoids ambient const enum under isolatedModules.
  algorithm: 2 as Options['algorithm'],
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
  outputLen: 32,
};

export async function hashPassword(pw: string): Promise<string> {
  return argon2Hash(pw, HASH_OPTIONS);
}

export async function verifyPassword(
  hash: string,
  pw: string,
): Promise<boolean> {
  try {
    return await argon2Verify(hash, pw);
  } catch {
    return false;
  }
}
