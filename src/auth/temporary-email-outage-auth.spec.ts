import {
  isTemporaryEmailOutageAuthBypassEnabled,
  isTemporaryTestOtpCode,
  isTemporaryTestPassword,
  isZerosOnlySecret,
} from './temporary-email-outage-auth';

describe('temporary email outage auth helpers', () => {
  const originalNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
  });

  it('enables the temporary bypass only in production', () => {
    process.env.NODE_ENV = 'production';
    expect(isTemporaryEmailOutageAuthBypassEnabled()).toBe(true);

    process.env.NODE_ENV = 'test';
    expect(isTemporaryEmailOutageAuthBypassEnabled()).toBe(false);
  });

  it('accepts only the 6-digit zeros OTP and zeros-only passwords', () => {
    expect(isTemporaryTestOtpCode('000000')).toBe(true);
    expect(isTemporaryTestOtpCode('123456')).toBe(false);
    expect(isZerosOnlySecret('000000')).toBe(true);
    expect(isTemporaryTestPassword('000000')).toBe(true);
    expect(isTemporaryTestPassword('00000')).toBe(false);
    expect(isTemporaryTestPassword('000001')).toBe(false);
  });
});
