import 'dotenv/config';
import app from './app';
import { scheduleReservationReminderJob } from './jobs/reservation-reminder';
import { scheduleSlotGenerationJob } from './jobs/slot-generation';

const PORT = Number(process.env.PORT) || 3000;

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${String(PORT)}`);
  scheduleSlotGenerationJob();
  scheduleReservationReminderJob();
});
