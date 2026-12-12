import { Router } from 'express';
import multer from 'multer';
import { authenticate } from '../middleware/authenticate';
import * as controller from '../controllers/documentController';
import { uploadRateLimit } from '../middleware/requestProtection';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 0 } });
router.use(authenticate);
router.post('/upload', uploadRateLimit, upload.single('file'), controller.upload);
router.post('/:id/replace', uploadRateLimit, upload.single('file'), controller.replace);
router.get('/', controller.list);
router.get('/:id', controller.get);
router.delete('/:id', controller.remove);
export default router;
