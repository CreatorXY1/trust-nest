import '@testing-library/jest-dom';
import { beforeAll, afterEach, afterAll } from 'vitest';
import { cleanup } from '@testing-library/react';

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
    const localStorageMock = {
        getItem: vi.fn(),
        setItem: vi.fn(),
        removeItem: vi.fn(),
        clear: vi.fn(),
    };
    global.localStorage = localStorageMock;
    global.sessionStorage = {
        getItem: vi.fn(),
        setItem: vi.fn(),
        removeItem: vi.fn(),
        clear: vi.fn(),
    };

    // Mock window.location
    delete window.location;
    window.location = {
        href: '',
        assign: vi.fn(),
        replace: vi.fn(),
        reload: vi.fn(),
    };
});
