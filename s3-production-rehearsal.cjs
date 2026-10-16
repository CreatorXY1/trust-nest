'use strict';

// Deliberately separate from s3-rehearsal.cjs, which must remain test-bucket-only.
// This script writes one synthetic object to the fixed TrustNest production bucket,
// exercises the private-evidence adapter, and deletes both generated keys.
const AWS = require('aws-sdk');
const crypto = require('node:crypto');
const { createPrivateEvidenceStorage } = require('./backend/src/storage/privateEvidenceStorage.cjs');

const PRODUCTION_BUCKET = 'trust-nest-storage-jeffrey-124840368275-ap-southeast-2-an';
const PRODUCTION_REGION = 'ap-southeast-2';
const EXPECTED_CALLER_ARN = 'arn:aws:iam::124840368275:user/TrustNestIAM';
const ACKNOWLEDGEMENT = 'WRITE-ONE-SYNTHETIC-OBJECT-TO-PRODUCTION';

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

function fail(message) {
    throw new Error(message);
}

async function main() {
    const bucket = PRODUCTION_BUCKET;
    const region = String(process.env.AWS_REGION ?? '').trim();
    const configuredBucket = String(process.env.SENSITIVE_EVIDENCE_S3_BUCKET ?? '').trim();

    if (region !== PRODUCTION_REGION) {
        fail(`Set AWS_REGION=${PRODUCTION_REGION}; refusing to use another region.`);
    }
    if (configuredBucket && configuredBucket !== bucket) {
        fail('SENSITIVE_EVIDENCE_S3_BUCKET does not match the fixed production bucket; refusing to continue.');
    }

    console.log('Production rehearsal target is fixed to the TrustNest production evidence bucket.');
    console.log('Only a four-byte synthetic JPEG will be staged, finalized, read, and deleted.');
    console.log('Credentials are masked and held in memory; they are not written to disk.');

    const accessKeyId = await promptHidden('Temporary TrustNestIAM access key ID: ');
    const secretAccessKey = await promptHidden('Temporary secret access key: ');
    const sessionToken = await promptHidden('Session token (press Enter if not used): ', { optional: true });
    const credentials = new AWS.Credentials(accessKeyId, secretAccessKey, sessionToken || undefined);
    const client = new AWS.S3({ region, credentials, maxRetries: 1, httpOptions: { timeout: 15000 } });
    const sts = new AWS.STS({ region, credentials, maxRetries: 1, httpOptions: { timeout: 15000 } });

    let identity;
    try {
        identity = await sts.getCallerIdentity({}).promise();
    } catch (error) {
        console.error('FAIL caller identity check', error.code || error.name, error.message);
        if (error.requestId) console.error('AWS request ID:', error.requestId);
        process.exitCode = 1;
        return;
    }
    if (identity.Arn !== EXPECTED_CALLER_ARN || identity.Account !== '124840368275') {
        fail(`Caller identity mismatch: expected ${EXPECTED_CALLER_ARN}; refusing to write.`);
    }
    console.log('PASS caller identity:', EXPECTED_CALLER_ARN);

    const acknowledgement = await promptHidden(`Type ${ACKNOWLEDGEMENT}: `);
    if (acknowledgement !== ACKNOWLEDGEMENT) fail('Acknowledgement did not match; no S3 write was attempted.');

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
    let finalCreated = false;

    console.log('Staging key:', stagingKey);
    console.log('Final key:', objectKey);

    try {
        await storage.stage({ stagingKey, buffer: bytes, contentType: 'image/jpeg', sha256, reservationId });
        console.log('PASS stage upload');

        const stagedTags = await client.getObjectTagging({ Bucket: bucket, Key: stagingKey }).promise();
        const stagedTagMap = Object.fromEntries(stagedTags.TagSet.map(({ Key, Value }) => [Key, Value]));
        if (stagedTagMap.DeliveryEvidenceState !== 'STAGED' || stagedTagMap.ReservationId !== reservationId) {
            throw new Error('Staged object tags do not match the expected staged state.');
        }
        console.log('PASS staged object tags');

        await storage.finalize({ stagingKey, objectKey, sizeBytes: bytes.length,
            contentType: 'image/jpeg', sha256, reservationId });
        finalCreated = true;
        console.log('PASS integrity check, finalize/copy, and staging deletion');

        await storage.markReferenced({ objectKey, reservationId });
        console.log('PASS reference tagging');

        const downloaded = await storage.download(objectKey);
        if (!Buffer.from(downloaded.Body).equals(bytes)) throw new Error('Downloaded bytes differ from the synthetic input.');
        console.log('PASS download byte comparison');

        const finalTags = await client.getObjectTagging({ Bucket: bucket, Key: objectKey }).promise();
        const finalTagMap = Object.fromEntries(finalTags.TagSet.map(({ Key, Value }) => [Key, Value]));
        if (finalTagMap.DeliveryEvidenceState !== 'REFERENCED' || finalTagMap.ReservationId !== reservationId) {
            throw new Error('Final object tags do not match the expected referenced state.');
        }
        console.log('PASS final object tags');
    } catch (error) {
        failed = true;
        console.error('FAIL', error.code || error.name, error.message);
        if (error.requestId) console.error('AWS request ID:', error.requestId);
    } finally {
        const cleanup = await Promise.allSettled([
            client.deleteObject({ Bucket: bucket, Key: stagingKey }).promise(),
            client.deleteObject({ Bucket: bucket, Key: objectKey }).promise(),
        ]);
        const cleanupFailures = cleanup.filter((result) => result.status === 'rejected');
        if (cleanupFailures.length) {
            failed = true;
            for (const result of cleanupFailures) {
                const error = result.reason;
                console.error('CLEANUP FAIL', error?.code || error?.name, error?.message || 'Unable to delete a generated object.');
                if (error?.requestId) console.error('AWS request ID:', error.requestId);
            }
        } else {
            console.log('PASS cleanup delete requests accepted for both generated keys');
            if (finalCreated) console.log('Verify the generated keys are absent in S3 after the run.');
        }
    }

    if (failed) process.exitCode = 1;
}

main().catch((error) => {
    console.error('FAIL', error.code || error.name, error.message);
    if (error.requestId) console.error('AWS request ID:', error.requestId);
    process.exitCode = 1;
});
