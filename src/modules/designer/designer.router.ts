import { Router } from 'express';
import { getDesignerList, getDesignerById } from './designer.controller';

const router = Router();

router.get('/list', getDesignerList);
router.get('/:id', getDesignerById);

export default router;
