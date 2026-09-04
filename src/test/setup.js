import '@testing-library/jest-dom';
import { beforeAll, afterEach, afterAll, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { server } from './mocks/server.js';

// Silence act(...) warnings from React 18 + Testing Library async updates
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Start MSW server and mock environment variables for all tests
beforeAll(() => {
    // Start MSW server for intercepting API calls
    server.listen({ onUnhandledRequest: 'warn' });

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

    // Stateful storage mock so getItem reflects prior setItem calls within a test.
    // vi.fn() wrappers are added so tests can assert on calls.
    function makeStorageMock() {
        const store = {};
        return {
            getItem: vi.fn((key) => store[key] ?? null),
            setItem: vi.fn((key, value) => { store[key] = String(value); }),
            removeItem: vi.fn((key) => { delete store[key]; }),
            clear: vi.fn(() => { Object.keys(store).forEach((k) => delete store[k]); }),
            get length() { return Object.keys(store).length; },
            key: vi.fn((index) => Object.keys(store)[index] ?? null),
        };
    }

    global.localStorage = makeStorageMock();
    global.sessionStorage = makeStorageMock();

    // Mock window.location
    delete window.location;
    window.location = {
        href: '',
        assign: vi.fn(),
        replace: vi.fn(),
        reload: vi.fn(),
    };
});

// Reset handlers after each test
afterEach(() => {
    server.resetHandlers();
    cleanup();
});

// Stop server after all tests
afterAll(() => {
    server.close();
});
