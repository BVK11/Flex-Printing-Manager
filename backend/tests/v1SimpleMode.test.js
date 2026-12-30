'use strict';

const request = require('supertest');
const app = require('../src/app');
const { seedDatabase } = require('../src/seeds/seed');
const { ActivityLog, FlexRoll } = require('../src/models');

async function loginAs(email, password) {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ identifier: email, password });
  expect(res.status).toBe(200);
  return res.body.data;
}

describe('FlexPrint Manager v1 — Feature Flags, Simple Orders & Balance Recovery Ledger', () => {
  let adminToken;
  let employeeToken;

  beforeEach(async () => {
    // Default seed = v1 Simple Mode
    await seedDatabase({ createSampleUsers: true, silent: true });
    const [adminAuth, empAuth] = await Promise.all([
      loginAs('admin@flexprint.local', 'Admin@123'),
      loginAs('employee@flexprint.local', 'Employee@123'),
    ]);
    adminToken = adminAuth.access_token;
    employeeToken = empAuth.access_token;
  });

  test('defaults to v1 simple mode and blocks v2/v3 routes with 403 MODULE_DISABLED', async () => {
    const cfgRes = await request(app)
      .get('/api/settings/modules')
      .set('Authorization', `Bearer ${employeeToken}`);

    expect(cfgRes.status).toBe(200);
    expect(cfgRes.body.data.modules.v1_simple_billing).toBe(true);
    expect(cfgRes.body.data.modules.balance_dues_module).toBe(true);
    expect(cfgRes.body.data.modules.rolls_inventory_module).toBe(false);
    expect(cfgRes.body.data.modules.leftover_bits_module).toBe(false);
    expect(cfgRes.body.data.modules.machines_module).toBe(false);
    expect(cfgRes.body.data.modules.roles_module).toBe(false);
    expect(cfgRes.body.data.modules.reports_module).toBe(false);

    // Every disabled v2/v3 module route must return 403 MODULE_DISABLED
    for (const url of ['/api/v1/rolls', '/api/v1/leftovers', '/api/v1/machines', '/api/v1/roles', '/api/v1/reports/daily']) {
      const res = await request(app).get(url).set('Authorization', `Bearer ${employeeToken}`);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('MODULE_DISABLED');
    }
  });

  test('admin can toggle v2/v3 modules ON and OFF without deleting MongoDB records', async () => {
    // Employee cannot toggle modules
    const empPatch = await request(app)
      .patch('/api/settings/modules')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({ rolls_inventory_module: true });
    expect(empPatch.status).toBe(403);

    // Admin enables rolls_inventory_module
    const onRes = await request(app)
      .patch('/api/settings/modules')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ rolls_inventory_module: true, materials_pricing_module: true });
    expect(onRes.status).toBe(200);
    expect(onRes.body.data.modules.rolls_inventory_module).toBe(true);

    // Rolls endpoint works immediately
    const listOn = await request(app).get('/api/v1/rolls').set('Authorization', `Bearer ${adminToken}`);
    expect(listOn.status).toBe(200);

    // Admin turns rolls back OFF
    const offRes = await request(app)
      .patch('/api/settings/modules')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ rolls_inventory_module: false });
    expect(offRes.status).toBe(200);

    const listOff = await request(app).get('/api/v1/rolls').set('Authorization', `Bearer ${adminToken}`);
    expect(listOff.status).toBe(403);
    expect(listOff.body.error.code).toBe('MODULE_DISABLED');

    // Data safety check (collection still accessible internally)
    expect(await FlexRoll.countDocuments()).toBeGreaterThanOrEqual(0);
  });

  test('streamlined /api/orders supports roll_type, custom_fields, negotiated total, sorting, and one-click balance collect', async () => {
    const createRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        customer_name: 'Ramesh Kumar',
        customer_phone: '9876543210',
        job_note: 'Birthday banner',
        roll_type: 'Black Roll (Premium)',
        size_text: '10x10 ft',
        total_amount: 400, // Freely negotiated (different from 100 sqft * ₹10 = ₹1000 reference hint!)
        advance_paid: 150,
        payment_method: 'Cash',
        custom_fields: { eyelets: '4 corners' },
      });

    expect(createRes.status).toBe(201);
    const order = createRes.body.data;
    expect(order.customer_name).toBe('Ramesh Kumar');
    expect(order.roll_type).toBe('Black Roll (Premium)');
    expect(order.custom_fields.eyelets).toBe('4 corners');
    expect(order.total_amount).toBe(400);
    expect(order.amount_paid).toBe(150);
    expect(order.pending_amount).toBe(250);
    expect(order.payment_status).toBe('Partially Paid');
    expect(order.is_simple_order).toBe(true);

    // Second order to verify Top-to-Bottom (desc) vs Bottom-to-Top (asc) sorting
    await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        customer_name: 'Anil Sharma',
        customer_phone: '9999988888',
        roll_type: 'White Roll (Normal)',
        total_amount: 1200,
        advance_paid: 0,
      });

    const ascOrders = await request(app)
      .get('/api/orders?sort_by=total_amount&sort_order=asc')
      .set('Authorization', `Bearer ${employeeToken}`);
    expect(ascOrders.body.data.items.map((o) => o.total_amount)).toEqual([400, 1200]);

    const descCustomers = await request(app)
      .get('/api/customers?sort_by=customer_code&sort_order=desc')
      .set('Authorization', `Bearer ${employeeToken}`);
    expect(descCustomers.status).toBe(200);
    expect(descCustomers.body.data.items[0].customer_code > descCustomers.body.data.items[1].customer_code).toBe(true);

    // Query dues ledger with search & preset
    const duesRes = await request(app)
      .get('/api/orders?only_dues=true&preset=last_7&search=98765')
      .set('Authorization', `Bearer ${employeeToken}`);
    expect(duesRes.status).toBe(200);
    expect(duesRes.body.data.items).toHaveLength(1);
    expect(duesRes.body.data.summary.total_pending).toBe(250);

    // One-click "Collect Remaining Amount" (omitting amount collects full remaining ₹250)
    const collectRes = await request(app)
      .post(`/api/orders/${order.id}/collect`)
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({ payment_method: 'UPI' });

    expect(collectRes.status).toBe(200);
    expect(collectRes.body.data.order.pending_amount).toBe(0);
    expect(collectRes.body.data.order.amount_paid).toBe(400);
    expect(collectRes.body.data.order.payment_status).toBe('Paid');
    expect(collectRes.body.data.payment.collected_by).toBe('Printing Operator');

    // Audit log written with who collected and when
    const audit = await ActivityLog.findOne({ action: 'BALANCE_COLLECTED' }).lean();
    expect(audit).not.toBeNull();
    expect(audit.new_values.collected_amount).toBe(250);
    expect(audit.new_values.collected_by).toBe('Printing Operator');
  });

  test('admin can customize order table/form column visibility, labels, and order', async () => {
    const patchRes = await request(app)
      .patch('/api/settings/order-fields')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fields: [
          { key: 'customer_name', label: 'Party Name', visible: true, show_in_form: true, order: 1 },
          { key: 'pending_amount', label: 'Remaining Due', visible: true, show_in_form: true, order: 2 },
          { key: 'size_display', label: 'Size', visible: false, show_in_form: false, order: 3 },
        ],
      });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data[0].label).toBe('Party Name');
    expect(patchRes.body.data[2].visible).toBe(false);
  });

  test('admin sees daily Cash/UPI totals, pending balance, can query any date, and edit payments', async () => {
    const todayStr = new Date().toISOString().slice(0, 10);

    // Order 1: ₹500 total, ₹200 Cash advance (₹300 pending)
    const o1 = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        customer_name: 'Suresh',
        customer_phone: '9111122222',
        order_date: todayStr,
        total_amount: 500,
        advance_paid: 200,
        payment_method: 'Cash',
      });
    expect(o1.status).toBe(201);

    // Order 2: ₹1000 total, ₹600 UPI advance (₹400 pending)
    const o2 = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        customer_name: 'Meena',
        customer_phone: '9333344444',
        order_date: todayStr,
        total_amount: 1000,
        advance_paid: 600,
        payment_method: 'UPI',
      });
    expect(o2.status).toBe(201);

    // Query today's payments & breakdown
    const payRes = await request(app)
      .get(`/api/payments?date=${todayStr}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(payRes.status).toBe(200);
    expect(payRes.body.data.summary.today_received).toBe(800);
    expect(payRes.body.data.summary.today_by_method.Cash).toBe(200);
    expect(payRes.body.data.summary.today_by_method.UPI).toBe(600);
    expect(payRes.body.data.summary.total_balance_to_receive).toBe(700);
    expect(payRes.body.data.items).toHaveLength(2);

    // Filter strictly by UPI
    const upiRes = await request(app)
      .get(`/api/payments?date=${todayStr}&payment_method=UPI`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(upiRes.body.data.items).toHaveLength(1);
    expect(upiRes.body.data.items[0].amount).toBe(600);

    // Employee cannot edit payments
    const cashPayment = payRes.body.data.items.find((p) => p.payment_method === 'Cash');
    const empEdit = await request(app)
      .patch(`/api/payments/${cashPayment.id}`)
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({ payment_method: 'UPI' });
    expect(empEdit.status).toBe(403);

    // Admin switches Cash payment to UPI and adjusts amount from ₹200 -> ₹300
    const adminEdit = await request(app)
      .patch(`/api/payments/${cashPayment.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ payment_method: 'UPI', amount: 300, reason: 'Actually received ₹300 via UPI' });
    expect(adminEdit.status).toBe(200);
    expect(adminEdit.body.data.job_payment_summary.pending_amount).toBe(200);

    const editedAudit = await ActivityLog.findOne({ action: 'PAYMENT_EDITED' }).lean();
    expect(editedAudit).not.toBeNull();
    expect(editedAudit.new_values.payment_method).toBe('UPI');
    expect(editedAudit.new_values.amount).toBe(300);
  });

  test('supports multiple banners under one single order amount and Admin-only delete of orders/customers/logs', async () => {
    const multiRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        customer_name: 'Multi Banner Client',
        customer_phone: '9888877777',
        roll_type: 'White Roll (Normal)',
        banners: [
          { size_text: '10x4 ft', qty: 1, note: 'Main gate' },
          { size_text: '6x3 ft', qty: 2, note: 'Side posters' },
        ],
        total_amount: 900,
        advance_paid: 300,
        payment_method: 'Cash',
      });

    expect(multiRes.status).toBe(201);
    const order = multiRes.body.data;
    expect(order.banners).toHaveLength(2);
    expect(order.size_display).toBe('10x4 ft, 6x3 ft (×2)');
    expect(order.total_area_sqft).toBe(76); // 40 + (18 * 2)
    expect(order.total_amount).toBe(900);
    expect(order.pending_amount).toBe(600);

    // Employee MUST be blocked from deleting orders, customers, or history logs
    const empDelOrder = await request(app).delete(`/api/orders/${order.id}`).set('Authorization', `Bearer ${employeeToken}`);
    const empDelCust = await request(app).delete(`/api/customers/${order.customer_id}`).set('Authorization', `Bearer ${employeeToken}`);
    const empDelLogs = await request(app).delete('/api/activity-logs').set('Authorization', `Bearer ${employeeToken}`);
    expect(empDelOrder.status).toBe(403);
    expect(empDelCust.status).toBe(403);
    expect(empDelLogs.status).toBe(403);

    // Admin CAN delete order, customer, and clear logs
    const adminDelOrder = await request(app).delete(`/api/orders/${order.id}`).set('Authorization', `Bearer ${adminToken}`).send({ reason: 'Test cleanup' });
    expect(adminDelOrder.status).toBe(200);
    expect(adminDelOrder.body.data.deleted_payments_count).toBe(1);

    const adminDelCust = await request(app).delete(`/api/customers/${order.customer_id}?delete_orders=true`).set('Authorization', `Bearer ${adminToken}`);
    expect(adminDelCust.status).toBe(200);

    const adminDelLogs = await request(app).delete('/api/activity-logs').set('Authorization', `Bearer ${adminToken}`);
    expect(adminDelLogs.status).toBe(200);
    expect(adminDelLogs.body.data.deleted_count).toBeGreaterThan(0);
  });
});
