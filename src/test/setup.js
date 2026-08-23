import '@testing-library/jest-dom';
import { beforeAll, afterEach, afterAll } from 'vitest';
import { cleanup } from '@testing-library/react';
function createStorageMock() {
    const values = new Map();
    const storage = {};

    const getItem = vi.fn((key) => values.get(String(key)) ?? null);
    const setItem = vi.fn((key, value) => {
        const storageKey = String(key);
        const storageValue = String(value);
        values.set(storageKey, storageValue);
        Object.defineProperty(storage, storageKey, {
            configurable: true,
            enumerable: true,
            value: storageValue,
            writable: true,
        });
    });
    const removeItem = vi.fn((key) => {
        const storageKey = String(key);
        values.delete(storageKey);
        delete storage[storageKey];
    });
    const clear = vi.fn(() => {
        for (const key of values.keys()) delete storage[key];
        values.clear();
    });

    Object.assign(storage, { getItem, setItem, removeItem, clear });
    return storage;
}

// Cleanup after each test case
afterEach(() => {
    cleanup();
});

// Mock environment variables for testing
beforeAll(() => {
    // Mock crypto.getRandomValues for tests
    if (!global.crypto) {
        global.crypto = {
            getRandomValues: (arr) => {
                for (let i = 0; i < arr.length; i++) {
                    arr[i] = Math.floor(Math.random() * 256);
                }
                return arr;
            }
        };
    }

    // Mock localStorage
    global.localStorage = createStorageMock();
    global.sessionStorage = createStorageMock();

    // Mock window.location
    delete window.location;
    window.location = {
        href: '',
        assign: vi.fn(),
        replace: vi.fn(),
        reload: vi.fn(),
    };
});
