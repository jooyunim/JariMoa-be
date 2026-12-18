import type { Prisma } from '@prisma/client';

/**
 * 고객에게 보이고 예약할 수 있는 디자이너 조건 ([OD-15](docs/OPEN-DECISIONS.md)).
 * `INACTIVE`(본인이 활동 중지)·정지·탈퇴는 고객 목록·상세·예약에서 없는 디자이너로 다룬다.
 */
const publicDesignerWhere = {
  deletedAt: null,
  status: 'ACTIVE',
  user: { deletedAt: null, suspendedAt: null },
} satisfies Prisma.DesignerWhereInput;

export { publicDesignerWhere };
