import { z } from 'zod';
import { createTestClient } from '../../helpers/app';
import { prisma } from '../../helpers/db';
import { createDesigner } from '../../helpers/factories';
import { parseFailure, parseSuccess } from '../../helpers/http';

const exceptionListSchema = z.array(
  z.object({
    date: z.string(),
    type: z.enum(['CLOSED', 'CUSTOM_HOURS']),
  }),
);

const url = (designerId: bigint, query: string) =>
  `/designers/${designerId.toString()}/schedule-exceptions?${query}`;

describe('GET /designers/:id/schedule-exceptions', () => {
  it('from만 보내면 to는 from+58일로 채워진다', async () => {
    const { designer } = await createDesigner();
    await prisma.scheduleException.create({
      data: { designerId: designer.id, date: new Date(Date.UTC(2099, 2, 10)), type: 'CLOSED' },
    });

    const res = await createTestClient().get(url(designer.id, 'from=2099-03-01'));

    expect(res.status).toBe(200);
    expect(parseSuccess(res, exceptionListSchema).data).toEqual([
      { date: '2099-03-10', type: 'CLOSED' },
    ]);
  });

  it('to만 과거로 보내면(from=오늘 > to) 400 VALIDATION_FAILED', async () => {
    const { designer } = await createDesigner();

    const res = await createTestClient().get(url(designer.id, 'to=2000-01-01'));

    expect(res.status).toBe(400);
    expect(parseFailure(res).code).toBe('VALIDATION_FAILED');
  });

  it.each(['to=2026-02-31', 'from=2026-13-01', 'from=2026-00-10'])(
    '달력에 없는 날짜(%s)는 400 VALIDATION_FAILED',
    async (query) => {
      const { designer } = await createDesigner();

      const res = await createTestClient().get(url(designer.id, query));

      expect(res.status).toBe(400);
      expect(parseFailure(res).code).toBe('VALIDATION_FAILED');
    },
  );

  it('조회 기간은 최대 366일 (OD-14)', async () => {
    const { designer } = await createDesigner();
    const client = createTestClient();

    const ok = await client.get(url(designer.id, 'from=2099-01-01&to=2100-01-02'));
    expect(ok.status).toBe(200);

    const tooLong = await client.get(url(designer.id, 'from=2099-01-01&to=2100-01-03'));
    expect(tooLong.status).toBe(400);
    expect(parseFailure(tooLong).code).toBe('VALIDATION_FAILED');
  });
});
