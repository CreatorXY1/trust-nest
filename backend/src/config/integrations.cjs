'use strict';

function createMemoryRedisFallback() {
    const store = new Map();
    return {
        get: (k) => Promise.resolve(store.get(k) ?? null),
        getdel: (k) => {
            const value = store.get(k) ?? null;
            store.delete(k);
            return Promise.resolve(value);
        },
        set: (k, v, ...args) => { store.set(k, v); return Promise.resolve('OK'); },
        setex: (k, ttl, v) => { store.set(k, v); setTimeout(() => store.delete(k), ttl * 1000); return Promise.resolve('OK'); },
        del: (k) => { store.delete(k); return Promise.resolve(1); },
        exists: (k) => Promise.resolve(store.has(k) ? 1 : 0),
    };
}

function createOptionalIntegrations() {
    let stripe;
    let AWS;
    let redis;

    if (process.env.STRIPE_SECRET_KEY) {
        stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
        console.log('[Stripe] ✓ Connected');
    } else {
        console.warn('[Stripe] ⚠ STRIPE_SECRET_KEY not set — payment routes use mock mode');
    }

    if (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) {
        AWS = require('aws-sdk');
        AWS.config.update({
            accessKeyId: process.env.AWS_ACCESS_KEY_ID,
            secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
            region: process.env.AWS_REGION ?? 'ap-southeast-1',
        });
        console.log('[AWS S3] ✓ Configured');
    }

    if (process.env.REDIS_URL) {
        const IORedis = require('ioredis');
        const redisUrl = process.env.REDIS_URL.trim();
        let usingMemoryRedis = false;
        const useMemoryRedis = (message) => {
            if (usingMemoryRedis) return;
            usingMemoryRedis = true;
            redis = createMemoryRedisFallback();
            console.warn(`[Redis] ⚠ ${message} — using in-memory fallback`);
        };

        if (!/^rediss?:\/\//i.test(redisUrl)) {
            useMemoryRedis('REDIS_URL must start with redis:// or rediss://');
        } else {
            redis = new IORedis(redisUrl, {
                lazyConnect: true,
                connectTimeout: 5000,
                maxRetriesPerRequest: 1,
                retryStrategy: () => null,
            });
            redis.on('error', (err) => useMemoryRedis(err?.code || err?.message || 'Could not connect'));
            redis.connect()
                .then(() => console.log('[Redis] ✓ Connected'))
                .catch((err) => useMemoryRedis(err?.code || err?.message || 'Could not connect'));
            console.log('[Redis] ✓ Connecting...');
        }
    } else {
        redis = createMemoryRedisFallback();
        console.warn('[Redis] ⚠ REDIS_URL not set — using in-memory fallback');
    }

    return { stripe, AWS, redis };
}

module.exports = {
    createMemoryRedisFallback,
    createOptionalIntegrations,
};
