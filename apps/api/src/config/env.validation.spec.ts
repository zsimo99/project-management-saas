import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { validateEnv, REQUIRED_ENV_VARS } from './env.validation.js';

describe('validateEnv', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    // Populate all required variables
    for (const key of REQUIRED_ENV_VARS) {
      process.env[key] = 'valid_value';
    }
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('should not throw if all required env vars are present', () => {
    expect(() => validateEnv()).not.toThrow();
  });

  it('should throw if any required env var is missing', () => {
    delete process.env['DATABASE_URL'];

    expect(() => validateEnv()).toThrowError(
      /Missing required environment variable\(s\):[\s\S]*- DATABASE_URL/,
    );
  });

  it('should throw if any required env var is empty string', () => {
    process.env['JWT_REFRESH_SECRET'] = '   ';

    expect(() => validateEnv()).toThrowError(
      /Missing required environment variable\(s\):[\s\S]*- JWT_REFRESH_SECRET/,
    );
  });
});

