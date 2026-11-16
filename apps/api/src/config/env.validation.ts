export const REQUIRED_ENV_VARS = [
  'DATABASE_URL',
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
  'JWT_ACCESS_EXPIRES_IN',
  'JWT_REFRESH_EXPIRES_IN',
] as const;

export function validateEnv(): void {
  const missingVars = REQUIRED_ENV_VARS.filter(
    (key) => !process.env[key] || process.env[key]!.trim() === '',
  );

  if (missingVars.length > 0) {
    const formattedList = missingVars.map((v) => `  - ${v}`).join('\n');
    throw new Error(
      `\n❌ Missing required environment variable(s):\n${formattedList}\n\nPlease check your .env file or refer to .env.example.\n`,
    );
  }
}

