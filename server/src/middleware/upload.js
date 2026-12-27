const fs = require('fs');
const path = require('path');
const multer = require('multer');

function ensureDir(subDir) {
  const localDir = path.join(__dirname, '..', '..', 'uploads', subDir);
  try {
    fs.mkdirSync(localDir, { recursive: true });
    return localDir;
  } catch {
    const tmpDir = path.join('/tmp', 'propertyinvest-uploads', subDir);
    fs.mkdirSync(tmpDir, { recursive: true });
    return tmpDir;
  }
}

function createDiskStorage(subDir) {
  return multer.diskStorage({
    destination: (_req, _file, cb) => {
      cb(null, ensureDir(subDir));
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      const base = path
        .basename(file.originalname || 'file', ext)
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 40);
      cb(null, `${Date.now()}_${base}${ext}`);
    },
  });
}

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const PROPERTY_TYPES = [...IMAGE_TYPES, 'image/svg+xml', 'application/pdf'];
const PROOF_TYPES = [...IMAGE_TYPES, 'application/pdf'];

const upload = multer({
  storage: createDiskStorage('properties'),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (PROPERTY_TYPES.includes(file.mimetype)) cb(null, true);
    else cb(new Error('Only JPG, PNG, WEBP, SVG images and PDF documents are allowed.'));
  },
});

const uploadChatImage = multer({
  storage: createDiskStorage('chat'),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (IMAGE_TYPES.includes(file.mimetype)) cb(null, true);
    else cb(new Error('Chat attachments must be JPG, PNG, or WEBP images (max 5MB).'));
  },
});

const uploadWithdrawalProof = multer({
  storage: createDiskStorage('proofs'),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (PROOF_TYPES.includes(file.mimetype)) cb(null, true);
    else cb(new Error('Payment proof must be JPG, PNG, WEBP, or PDF (max 8MB).'));
  },
});

function getUploadDir(subDir = 'properties') {
  return ensureDir(subDir);
}

module.exports = { upload, uploadChatImage, uploadWithdrawalProof, getUploadDir };
