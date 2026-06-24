'use strict';

const multer = require('multer');

const MAX_PRODUCT_IMAGES = 15;
const PRODUCT_IMAGE_MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB each
const MESSAGE_ATTACHMENT_MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB
const PROFILE_AVATAR_MAX_FILE_SIZE_BYTES = 6 * 1024 * 1024; // 6 MB
const TRADING_PHOTO_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const TRADING_VIDEO_MIME_TYPES = ['video/mp4', 'video/quicktime'];
const TRADING_PHOTO_MAX_BYTES = 10 * 1024 * 1024; // 10 MB
const TRADING_VIDEO_MAX_BYTES = 100 * 1024 * 1024; // 100 MB

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 100 * 1024 * 1024 }, // 100 MB
    fileFilter: (_, file, cb) => {
        const allowed = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime', 'image/gif'];
        cb(null, allowed.includes(file.mimetype));
    },
});

const productImageUpload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: PRODUCT_IMAGE_MAX_FILE_SIZE_BYTES,
        files: MAX_PRODUCT_IMAGES,
    },
    fileFilter: (_, file, cb) => {
        const allowedImageTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
        cb(null, allowedImageTypes.includes(file.mimetype));
    },
});

const messageAttachmentUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MESSAGE_ATTACHMENT_MAX_FILE_SIZE_BYTES, files: 1 },
    fileFilter: (_, file, cb) => {
        const mime = String(file.mimetype || '').toLowerCase();
        const allowed =
            mime.startsWith('image/') ||
            mime.startsWith('video/') ||
            [
                'application/pdf',
                'text/plain',
                'application/msword',
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                'application/vnd.ms-excel',
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'application/vnd.ms-powerpoint',
                'application/vnd.openxmlformats-officedocument.presentationml.presentation',
                'application/zip',
                'application/x-zip-compressed',
            ].includes(mime);
        cb(null, allowed);
    },
});

const profileAvatarUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: PROFILE_AVATAR_MAX_FILE_SIZE_BYTES, files: 1 },
    fileFilter: (_, file, cb) => {
        const allowedImageTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
        cb(null, allowedImageTypes.includes(String(file.mimetype || '').toLowerCase()));
    },
});

const disputeEvidenceUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 20 * 1024 * 1024 }, // 20 MB max
    fileFilter: (req, file, cb) => {
        const mime = String(file.mimetype || '').toLowerCase();
        if (mime.startsWith('image/') || mime.startsWith('video/') || mime === 'application/pdf') {
            cb(null, true);
        } else {
            cb(new Error('Only images, videos, and PDFs are allowed for dispute evidence'));
        }
    },
});

const tradingMediaUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: TRADING_VIDEO_MAX_BYTES, files: 11 }, // up to 10 photos + 1 video
    fileFilter: (_, file, cb) => {
        const allowed = [...TRADING_PHOTO_MIME_TYPES, ...TRADING_VIDEO_MIME_TYPES];
        cb(null, allowed.includes(file.mimetype));
    },
});

module.exports = {
    MAX_PRODUCT_IMAGES,
    PRODUCT_IMAGE_MAX_FILE_SIZE_BYTES,
    MESSAGE_ATTACHMENT_MAX_FILE_SIZE_BYTES,
    PROFILE_AVATAR_MAX_FILE_SIZE_BYTES,
    TRADING_PHOTO_MIME_TYPES,
    TRADING_VIDEO_MIME_TYPES,
    TRADING_PHOTO_MAX_BYTES,
    TRADING_VIDEO_MAX_BYTES,
    upload,
    productImageUpload,
    messageAttachmentUpload,
    profileAvatarUpload,
    disputeEvidenceUpload,
    tradingMediaUpload,
};
