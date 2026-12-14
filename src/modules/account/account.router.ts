import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth.middleware';
import { withdraw } from './account.controller';

const router = Router();

router.post('/withdraw', requireAuth, withdraw);

export default router;
