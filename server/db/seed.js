import { all, get, run, setSetting } from './index.js';
import { hashPassword, encryptText, maskIdNumber } from '../utils/crypto.js';
import { calculateLoan, addDate, round2, allocatePayment } from '../utils/interest.js';
import { syncLoanSchedule, logAudit } from '../utils/services.js';

function isoDaysAgo(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

export function seedIfEmpty() {
  const existing = get('SELECT COUNT(*) AS cnt FROM users');
  if (existing && existing.cnt > 0) return false;

  console.log('Seeding CashFlow demo database...');

  // Settings
  setSetting('enterprise', {
    name: 'CashFlow FinServe Pvt. Ltd.',
    tagline: 'Trusted Micro-Lending & Financial Services',
    phone: '+91 98765 43210',
    email: 'support@cashflowfinserve.in',
    address: '2nd Floor, MG Road Plaza, Bengaluru, Karnataka 560001',
    gstin: '29AABCC1234F1Z5',
    currency: 'INR',
    currency_symbol: '₹',
    receipt_footer: 'This is a computer-generated receipt and requires no physical signature unless stated.',
    authorized_signatory: 'Authorized Signatory — CashFlow FinServe',
    default_terms:
      '1. Repayment must be made on or before the agreed due date.\n2. Late payments may attract additional charges as per enterprise policy.\n3. Pre-closure is allowed upon full settlement of outstanding principal, accrued interest, and applicable fees.',
    logo_url: '',
  });

  setSetting('loan_defaults', {
    default_interest_method: 'reducing_balance',
    default_interest_rate: 18,
    default_duration_value: 12,
    default_duration_unit: 'months',
    default_repayment_frequency: 'monthly',
    default_processing_fee_pct: 1.5,
    late_fee_amount: 250,
    allowed_payment_methods: ['cash', 'upi', 'bank_transfer', 'other'],
  });

  setSetting('notifications', {
    in_app_enabled: true,
    sms_enabled: true,
    whatsapp_enabled: false,
    email_enabled: true,
    upcoming_days_before: 3,
    templates: {
      upcoming_due: 'Dear {name}, your installment of {amount} for loan {loan_ref} is due on {due_date}. Please pay on time to maintain a great credit score.',
      overdue: 'Reminder: Your installment of {amount} for loan {loan_ref} is overdue since {due_date}. Kindly clear it at the earliest.',
      payment_received: 'Thank you {name}! We received {amount} for loan {loan_ref} (Txn: {txn_code}). Outstanding balance: {balance}.',
      loan_approved: 'Congratulations {name}! Your loan {loan_ref} of {amount} has been approved.',
      loan_completed: 'Congratulations {name}! Your loan {loan_ref} has been fully settled and closed.',
    },
  });

  setSetting('security', {
    otp_login_enabled: true,
    session_timeout_hours: 168,
    require_id_for_kyc: true,
    prevent_duplicate_txn_seconds: 60,
  });

  // Users
  const adminRes = run(
    `INSERT INTO users (name, email, mobile, password_hash, role, status)
     VALUES (?, ?, ?, ?, 'admin', 'active')`,
    ['Vikram Mehta', 'admin@cashflow.in', '9876500001', hashPassword('admin123')]
  );
  const adminId = Number(adminRes.lastInsertRowid);

  const staffRes = run(
    `INSERT INTO users (name, email, mobile, password_hash, role, status, permissions_json)
     VALUES (?, ?, ?, ?, 'staff', 'active', ?)`,
    [
      'Ananya Nair',
      'staff@cashflow.in',
      '9876500002',
      hashPassword('staff123'),
      JSON.stringify({
        manage_customers: true,
        create_loans: true,
        record_repayments: true,
        view_transactions: true,
        approve_loans: false,
        view_reports: true,
      }),
    ]
  );
  const staffId = Number(staffRes.lastInsertRowid);

  const staff2Res = run(
    `INSERT INTO users (name, email, mobile, password_hash, role, status, permissions_json)
     VALUES (?, ?, ?, ?, 'staff', 'active', ?)`,
    [
      'Rohan Kulkarni',
      'rohan@cashflow.in',
      '9876500003',
      hashPassword('staff123'),
      JSON.stringify({
        manage_customers: true,
        create_loans: true,
        record_repayments: true,
        view_transactions: true,
        approve_loans: false,
        view_reports: false,
      }),
    ]
  );
  const staff2Id = Number(staff2Res.lastInsertRowid);

  // Customers
  const customerSeeds = [
    {
      code: 'CUST-0001',
      name: 'Rajesh Sharma',
      mobile: '9876543210',
      email: 'rajesh.sharma@example.com',
      address: '14 Indiranagar 2nd Stage, Bengaluru',
      dob: '1988-04-12',
      id_type: 'Aadhaar',
      id_num: '451289652314',
      occ: 'Retail Shop Owner',
      income: 65000,
    },
    {
      code: 'CUST-0002',
      name: 'Priya Patel',
      mobile: '9876543211',
      email: 'priya.patel@example.com',
      address: '28 Koramangala 4th Block, Bengaluru',
      dob: '1992-08-22',
      id_type: 'PAN',
      id_num: 'ABCPP4829K',
      occ: 'Boutique Entrepreneur',
      income: 82000,
    },
    {
      code: 'CUST-0003',
      name: 'Arjun Verma',
      mobile: '9876543212',
      email: 'arjun.verma@example.com',
      address: '9 Jayanagar 3rd Block, Bengaluru',
      dob: '1985-11-03',
      id_type: 'Aadhaar',
      id_num: '782341908762',
      occ: 'Auto Workshop Owner',
      income: 54000,
    },
    {
      code: 'CUST-0004',
      name: 'Sneha Reddy',
      mobile: '9876543213',
      email: 'sneha.reddy@example.com',
      address: '42 HSR Layout Sector 2, Bengaluru',
      dob: '1995-02-19',
      id_type: 'PAN',
      id_num: 'BCDSR9012M',
      occ: 'Bakery Owner',
      income: 48000,
    },
    {
      code: 'CUST-0005',
      name: 'Karthik Iyer',
      mobile: '9876543214',
      email: 'karthik.iyer@example.com',
      address: '5 Malleshwaram 8th Cross, Bengaluru',
      dob: '1990-07-08',
      id_type: 'Aadhaar',
      id_num: '612398745019',
      occ: 'Freelance Designer',
      income: 75000,
    },
    {
      code: 'CUST-0006',
      name: 'Meena Joshi',
      mobile: '9876543215',
      email: 'meena.joshi@example.com',
      address: '71 Whitefield Main Rd, Bengaluru',
      dob: '1983-12-30',
      id_type: 'Aadhaar',
      id_num: '334455667788',
      occ: 'Tiffin Services',
      income: 42000,
    },
    {
      code: 'CUST-0007',
      name: 'Suresh Gowda',
      mobile: '9876543216',
      email: 'suresh.gowda@example.com',
      address: '19 Rajajinagar 1st Block, Bengaluru',
      dob: '1979-05-15',
      id_type: 'Voter ID',
      id_num: 'KA/04/198/445123',
      occ: 'Transport Contractor',
      income: 95000,
    },
    {
      code: 'CUST-0008',
      name: 'Neha Kapoor',
      mobile: '9876543217',
      email: 'neha.kapoor@example.com',
      address: '33 BTM Layout 2nd Stage, Bengaluru',
      dob: '1994-09-27',
      id_type: 'PAN',
      id_num: 'DEFNK3344P',
      occ: 'Salon Owner',
      income: 60000,
    },
  ];

  const customerIds = [];
  const customerUserIds = [];
  for (const c of customerSeeds) {
    const uRes = run(
      `INSERT INTO users (name, email, mobile, password_hash, role, status)
       VALUES (?, ?, ?, ?, 'customer', 'active')`,
      [c.name, c.email, c.mobile, hashPassword('customer123')]
    );
    const uid = Number(uRes.lastInsertRowid);
    customerUserIds.push(uid);

    const cRes = run(
      `INSERT INTO customers (customer_code, user_id, full_name, mobile, email, address, dob, id_type, id_number_encrypted, id_number_masked, kyc_verified, occupation, monthly_income, status, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 'active', ?)`,
      [
        c.code,
        uid,
        c.name,
        c.mobile,
        c.email,
        c.address,
        c.dob,
        c.id_type,
        encryptText(c.id_num),
        maskIdNumber(c.id_num),
        c.occ,
        c.income,
        adminId,
      ]
    );
    customerIds.push(Number(cRes.lastInsertRowid));
  }

  let txnCounter = 1;
  const yr = new Date().getFullYear();
  const nextTxn = () => `TXN-${yr}-${String(txnCounter++).padStart(5, '0')}`;

  function createSeedLoan({
    ref,
    custIdx,
    principal,
    rate,
    method,
    duration,
    unit,
    freq,
    disbDaysAgo,
    fee,
    status = 'active',
    paidInstallments = 0,
    notes = '',
  }) {
    const disbDate = isoDaysAgo(disbDaysAgo);
    const calc = calculateLoan({
      principal_amount: principal,
      interest_rate: rate,
      interest_method: method,
      duration_value: duration,
      duration_unit: unit,
      repayment_frequency: freq,
      disbursement_date: disbDate,
      processing_fee: fee,
    });

    const isDisbursed = !['pending', 'approved', 'rejected', 'cancelled'].includes(status);
    const lRes = run(
      `INSERT INTO loans (
        loan_ref, customer_id, principal_amount, interest_rate, interest_method,
        duration_value, duration_unit, repayment_frequency, disbursement_date, maturity_date,
        processing_fee, total_interest, total_payable, installment_amount, total_installments,
        paid_principal, paid_interest, paid_fees, total_paid,
        outstanding_principal, outstanding_interest, outstanding_fees, total_outstanding,
        status, terms_locked, notes, terms_text, approved_by, approved_at, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        ref,
        customerIds[custIdx],
        calc.principal_amount,
        calc.interest_rate,
        calc.interest_method,
        calc.duration_value,
        calc.duration_unit,
        calc.repayment_frequency,
        disbDate,
        calc.maturity_date,
        calc.processing_fee,
        calc.total_interest,
        calc.total_payable,
        calc.installment_amount,
        calc.total_installments,
        calc.principal_amount,
        calc.total_interest,
        calc.processing_fee,
        calc.total_payable,
        status,
        isDisbursed ? 1 : 0,
        notes,
        'Standard CashFlow lending agreement terms apply.',
        status !== 'pending' ? adminId : null,
        status !== 'pending' ? `${disbDate} 10:00:00` : null,
        custIdx % 2 === 0 ? adminId : staffId,
      ]
    );
    const loanId = Number(lRes.lastInsertRowid);

    for (const s of calc.schedule) {
      run(
        `INSERT INTO repayment_schedules (loan_id, installment_no, due_date, principal_due, interest_due, fee_due, total_due, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
        [loanId, s.installment_no, s.due_date, s.principal_due, s.interest_due, s.fee_due, s.total_due]
      );
    }

    if (isDisbursed) {
      run(
        `INSERT INTO transactions (txn_code, customer_id, loan_id, txn_date, amount, principal_component, interest_component, fee_component, txn_type, payment_method, status, reference_no, recorded_by, description)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, 'disbursement', 'bank_transfer', 'completed', ?, ?, ?)`,
        [
          nextTxn(),
          customerIds[custIdx],
          loanId,
          `${disbDate} 11:30:00`,
          calc.principal_amount,
          calc.principal_amount,
          calc.processing_fee,
          `NEFT${100000 + loanId * 137}`,
          adminId,
          `Loan disbursement for ${ref}`,
        ]
      );

      // Post repayments for paidInstallments
      const methods = ['upi', 'bank_transfer', 'cash'];
      let paidP = 0;
      let paidI = 0;
      let paidF = 0;
      for (let i = 0; i < Math.min(paidInstallments, calc.schedule.length); i++) {
        const inst = calc.schedule[i];
        const loanSnap = get('SELECT * FROM loans WHERE id = ?', [loanId]);
        const isFirst = i === 0 && calc.processing_fee > 0;
        const payAmt = round2(inst.total_due + (isFirst ? calc.processing_fee : 0));
        const alloc = allocatePayment(
          {
            outstanding_principal: round2(calc.principal_amount - paidP),
            outstanding_interest: round2(calc.total_interest - paidI),
            outstanding_fees: round2(calc.processing_fee - paidF),
          },
          payAmt,
          i === calc.schedule.length - 1 ? 'full_settlement' : 'partial_repayment'
        );
        paidP = round2(paidP + alloc.principal);
        paidI = round2(paidI + alloc.interest);
        paidF = round2(paidF + alloc.fee);
        const txnDate = inst.due_date <= isoDaysAgo(0) ? inst.due_date : isoDaysAgo(0);
        run(
          `INSERT INTO transactions (txn_code, customer_id, loan_id, txn_date, amount, principal_component, interest_component, fee_component, txn_type, payment_method, status, reference_no, recorded_by, description)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?, ?)`,
          [
            nextTxn(),
            customerIds[custIdx],
            loanId,
            `${txnDate} 14:15:00`,
            payAmt,
            alloc.principal,
            alloc.interest,
            alloc.fee,
            i === calc.schedule.length - 1 ? 'full_settlement' : 'partial_repayment',
            methods[(i + custIdx) % methods.length],
            `UPI${200000 + txnCounter * 41}`,
            i % 2 === 0 ? staffId : staff2Id,
            `Installment #${inst.installment_no} repayment`,
          ]
        );
        if (!loanSnap) break;
      }

      const outP = round2(Math.max(0, calc.principal_amount - paidP));
      const outI = round2(Math.max(0, calc.total_interest - paidI));
      const outF = round2(Math.max(0, calc.processing_fee - paidF));
      const totPaid = round2(paidP + paidI + paidF);
      const totOut = round2(outP + outI + outF);

      run(
        `UPDATE loans
         SET paid_principal = ?, paid_interest = ?, paid_fees = ?, total_paid = ?,
             outstanding_principal = ?, outstanding_interest = ?, outstanding_fees = ?, total_outstanding = ?,
             status = ?, closed_at = CASE WHEN ? <= 0.01 THEN datetime('now') ELSE NULL END
         WHERE id = ?`,
        [
          paidP,
          paidI,
          paidF,
          totPaid,
          outP,
          outI,
          outF,
          totOut,
          totOut <= 0.01 ? 'completed' : status,
          totOut,
          loanId,
        ]
      );
      syncLoanSchedule(loanId);
    }

    return loanId;
  }

  // Diverse loan portfolio across all 5 interest methods & statuses
  const l1 = createSeedLoan({
    ref: `LN-${yr}-0001`,
    custIdx: 0,
    principal: 150000,
    rate: 16,
    method: 'reducing_balance',
    duration: 12,
    unit: 'months',
    freq: 'monthly',
    disbDaysAgo: 125,
    fee: 2000,
    status: 'partially_paid',
    paidInstallments: 4,
    notes: 'Shop inventory expansion loan',
  });

  const l2 = createSeedLoan({
    ref: `LN-${yr}-0002`,
    custIdx: 1,
    principal: 100000,
    rate: 14,
    method: 'flat',
    duration: 10,
    unit: 'months',
    freq: 'monthly',
    disbDaysAgo: 100,
    fee: 1500,
    status: 'partially_paid',
    paidInstallments: 3,
    notes: 'Boutique seasonal stock financing',
  });

  createSeedLoan({
    ref: `LN-${yr}-0003`,
    custIdx: 2,
    principal: 80000,
    rate: 2,
    method: 'monthly',
    duration: 6,
    unit: 'months',
    freq: 'monthly',
    disbDaysAgo: 110,
    fee: 1000,
    status: 'overdue',
    paidInstallments: 1,
    notes: 'Workshop equipment upgrade',
  });

  createSeedLoan({
    ref: `LN-${yr}-0004`,
    custIdx: 3,
    principal: 50000,
    rate: 18,
    method: 'simple',
    duration: 6,
    unit: 'months',
    freq: 'monthly',
    disbDaysAgo: 200,
    fee: 500,
    status: 'completed',
    paidInstallments: 6,
    notes: 'Bakery oven purchase — fully settled',
  });

  createSeedLoan({
    ref: `LN-${yr}-0005`,
    custIdx: 4,
    principal: 45000,
    rate: 0.08,
    method: 'daily',
    duration: 60,
    unit: 'days',
    freq: 'weekly',
    disbDaysAgo: 22,
    fee: 500,
    status: 'partially_paid',
    paidInstallments: 3,
    notes: 'Short-term working capital',
  });

  createSeedLoan({
    ref: `LN-${yr}-0006`,
    custIdx: 5,
    principal: 60000,
    rate: 15,
    method: 'flat',
    duration: 12,
    unit: 'months',
    freq: 'monthly',
    disbDaysAgo: 15,
    fee: 900,
    status: 'active',
    paidInstallments: 0,
    notes: 'Commercial kitchen setup',
  });

  createSeedLoan({
    ref: `LN-${yr}-0007`,
    custIdx: 6,
    principal: 250000,
    rate: 17.5,
    method: 'reducing_balance',
    duration: 18,
    unit: 'months',
    freq: 'monthly',
    disbDaysAgo: 70,
    fee: 3500,
    status: 'partially_paid',
    paidInstallments: 2,
    notes: 'Fleet maintenance and tyre replacement',
  });

  createSeedLoan({
    ref: `LN-${yr}-0008`,
    custIdx: 7,
    principal: 75000,
    rate: 16,
    method: 'simple',
    duration: 9,
    unit: 'months',
    freq: 'monthly',
    disbDaysAgo: 3,
    fee: 1000,
    status: 'pending',
    paidInstallments: 0,
    notes: 'Pending review for salon renovation',
  });

  createSeedLoan({
    ref: `LN-${yr}-0009`,
    custIdx: 0,
    principal: 35000,
    rate: 1.5,
    method: 'monthly',
    duration: 4,
    unit: 'months',
    freq: 'monthly',
    disbDaysAgo: 150,
    fee: 350,
    status: 'completed',
    paidInstallments: 4,
    notes: 'Festival working capital (closed)',
  });

  // Add a payment made today for "Today's Collections" visibility
  const todayStr = new Date().toISOString().slice(0, 10);
  run(
    `INSERT INTO transactions (txn_code, customer_id, loan_id, txn_date, amount, principal_component, interest_component, fee_component, txn_type, payment_method, status, reference_no, recorded_by, description)
     VALUES (?, ?, ?, ?, 11167, 9450, 1717, 0, 'partial_repayment', 'upi', 'completed', 'UPI-TODAY-8841', ?, 'Today UPI collection')`,
    [nextTxn(), customerIds[1], l2, `${todayStr} 09:45:00`, staffId]
  );

  // Payment requests from customers
  run(
    `INSERT INTO payment_requests (customer_id, loan_id, amount, payment_method, reference_no, payment_date, notes, status)
     VALUES (?, ?, 13610, 'upi', 'UPI435512987612', ?, 'Paid via GPay for upcoming EMI', 'pending')`,
    [customerIds[0], l1, todayStr]
  );

  // Support queries
  run(
    `INSERT INTO support_queries (customer_id, loan_id, subject, message, status)
     VALUES (?, ?, 'Pre-closure statement request', 'Please share the settlement figure if I close my loan early next month.', 'open')`,
    [customerIds[0], l1]
  );
  run(
    `INSERT INTO support_queries (customer_id, loan_id, subject, message, status, admin_reply, replied_by, replied_at)
     VALUES (?, ?, 'Receipt copy needed', 'I need a signed receipt for last month installment.', 'resolved', 'You can download any receipt directly from the History tab. Let us know if you need a stamped copy.', ?, datetime('now'))`,
    [customerIds[1], l2, adminId]
  );

  // Notifications
  run(
    `INSERT INTO notifications (user_id, customer_id, loan_id, title, message, type, channel)
     VALUES (?, ?, ?, ?, ?, 'reminder', 'in_app')`,
    [
      customerUserIds[0],
      customerIds[0],
      l1,
      'Upcoming Installment Due',
      `Your next installment for loan LN-${yr}-0001 is approaching. Please ensure timely payment.`,
    ]
  );
  run(
    `INSERT INTO notifications (user_id, customer_id, loan_id, title, message, type, channel)
     VALUES (?, ?, ?, ?, ?, 'payment_request', 'in_app')`,
    [
      adminId,
      customerIds[0],
      l1,
      'New Payment Request Pending',
      `Rajesh Sharma submitted a repayment confirmation of ₹13,610 for LN-${yr}-0001.`,
    ]
  );

  logAudit({
    user: { id: adminId, name: 'Vikram Mehta', role: 'admin' },
    action: 'SYSTEM_SEEDED',
    entityType: 'system',
    entityId: 'init',
    details: { message: 'Demo enterprise data initialized' },
  });

  // Suppress unused warning for addDate
  void all;
  void addDate;
  return true;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seedIfEmpty();
  console.log('Seed check complete.');
}
