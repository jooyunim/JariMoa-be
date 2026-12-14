import { Router } from 'express';
import {
  getDesignerList,
  getDesignerById,
  createDesigner,
  updateDesigner,
  deleteDesigner,
} from './designer.controller';

const router = Router();

router.get('/', getDesignerList);
router.get('/:id', getDesignerById);
router.post('/', createDesigner);
router.patch('/:id', updateDesigner);
router.delete('/:id', deleteDesigner);

export default router;
