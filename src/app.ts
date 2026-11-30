import 'dotenv/config';
import express from 'express';

import designerRouter from './modules/designer/designer.router';

const app = express();

app.use(express.json());

app.use('/list', designerRouter);

export default app;
