import multer from 'multer';
import { config } from '../config.js';
import { HttpError } from './errors.js';
import { ALLOWED_UPLOAD_TYPES } from '../services/storage.service.js';

export const upload = multer({
  // Buffer di memori saja: penulisan ke disk atau object storage dilakukan
  // storage.service setelah berkas lolos filter di bawah.
  storage: multer.memoryStorage(),
  limits: { fileSize: config.upload.maxMb * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_UPLOAD_TYPES.has(file.mimetype)) {
      return cb(null, true);
    }
    cb(new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Hanya berkas PDF atau EPUB yang diizinkan.'));
  },
});
