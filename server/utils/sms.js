/**
 * Pluggable SMS OTP Dispatcher
 * Automatically detects configured provider via environment variables:
 *   - Fast2SMS: FAST2SMS_API_KEY
 *   - Twilio:   TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER
 *   - MSG91:    MSG91_AUTH_KEY, MSG91_TEMPLATE_ID
 *
 * If no SMS provider is configured, returns { sent: false, provider: 'none' }
 * so the API can safely expose demo_otp (unless OTP_DEMO_MODE=false).
 */

export function hasSmsProvider() {
  return Boolean(
    process.env.FAST2SMS_API_KEY ||
      (process.env.TWILIO_ACCOUNT_SID &&
        process.env.TWILIO_AUTH_TOKEN &&
        process.env.TWILIO_PHONE_NUMBER) ||
      (process.env.MSG91_AUTH_KEY && process.env.MSG91_TEMPLATE_ID)
  );
}

export function normalizeMobile(input) {
  const digits = String(input || '').replace(/\D/g, '');
  if (digits.length > 10) return digits.slice(-10);
  return digits;
}

export async function sendOtpSms(mobile, otp) {
  const clean10 = normalizeMobile(mobile);

  // 1. Fast2SMS (India)
  if (process.env.FAST2SMS_API_KEY) {
    const res = await fetch('https://www.fast2sms.com/dev/bulkV2', {
      method: 'POST',
      headers: {
        authorization: process.env.FAST2SMS_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        route: process.env.FAST2SMS_ROUTE || 'otp',
        variables_values: otp,
        flash: 0,
        numbers: clean10,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.return === false) {
      throw new Error(data.message || 'Fast2SMS failed to deliver OTP');
    }
    return { sent: true, provider: 'fast2sms' };
  }

  // 2. Twilio
  if (
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    process.env.TWILIO_PHONE_NUMBER
  ) {
    const to = clean10.length === 10 ? `+91${clean10}` : `+${String(mobile).replace(/\D/g, '')}`;
    const auth = Buffer.from(
      `${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`
    ).toString('base64');
    const body = new URLSearchParams({
      From: process.env.TWILIO_PHONE_NUMBER,
      To: to,
      Body: `Your CashFlow login OTP is ${otp}. It expires in 10 minutes. Do not share it with anyone.`,
    });
    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body,
      }
    );
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Twilio SMS failed: ${errText || res.status}`);
    }
    return { sent: true, provider: 'twilio' };
  }

  // 3. MSG91 (India)
  if (process.env.MSG91_AUTH_KEY && process.env.MSG91_TEMPLATE_ID) {
    const phone = `91${clean10}`;
    const url = `https://control.msg91.com/api/v5/otp?template_id=${encodeURIComponent(
      process.env.MSG91_TEMPLATE_ID
    )}&mobile=${encodeURIComponent(phone)}&otp=${encodeURIComponent(otp)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        authkey: process.env.MSG91_AUTH_KEY,
        'Content-Type': 'application/json',
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.type === 'error') {
      throw new Error(data.message || 'MSG91 failed to deliver OTP');
    }
    return { sent: true, provider: 'msg91' };
  }

  return { sent: false, provider: 'none' };
}
