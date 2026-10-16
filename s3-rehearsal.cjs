'use strict';

const AWS = require('aws-sdk');
const crypto = require('node:crypto');
const readline = require('node:readline');
const { createPrivateEvidenceStorage } = require('./backend/src/storage/privateEvidenceStorage.cjs');

const KNOWN_PRODUCTION_BUCKET = 'trust-nest-storage-jeffrey-124840368275-ap-southeast-2-an';

function isNotFound(error) {
    return error?.statusCode === 404 || ['NotFound', 'NoSuchKey', '404'].includes(error?.code);
}

function promptHidden(label, { optional = false } = {}) {
    const input = process.stdin;
    const output = process.stdout;
    if (!input.isTTY || typeof input.setRawMode !== 'function') {
        return Promise.reject(new Error('Run this script in an interactive PowerShell terminal.'));
    }

    return new Promise((resolve, reject) => {
        let value = '';
        const previousRawMode = Boolean(input.isRaw);
        output.write(label);
        input.setRawMode(true);
        input.resume();

        const finish = (error = null) => {
            input.off('data', onData);
            input.setRawMode(previousRawMode);
            output.write('\n');
            if (error) reject(error);
            else if (!optional && !value) reject(new Error('Credential input cannot be empty.'));
            else resolve(value);
        };

        const onData = (chunk) => {
            for (const character of String(chunk)) {
                if (character === '\u0003') return finish(new Error('Credential entry cancelled.'));
                if (character === '\r' || character === '\n') return finish();
                if (character === '\u007f' || character === '\b') {
                    if (value.length) {
                        value = value.slice(0, -1);
                        output.write('\b \b');
                    }
                    continue;
                }
                value += character;
                output.write('*');
            }
        };

        input.on('data', onData);
    });
}

async function main() {
    const bucket = String(process.env.TRUSTNEST_TEST_S3_BUCKET ?? '').trim();
    const region = String(process.env.AWS_REGION ?? '').trim();
    const configuredProductionBucket = String(process.env.SENSITIVE_EVIDENCE_S3_BUCKET ?? '').trim();

    if (!bucket || !region) {
        throw new Error('Set TRUSTNEST_TEST_S3_BUCKET and AWS_REGION.');
    }
    if (bucket.includes('<') || bucket.includes('>') || /your-test-bucket/i.test(bucket)) {
        throw new Error('Replace TRUSTNEST_TEST_S3_BUCKET with the actual non-production bucket name.');
    }
    if (bucket === KNOWN_PRODUCTION_BUCKET || bucket === configuredProductionBucket) {
        throw new Error('Refusing to run against the configured production evidence bucket.');
    }

    console.log('Enter credentials for the dedicated test-only IAM identity. Input is masked and is not written to a file.');
    const accessKeyId = await promptHidden('Test access key ID: ');
    const secretAccessKey = await promptHidden('Test secret access key: ');
    const sessionToken = await promptHidden('Test session token (press Enter if not used): ', { optional: true });
    const credentials = new AWS.Credentials(accessKeyId, secretAccessKey, sessionToken || undefined);
    const client = new AWS.S3({ region, credentials });
    const storage = createPrivateEvidenceStorage({
        mode: 's3-private',
        bucket,
        createClient: () => client,
    });

    const id = crypto.randomUUID();
    const reservationId = crypto.randomUUID();
    const stagingKey = `delivery-evidence/staging/${reservationId}/${id}`;
    const objectKey = `delivery-evidence/objects/${id}`;
    const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
    const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
    let failed = false;

    try {
        await storage.stage({
            stagingKey,
            buffer: bytes,
            contentType: 'image/jpeg',
            sha256,
            reservationId,
        });
        console.log('PASS stage upload');

        const stagedTags = await client.getObjectTagging({ Bucket: bucket, Key: stagingKey }).promise();
        const stagedTagMap = Object.fromEntries(stagedTags.TagSet.map(({ Key, Value }) => [Key, Value]));
        if (stagedTagMap.DeliveryEvidenceState !== 'STAGED'
            || stagedTagMap.ReservationId !== reservationId) {
            throw new Error('Staged object tags do not match the expected staged state.');
        }
        console.log('PASS staged object tags');

        await storage.finalize({
            stagingKey,
            objectKey,
            sizeBytes: bytes.length,
            contentType: 'image/jpeg',
            sha256,
            reservationId,
        });
        console.log('PASS integrity check, finalize/copy, and staging deletion');

        await storage.markReferenced({ objectKey, reservationId });
        console.log('PASS reference tagging');

        const downloaded = await storage.download(objectKey);
        if (!Buffer.from(downloaded.Body).equals(bytes)) {
            throw new Error('Downloaded bytes differ from the staged test bytes.');
        }
        console.log('PASS download byte comparison');

        const finalTags = await client.getObjectTagging({ Bucket: bucket, Key: objectKey }).promise();
        const finalTagMap = Object.fromEntries(finalTags.TagSet.map(({ Key, Value }) => [Key, Value]));
        if (finalTagMap.DeliveryEvidenceState !== 'REFERENCED'
            || finalTagMap.ReservationId !== reservationId) {
            throw new Error('Final object tags do not match the expected referenced state.');
        }
        console.log('PASS final object tags');

        let stagingExists = false;
        try {
            await client.headObject({ Bucket: bucket, Key: stagingKey }).promise();
            stagingExists = true;
        } catch (error) {
            if (!isNotFound(error)) throw error;
        }
        if (stagingExists) throw new Error('Staging object still exists after finalization.');
        console.log('PASS staging object absent');
    } catch (error) {
        failed = true;
        console.error('FAIL', error.code || error.name, error.message);
        if (error.requestId) console.error('AWS request ID:', error.requestId);
    } finally {
        const cleanup = await Promise.allSettled([
            client.deleteObject({ Bucket: bucket, Key: stagingKey }).promise(),
            client.deleteObject({ Bucket: bucket, Key: objectKey }).promise(),
        ]);
        const cleanupFailures = cleanup.filter((result) => result.status === 'rejected'
            && !isNotFound(result.reason));
        if (cleanupFailures.length) {
            failed = true;
            for (const result of cleanupFailures) {
                console.error('CLEANUP FAIL', result.reason?.code || result.reason?.name,
                    result.reason?.message || 'Unable to delete a test object.');
                if (result.reason?.requestId) console.error('AWS request ID:', result.reason.requestId);
            }
        } else {
            console.log('PASS cleanup: staging and final test keys are absent');
        }
    }

    if (failed) process.exitCode = 1;
}

main().catch((error) => {
    console.error('FAIL', error.code || error.name, error.message);
    if (error.requestId) console.error('AWS request ID:', error.requestId);
    process.exitCode = 1;
});
