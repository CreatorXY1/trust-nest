'use strict';

class PrivateEvidenceStorageError extends Error {
    constructor(message = 'Private evidence storage is unavailable; uploads are disabled.') {
        super(message);
        this.name = 'PrivateEvidenceStorageError';
        this.status = 503;
        this.code = 'PRIVATE_EVIDENCE_STORAGE_UNAVAILABLE';
    }
}

function createPrivateEvidenceStorage({
    mode = 'disabled',
    bucket = '',
    createClient = () => null,
} = {}) {
    const normalizedMode = String(mode ?? 'disabled').trim().toLowerCase();
    const normalizedBucket = String(bucket ?? '').trim();

    function requireConfiguredStorage() {
        if (normalizedMode !== 's3-private' || !normalizedBucket) {
            throw new PrivateEvidenceStorageError();
        }

        const client = createClient();
        if (!client || typeof client.upload !== 'function' || typeof client.getObject !== 'function') {
            throw new PrivateEvidenceStorageError();
        }

        return client;
    }

    return {
        mode: normalizedMode,
        bucket: normalizedBucket,
        isEnabled: normalizedMode === 's3-private' && Boolean(normalizedBucket),

        async upload({ buffer, mimetype, key }) {
            const client = requireConfiguredStorage();
            await client.upload({
                Bucket: normalizedBucket,
                Key: key,
                Body: buffer,
                ContentType: mimetype,
                ACL: 'private',
                ServerSideEncryption: 'AES256',
            }).promise();
            return { key };
        },

        async download(key) {
            const client = requireConfiguredStorage();
            return client.getObject({
                Bucket: normalizedBucket,
                Key: key,
            }).promise();
        },

        async delete(key) {
            const client = requireConfiguredStorage();
            if (typeof client.deleteObject !== 'function') throw new PrivateEvidenceStorageError();
            await client.deleteObject({
                Bucket: normalizedBucket,
                Key: key,
            }).promise();
        },
    };
}

module.exports = {
    PrivateEvidenceStorageError,
    createPrivateEvidenceStorage,
};
