import bcrypt from 'bcrypt';

const BCRYPT_COST = 12;

const hashPassword = async (plain: string): Promise<string> => {
  return bcrypt.hash(plain, BCRYPT_COST);
};

const verifyPassword = async (plain: string, hash: string): Promise<boolean> => {
  return bcrypt.compare(plain, hash);
};

export { hashPassword, verifyPassword, BCRYPT_COST };
