import prisma from '../lib/prisma';
import { fillMissingSlotsForDesigner } from '../lib/slot-sync';
import { nextKstDateTime } from '../lib/kst';

const CHUNK_SIZE = 50;

const runSlotGenerationJob = async (now: Date = new Date()): Promise<void> => {
  const designers = await prisma.designer.findMany({
    where: { deletedAt: null },
    select: { id: true },
    orderBy: { id: 'asc' },
  });

  let inserted = 0;

  for (let i = 0; i < designers.length; i += CHUNK_SIZE) {
    const chunk = designers.slice(i, i + CHUNK_SIZE);
    for (const designer of chunk) {
      const count = await prisma.$transaction((tx) =>
        fillMissingSlotsForDesigner(tx, designer.id, now),
      );
      inserted += count;
    }
  }

  console.log(
    `[slot-generation] designers=${String(designers.length)} inserted=${String(inserted)} at ${now.toISOString()}`,
  );
};

const scheduleSlotGenerationJob = (): void => {
  const scheduleNext = () => {
    const now = new Date();
    const next = nextKstDateTime(now, 2, 0);
    const delay = Math.max(next.getTime() - now.getTime(), 1000);

    setTimeout(() => {
      void runSlotGenerationJob()
        .catch((error: unknown) => {
          console.error('[slot-generation] failed', error);
        })
        .finally(() => {
          scheduleNext();
        });
    }, delay);

    console.log(`[slot-generation] next run at ${next.toISOString()} (KST 02:00)`);
  };

  scheduleNext();
};

export { runSlotGenerationJob, scheduleSlotGenerationJob };
