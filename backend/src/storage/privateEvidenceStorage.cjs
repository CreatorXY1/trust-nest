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

        async stage({ stagingKey, buffer, contentType, sha256, reservationId }) {
            const client = requireConfiguredStorage();
            await client.upload({
                Bucket: normalizedBucket,
                Key: stagingKey,
                Body: buffer,
                ContentType: contentType,
                Metadata: { 'sha256': sha256, 'reservation-id': reservationId },
                Tagging: `DeliveryEvidenceState=STAGED&ReservationId=${encodeURIComponent(reservationId)}`,
                ACL: 'private',
                ServerSideEncryption: 'AES256',
            }).promise();
            return { stagingKey };
        },

        async finalize({ stagingKey, objectKey, sizeBytes, contentType, sha256, reservationId }) {
            const client = requireConfiguredStorage();
            if (typeof client.copyObject !== 'function' || typeof client.deleteObject !== 'function') {
                throw new PrivateEvidenceStorageError();
            }
            const head = await client.headObject({ Bucket: normalizedBucket, Key: stagingKey }).promise();
            if (Number(head.ContentLength) !== Number(sizeBytes)
                || head.Metadata?.sha256 !== sha256
                || head.Metadata?.['reservation-id'] !== reservationId) {
                throw new PrivateEvidenceStorageError('Staged evidence integrity check failed.');
            }
            const source = `${normalizedBucket}/${String(stagingKey).split('/').map(encodeURIComponent).join('/')}`;
            await client.copyObject({
                Bucket: normalizedBucket,
                Key: objectKey,
                CopySource: source,
                MetadataDirective: 'REPLACE',
                Metadata: { 'sha256': sha256, 'reservation-id': reservationId },
                TaggingDirective: 'REPLACE',
                Tagging: `DeliveryEvidenceState=FINALIZED&ReservationId=${encodeURIComponent(reservationId)}`,
                ContentType: contentType,
                ACL: 'private',
                ServerSideEncryption: 'AES256',
            }).promise();
            await client.deleteObject({ Bucket: normalizedBucket, Key: stagingKey }).promise();
            return { objectKey };
        },

        async markReferenced({ objectKey, reservationId }) {
            const client = requireConfiguredStorage();
            if (typeof client.putObjectTagging !== 'function') throw new PrivateEvidenceStorageError();
            await client.putObjectTagging({
                Bucket: normalizedBucket,
                Key: objectKey,
                Tagging: { TagSet: [
                    { Key: 'DeliveryEvidenceState', Value: 'REFERENCED' },
                    { Key: 'ReservationId', Value: reservationId },
                ] },
            }).promise();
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
