import { z } from 'zod';
import { AppError } from '../../lib/error';

const parseWithZod = <T>(schema: z.ZodType<T>, data: unknown): T => {
  const result = schema.safeParse(data);
  if (!result.success) {
    const message = result.error.issues[0]?.message ?? '유효하지 않은 요청입니다.';
    throw new AppError(message, 400, 'VALIDATION_FAILED');
  }
  return result.data;
};

const passwordSchema = z.string().min(8, { error: '비밀번호는 8자 이상이어야 합니다.' });

const phoneSchema = z
  .string()
  .min(1, { error: '휴대전화를 입력해 주세요.' })
  .regex(/^[0-9+\- ]{8,20}$/, { error: '휴대전화 형식이 올바르지 않습니다.' });

const signupBodySchema = z
  .object({
    role: z.enum(['CLIENT', 'DESIGNER']),
    email: z.email({ error: '이메일 형식이 올바르지 않습니다.' }),
    password: passwordSchema,
    passwordConfirm: z.string(),
    name: z.string().min(1, { error: '이름을 입력해 주세요.' }),
    nickname: z.string().min(1, { error: '닉네임을 입력해 주세요.' }),
    phoneNumber: phoneSchema,
  })
  .refine((data) => data.password === data.passwordConfirm, {
    message: '비밀번호 확인이 일치하지 않습니다.',
    path: ['passwordConfirm'],
  });

const loginBodySchema = z.object({
  email: z.email({ error: '이메일 형식이 올바르지 않습니다.' }),
  password: z.string().min(1, { error: '비밀번호를 입력해 주세요.' }),
});

const adminInviteBodySchema = z.object({
  email: z.email({ error: '이메일 형식이 올바르지 않습니다.' }),
});

const adminInviteAcceptBodySchema = z
  .object({
    token: z.string().min(1, { error: '초대 토큰이 필요합니다.' }),
    email: z.email({ error: '이메일 형식이 올바르지 않습니다.' }),
    password: passwordSchema,
    passwordConfirm: z.string(),
    name: z.string().min(1, { error: '이름을 입력해 주세요.' }),
  })
  .refine((data) => data.password === data.passwordConfirm, {
    message: '비밀번호 확인이 일치하지 않습니다.',
    path: ['passwordConfirm'],
  });

export {
  parseWithZod,
  signupBodySchema,
  loginBodySchema,
  adminInviteBodySchema,
  adminInviteAcceptBodySchema,
};
