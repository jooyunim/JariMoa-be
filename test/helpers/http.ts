import type { Response } from 'supertest';
import { z } from 'zod';

// supertest의 `res.body`는 any라서, unknown으로 받은 뒤 Zod로 좁힌다.

const failureEnvelopeSchema = z.object({
  success: z.literal(false),
  code: z.string(),
  message: z.string(),
});

const parseSuccess = <T>(res: Response, dataSchema: z.ZodType<T>) => {
  const body: unknown = res.body;
  return z
    .object({
      success: z.literal(true),
      code: z.string(),
      message: z.string(),
      data: dataSchema,
    })
    .parse(body);
};

const parseFailure = (res: Response) => {
  const body: unknown = res.body;
  return failureEnvelopeSchema.parse(body);
};

export { parseSuccess, parseFailure };
