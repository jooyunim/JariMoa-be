import 'dotenv/config';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';

import accountRouter from './modules/account/account.router';
import authRouter from './modules/auth/auth.router';
import designerRouter from './modules/designer/designer.router';
import notificationRouter, {
  adminNotificationRouter,
} from './modules/notification/notification.router';
import reservationRouter from './modules/reservation/reservation.router';
import serviceRouter from './modules/service/service.router';
import errorMiddleware from './middlewares/error.middleware';

const app = express();

const feOrigins = (process.env.FE_ORIGINS ?? 'http://localhost:3000')
  .split(',')
  .map((origin) => origin.trim())
  .filter((origin) => origin.length > 0);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || feOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
  }),
);
app.use(express.json());
app.use(cookieParser());

app.use('/auth', authRouter);
app.use('/account', accountRouter);
app.use('/designers', designerRouter);
app.use('/services', serviceRouter);
app.use('/reservations', reservationRouter);
app.use('/notifications', notificationRouter);
app.use('/admin/notifications', adminNotificationRouter);

app.use(errorMiddleware);

export default app;
