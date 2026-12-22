/**
 * Transparent Loan Interest & Repayment Schedule Engine
 * Supports: flat, reducing_balance, simple, monthly, daily
 */

export function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function addDate(dateStr, amount, unit) {
  const d = new Date(dateStr + 'T00:00:00Z');
  if (unit === 'days') {
    d.setUTCDate(d.getUTCDate() + amount);
  } else if (unit === 'weeks') {
    d.setUTCDate(d.getUTCDate() + amount * 7);
  } else if (unit === 'biweekly') {
    d.setUTCDate(d.getUTCDate() + amount * 14);
  } else {
    // months
    const origDay = d.getUTCDate();
    d.setUTCMonth(d.getUTCMonth() + amount);
    if (d.getUTCDate() < origDay) {
      d.setUTCDate(0);
    }
  }
  return d.toISOString().slice(0, 10);
}

export function toDays(durationValue, durationUnit) {
  const v = Number(durationValue) || 1;
  if (durationUnit === 'days') return v;
  if (durationUnit === 'weeks') return v * 7;
  return Math.round(v * 30.4375);
}

export function toMonths(durationValue, durationUnit) {
  const v = Number(durationValue) || 1;
  if (durationUnit === 'months') return v;
  if (durationUnit === 'weeks') return (v * 7) / 30.4375;
  return v / 30.4375;
}

export function toYears(durationValue, durationUnit) {
  const v = Number(durationValue) || 1;
  if (durationUnit === 'months') return v / 12;
  if (durationUnit === 'weeks') return (v * 7) / 365;
  return v / 365;
}

export function getInstallmentCount(durationValue, durationUnit, repaymentFrequency) {
  if (repaymentFrequency === 'bullet') return 1;
  const days = toDays(durationValue, durationUnit);
  if (repaymentFrequency === 'daily') return Math.max(1, Math.round(days));
  if (repaymentFrequency === 'weekly') return Math.max(1, Math.round(days / 7));
  if (repaymentFrequency === 'biweekly') return Math.max(1, Math.round(days / 14));
  // monthly
  return Math.max(1, Math.round(toMonths(durationValue, durationUnit)));
}

export function periodsPerYear(repaymentFrequency) {
  switch (repaymentFrequency) {
    case 'daily':
      return 365;
    case 'weekly':
      return 52;
    case 'biweekly':
      return 26;
    case 'monthly':
    default:
      return 12;
  }
}

export function freqToUnit(repaymentFrequency) {
  switch (repaymentFrequency) {
    case 'daily':
      return { step: 1, unit: 'days' };
    case 'weekly':
      return { step: 1, unit: 'weeks' };
    case 'biweekly':
      return { step: 1, unit: 'biweekly' };
    case 'monthly':
    default:
      return { step: 1, unit: 'months' };
  }
}

export function calculateLoan({
  principal_amount,
  interest_rate,
  interest_method,
  duration_value,
  duration_unit = 'months',
  repayment_frequency = 'monthly',
  disbursement_date,
  processing_fee = 0,
}) {
  const P = round2(Number(principal_amount) || 0);
  const rate = Number(interest_rate) || 0;
  const durVal = Math.max(1, Number(duration_value) || 1);
  const fee = round2(Number(processing_fee) || 0);
  const startDate = disbursement_date || new Date().toISOString().slice(0, 10);

  const n = getInstallmentCount(durVal, duration_unit, repayment_frequency);
  const months = toMonths(durVal, duration_unit);
  const days = toDays(durVal, duration_unit);
  const years = toYears(durVal, duration_unit);

  let totalInterest = 0;
  const schedule = [];
  const { step, unit } = freqToUnit(repayment_frequency);

  if (interest_method === 'reducing_balance' && repayment_frequency !== 'bullet') {
    const ppy = periodsPerYear(repayment_frequency);
    const periodicRate = rate / 100 / ppy;
    let emi;
    if (periodicRate === 0) {
      emi = P / n;
    } else {
      const factor = Math.pow(1 + periodicRate, n);
      emi = (P * periodicRate * factor) / (factor - 1);
    }
    let balance = P;
    for (let i = 1; i <= n; i++) {
      const intDue = round2(balance * periodicRate);
      let prinDue = round2(emi - intDue);
      if (i === n) {
        prinDue = round2(balance);
      }
      const totalDue = round2(prinDue + intDue);
      balance = round2(Math.max(0, balance - prinDue));
      totalInterest = round2(totalInterest + intDue);
      schedule.push({
        installment_no: i,
        due_date: addDate(startDate, i * step, unit),
        principal_due: prinDue,
        interest_due: intDue,
        fee_due: 0,
        total_due: totalDue,
        balance_after: balance,
      });
    }
  } else {
    if (interest_method === 'flat') {
      // Rate is annual % flat over the loan duration
      totalInterest = round2(P * (rate / 100) * years);
    } else if (interest_method === 'simple') {
      // Classic simple interest: P * R * T / 100
      totalInterest = round2((P * rate * years) / 100);
    } else if (interest_method === 'monthly') {
      // Rate is % per month
      totalInterest = round2(P * (rate / 100) * months);
    } else if (interest_method === 'daily') {
      // Rate is % per day
      totalInterest = round2(P * (rate / 100) * days);
    } else {
      // reducing_balance with bullet falls back to simple interest
      totalInterest = round2((P * rate * years) / 100);
    }

    let remPrin = P;
    let remInt = totalInterest;
    const basePrin = round2(P / n);
    const baseInt = round2(totalInterest / n);

    for (let i = 1; i <= n; i++) {
      const isLast = i === n;
      const prinDue = isLast ? round2(remPrin) : basePrin;
      const intDue = isLast ? round2(remInt) : baseInt;
      const dueDate =
        repayment_frequency === 'bullet'
          ? addDate(startDate, durVal, duration_unit)
          : addDate(startDate, i * step, unit);
      remPrin = round2(remPrin - prinDue);
      remInt = round2(remInt - intDue);
      schedule.push({
        installment_no: i,
        due_date: dueDate,
        principal_due: prinDue,
        interest_due: intDue,
        fee_due: 0,
        total_due: round2(prinDue + intDue),
        balance_after: Math.max(0, remPrin),
      });
    }
  }

  const totalPayable = round2(P + totalInterest + fee);
  const installmentAmount = schedule.length > 0 ? schedule[0].total_due : totalPayable;
  const maturityDate =
    schedule.length > 0
      ? schedule[schedule.length - 1].due_date
      : addDate(startDate, durVal, duration_unit);

  return {
    principal_amount: P,
    interest_rate: rate,
    interest_method,
    duration_value: durVal,
    duration_unit,
    repayment_frequency,
    processing_fee: fee,
    total_interest: totalInterest,
    total_payable: totalPayable,
    installment_amount: installmentAmount,
    total_installments: schedule.length,
    maturity_date: maturityDate,
    schedule,
  };
}

/**
 * Transparently allocate a repayment amount:
 * Priority: outstanding fees -> outstanding interest -> outstanding principal
 */
export function allocatePayment(loan, amount, txnType = 'partial_repayment') {
  const amt = round2(Number(amount) || 0);
  if (txnType === 'principal_repayment') {
    const prin = round2(Math.min(amt, loan.outstanding_principal));
    return { fee: 0, interest: 0, principal: prin, excess: round2(amt - prin) };
  }
  if (txnType === 'interest_payment') {
    const interest = round2(Math.min(amt, loan.outstanding_interest));
    return { fee: 0, interest, principal: 0, excess: round2(amt - interest) };
  }
  const feeDue = round2(Math.max(0, loan.outstanding_fees || 0));
  const intDue = round2(Math.max(0, loan.outstanding_interest || 0));
  const prinDue = round2(Math.max(0, loan.outstanding_principal || 0));

  const fee = round2(Math.min(amt, feeDue));
  let rem = round2(amt - fee);
  const interest = round2(Math.min(rem, intDue));
  rem = round2(rem - interest);
  const principal = round2(Math.min(rem, prinDue));
  rem = round2(rem - principal);

  return { fee, interest, principal, excess: rem };
}

export const INTEREST_METHOD_LABELS = {
  flat: 'Flat Interest (Annual %)',
  reducing_balance: 'Reducing Balance (EMI)',
  simple: 'Simple Interest (Annual %)',
  monthly: 'Monthly Rate (% / Month)',
  daily: 'Daily Rate (% / Day)',
};
