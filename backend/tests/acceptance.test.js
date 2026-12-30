'use strict';

const request = require('supertest');
const app = require('../src/app');
const { seedDatabase } = require('../src/seeds/seed');
const {
  FlexRoll,
  LeftoverPiece,
  PrintingRecord,
  MaterialTransaction,
  ActivityLog,
  Machine,
  MachineMaterialType,
  PricingRule,
  FlexMaterialType,
} = require('../src/models');
const { toInches128, toMoney128 } = require('../src/utils/decimal');
const { feetToInches, toInches, inchesToFeet, inchesToMixed, formatDimension } = require('../src/utils/units');
const { PRD_MESSAGES } = require('../src/config/constants');

async function loginAs(email, password) {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ identifier: email, password });
  expect(res.status).toBe(200);
  return res.body.data;
}

describe('FlexPrint Manager — Unit Helpers & Conversions', () => {
  test('converts feet, inches, and mixed feet+inches accurately into canonical inches', () => {
    expect(toInches({ value: 6, unit: 'feet' }).toNumber()).toBe(72);
    expect(toInches({ value: 24, unit: 'inches' }).toNumber()).toBe(24);
    expect(toInches({ unit: 'mixed', feet: 6, inches: 6 }).toNumber()).toBe(78);
    expect(inchesToFeet(78).toNumber()).toBe(6.5);
    expect(inchesToMixed(78)).toEqual({ feet: 6, inches: 6 });
    expect(formatDimension(78, 'mixed')).toBe('6 ft 6 in');
  });
});

describe('FlexPrint Manager — PRD Acceptance Tests 1–15', () => {
  let ctx;
  let adminToken;
  let managerToken;
  let employeeToken;

  beforeEach(async () => {
    ctx = await seedDatabase({ createSampleUsers: true, silent: true, enableAllModules: true });
    const [adminAuth, managerAuth, empAuth] = await Promise.all([
      loginAs('admin@flexprint.local', 'Admin@123'),
      loginAs('manager@flexprint.local', 'Manager@123'),
      loginAs('employee@flexprint.local', 'Employee@123'),
    ]);
    adminToken = adminAuth.access_token;
    managerToken = managerAuth.access_token;
    employeeToken = empAuth.access_token;
  });

  // ── Test 1: Add a new roll ────────────────────────────────────────────────
  test('Test 1: Add a new White roll with unique ROLL-### code and separate purchase_date/first_use_date', async () => {
    const res = await request(app)
      .post('/api/v1/rolls')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        roll_name: 'White Roll Batch A',
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        width: 10,
        total_length: 100,
        measurement_unit: 'feet',
        purchase_date: '2026-12-20',
        purchase_price: 2000,
        assigned_machine_id: String(ctx.sampleMachine._id),
        record_expense: true,
      });

    expect(res.status).toBe(201);
    expect(res.body.data.roll_code).toMatch(/^ROLL-\d{3}$/);
    expect(res.body.data.width_in).toBe(120);
    expect(res.body.data.original_length_in).toBe(1200);
    expect(res.body.data.remaining_length_in).toBe(1200);
    expect(res.body.data.first_use_date).toBeNull();
    expect(res.body.data.purchase_price).toBe(2000);
  });

  // ── Test 2: Record first use ──────────────────────────────────────────────
  test('Test 2: First printing job on unused roll records first_use_date separately from purchase_date', async () => {
    const rollRes = await request(app)
      .post('/api/v1/rolls')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        width: 10,
        total_length: 100,
        measurement_unit: 'feet',
        purchase_date: '2026-12-01',
        purchase_price: 2000,
      });
    const rollId = rollRes.body.data.id;
    expect(rollRes.body.data.first_use_date).toBeNull();

    const jobRes = await request(app)
      .post('/api/v1/printing-records')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        printing_date: '2026-12-26',
        required_width: 6,
        required_length: 4,
        measurement_unit: 'feet',
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        printing_mode: 'Colour',
        machine_id: String(ctx.sampleMachine._id),
        material_source_type: 'new_roll',
        source_roll_id: rollId,
        pricing_method: 'per_square_foot',
      });

    expect(jobRes.status).toBe(201);
    const updatedRoll = await FlexRoll.findById(rollId).lean();
    expect(new Date(updatedRoll.purchase_date).toISOString().slice(0, 10)).toBe('2026-12-01');
    expect(new Date(updatedRoll.first_use_date).toISOString().slice(0, 10)).toBe('2026-12-26');
  });

  // ── Test 3: Add a printing job ────────────────────────────────────────────
  test('Test 3: Valid printing job saves record, material_transaction, and activity_log', async () => {
    const rollRes = await request(app)
      .post('/api/v1/rolls')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        width: 10,
        total_length: 50,
        measurement_unit: 'feet',
        purchase_date: '2026-12-20',
        purchase_price: 1500,
      });

    const jobRes = await request(app)
      .post('/api/v1/printing-records')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        printing_date: '2026-12-26',
        customer_name: 'Ravi',
        job_description: 'Birthday banner',
        required_width: 6,
        required_length: 4,
        measurement_unit: 'feet',
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        printing_mode: 'Colour',
        machine_id: String(ctx.sampleMachine._id),
        material_source_type: 'new_roll',
        source_roll_id: rollRes.body.data.id,
        pricing_method: 'per_square_foot',
      });

    expect(jobRes.status).toBe(201);
    const job = jobRes.body.data.printing_record;
    expect(job.printing_code).toMatch(/^PRINT-\d{3}$/);
    expect(job.total_area_sqft).toBe(24);
    expect(job.rate_snapshot).toBe(12); // default seeded White per_square_foot
    expect(job.total_amount).toBe(288);
    expect(job.printing_mode).toBe('Colour');
    expect(job.material_type_name_snapshot).toBe('White');

    const usageTx = await MaterialTransaction.findOne({
      related_printing_record_id: job.id,
      transaction_type: 'printing_usage',
    });
    expect(usageTx).not.toBeNull();

    const audit = await ActivityLog.findOne({
      entity_type: 'printing_record',
      entity_id: job.id,
      action: 'PRINTING_JOB_CREATED',
    });
    expect(audit).not.toBeNull();
  });

  // ── Test 4: Create a leftover ─────────────────────────────────────────────
  test('Test 4: 10ft roll with 6x4ft cut creates reusable 4x4ft leftover with lineage', async () => {
    const rollRes = await request(app)
      .post('/api/v1/rolls')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        width: 10,
        total_length: 100,
        measurement_unit: 'feet',
        purchase_date: '2026-12-20',
        purchase_price: 2000,
      });
    const rollId = rollRes.body.data.id;

    const jobRes = await request(app)
      .post('/api/v1/printing-records')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        printing_date: '2026-12-26',
        required_width: 6,
        required_length: 4,
        measurement_unit: 'feet',
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        printing_mode: 'Colour',
        machine_id: String(ctx.sampleMachine._id),
        material_source_type: 'new_roll',
        source_roll_id: rollId,
        pricing_method: 'per_square_foot',
      });

    expect(jobRes.status).toBe(201);
    const leftovers = jobRes.body.data.created_leftovers;
    expect(leftovers).toHaveLength(1);
    expect(leftovers[0].piece_code).toMatch(/^WST-\d{3}$/);
    expect(leftovers[0].width_in).toBe(48); // 4 ft
    expect(leftovers[0].length_in).toBe(48); // 4 ft
    expect(String(leftovers[0].original_roll_id)).toBe(rollId);
    expect(String(leftovers[0].source_printing_record_id)).toBe(jobRes.body.data.printing_record.id);
    expect(leftovers[0].parent_piece_id).toBeNull();

    // Remaining roll length reduced by 4 ft (48 in): 1200 - 48 = 1152 in (96 ft)
    const updatedRoll = await FlexRoll.findById(rollId);
    expect(Number(updatedRoll.remaining_length_in.toString())).toBe(1152);
  });

  // ── Test 5: Search leftover (exact, rotated, exclude reserved/damaged/small) ─
  test('Test 5: Search leftover returns exact match before new rolls and respects rotation & status exclusions', async () => {
    const rollRes = await request(app)
      .post('/api/v1/rolls')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        width: 10,
        total_length: 100,
        measurement_unit: 'feet',
        purchase_date: '2026-12-20',
        purchase_price: 2000,
      });
    const rollId = rollRes.body.data.id;

    // Seed pieces: exact 4x4, rotated 3x6, reserved 4x4, damaged 4x4, too small 3x4
    const exactPiece = await LeftoverPiece.create({
      piece_code: 'WST-901',
      original_roll_id: rollId,
      material_type_id: ctx.materials.white._id,
      quality_category_id: ctx.qualities.normal._id,
      width_in: toInches128(feetToInches(4)),
      length_in: toInches128(feetToInches(4)),
      area_sqft: toInches128(16),
      status: 'Available',
    });
    await LeftoverPiece.create({
      piece_code: 'WST-902',
      original_roll_id: rollId,
      material_type_id: ctx.materials.white._id,
      quality_category_id: ctx.qualities.normal._id,
      width_in: toInches128(feetToInches(4)),
      length_in: toInches128(feetToInches(4)),
      area_sqft: toInches128(16),
      status: 'Reserved',
    });
    await LeftoverPiece.create({
      piece_code: 'WST-903',
      original_roll_id: rollId,
      material_type_id: ctx.materials.white._id,
      quality_category_id: ctx.qualities.normal._id,
      width_in: toInches128(feetToInches(4)),
      length_in: toInches128(feetToInches(4)),
      area_sqft: toInches128(16),
      status: 'Damaged',
    });
    await LeftoverPiece.create({
      piece_code: 'WST-904',
      original_roll_id: rollId,
      material_type_id: ctx.materials.white._id,
      quality_category_id: ctx.qualities.normal._id,
      width_in: toInches128(feetToInches(3)),
      length_in: toInches128(feetToInches(4)),
      area_sqft: toInches128(12),
      status: 'Available',
    });

    const searchRes = await request(app)
      .post('/api/v1/leftovers/search')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        required_width: 4,
        required_length: 4,
        measurement_unit: 'feet',
        allow_rotation: false,
      });

    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.source_recommendation).toBe('leftover_piece');
    expect(searchRes.body.data.leftover_matches).toHaveLength(1);
    expect(searchRes.body.data.leftover_matches[0].id).toBe(String(exactPiece._id));
    expect(searchRes.body.data.leftover_matches[0].match_type).toBe('exact');

    // Rotation test: 6x3 job against 4x6 piece
    await LeftoverPiece.create({
      piece_code: 'WST-905',
      original_roll_id: rollId,
      material_type_id: ctx.materials.white._id,
      quality_category_id: ctx.qualities.normal._id,
      width_in: toInches128(feetToInches(4)),
      length_in: toInches128(feetToInches(6)),
      area_sqft: toInches128(24),
      status: 'Available',
    });

    const noRotRes = await request(app)
      .post('/api/v1/leftovers/search')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        required_width: 6,
        required_length: 3,
        measurement_unit: 'feet',
        allow_rotation: false,
      });
    expect(noRotRes.body.data.leftover_matches).toHaveLength(0);
    expect(noRotRes.body.data.message).toBe(PRD_MESSAGES.NO_MATCHING_LEFTOVER);

    const rotRes = await request(app)
      .post('/api/v1/leftovers/search')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        required_width: 6,
        required_length: 3,
        measurement_unit: 'feet',
        allow_rotation: true,
      });
    expect(rotRes.body.data.leftover_matches).toHaveLength(1);
    expect(rotRes.body.data.leftover_matches[0].rotated).toBe(true);
    expect(rotRes.body.data.leftover_matches[0].match_type).toBe('larger_rotated');
  });

  // ── Test 6: Reuse a leftover (5x4 -> 4x4 job => 1x4 child leftover) ───────
  test('Test 6: Reuse 5x4ft leftover for 4x4ft job consumes parent and creates 1x4ft child with full lineage', async () => {
    const rollRes = await request(app)
      .post('/api/v1/rolls')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        width: 10,
        total_length: 100,
        measurement_unit: 'feet',
        purchase_date: '2026-12-20',
        purchase_price: 2000,
      });
    const rollId = rollRes.body.data.id;

    const parentPieceRes = await request(app)
      .post('/api/v1/leftovers')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        original_roll_id: rollId,
        width: 5,
        length: 4,
        measurement_unit: 'feet',
      });
    const parentId = parentPieceRes.body.data.id;

    const jobRes = await request(app)
      .post('/api/v1/printing-records')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        required_width: 4,
        required_length: 4,
        measurement_unit: 'feet',
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        printing_mode: 'Black & White',
        machine_id: String(ctx.sampleMachine._id),
        material_source_type: 'leftover_piece',
        source_piece_id: parentId,
        pricing_method: 'per_square_foot',
      });

    expect(jobRes.status).toBe(201);
    const parentAfter = await LeftoverPiece.findById(parentId).lean();
    expect(parentAfter.status).toBe('Partially Used');
    expect(String(parentAfter.consumed_by_printing_record_id)).toBe(jobRes.body.data.printing_record.id);

    const children = jobRes.body.data.created_leftovers;
    expect(children).toHaveLength(1);
    expect(children[0].width_in).toBe(12); // 1 ft
    expect(children[0].length_in).toBe(48); // 4 ft
    expect(String(children[0].original_roll_id)).toBe(rollId);
    expect(String(children[0].parent_piece_id)).toBe(parentId);
    expect(String(children[0].source_printing_record_id)).toBe(jobRes.body.data.printing_record.id);
  });

  // ── Test 7: Prevent wrong material ────────────────────────────────────────
  test('Test 7: Reject using Black material piece for White material job', async () => {
    const blackRoll = await request(app)
      .post('/api/v1/rolls')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        material_type_id: String(ctx.materials.black._id),
        quality_category_id: String(ctx.qualities.premium._id),
        width: 10,
        total_length: 50,
        measurement_unit: 'feet',
        purchase_date: '2026-12-20',
        purchase_price: 3000,
      });

    const blackPiece = await request(app)
      .post('/api/v1/leftovers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        original_roll_id: blackRoll.body.data.id,
        width: 5,
        length: 5,
        measurement_unit: 'feet',
      });

    const jobRes = await request(app)
      .post('/api/v1/printing-records')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        required_width: 4,
        required_length: 4,
        measurement_unit: 'feet',
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        machine_id: String(ctx.sampleMachine._id),
        material_source_type: 'leftover_piece',
        source_piece_id: blackPiece.body.data.id,
        pricing_method: 'per_square_foot',
      });

    expect(jobRes.status).toBe(400);
    expect(jobRes.body.error.message).toBe(PRD_MESSAGES.MATERIAL_MISMATCH);
  });

  // ── Test 8: Prevent insufficient stock ────────────────────────────────────
  test('Test 8: Reject using a leftover piece smaller than requested job', async () => {
    const rollRes = await request(app)
      .post('/api/v1/rolls')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        width: 10,
        total_length: 50,
        measurement_unit: 'feet',
        purchase_date: '2026-12-20',
        purchase_price: 2000,
      });
    const smallPiece = await request(app)
      .post('/api/v1/leftovers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        original_roll_id: rollRes.body.data.id,
        width: 3,
        length: 3,
        measurement_unit: 'feet',
      });

    const jobRes = await request(app)
      .post('/api/v1/printing-records')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        required_width: 4,
        required_length: 4,
        measurement_unit: 'feet',
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        machine_id: String(ctx.sampleMachine._id),
        material_source_type: 'leftover_piece',
        source_piece_id: smallPiece.body.data.id,
        pricing_method: 'per_square_foot',
      });

    expect(jobRes.status).toBe(400);
    expect(jobRes.body.error.message).toBe(PRD_MESSAGES.SIZE_LARGER_THAN_PIECE);
  });

  // ── Test 9: Machine compatibility ─────────────────────────────────────────
  test('Test 9: Reject machine that does not support selected material or width', async () => {
    // Create a White-only narrow machine (max 5 ft)
    const narrowMachine = await Machine.create({
      machine_code: 'MAC-999',
      machine_name: 'Narrow White Printer',
      maximum_roll_width_in: toInches128(feetToInches(5)),
      status: 'Active',
    });
    await MachineMaterialType.create({
      machine_id: narrowMachine._id,
      material_type_id: ctx.materials.white._id,
    });

    const blackRoll = await request(app)
      .post('/api/v1/rolls')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        material_type_id: String(ctx.materials.black._id),
        quality_category_id: String(ctx.qualities.premium._id),
        width: 4,
        total_length: 20,
        measurement_unit: 'feet',
        purchase_date: '2026-12-20',
        purchase_price: 1500,
      });

    const matFailRes = await request(app)
      .post('/api/v1/printing-records')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        required_width: 3,
        required_length: 3,
        measurement_unit: 'feet',
        material_type_id: String(ctx.materials.black._id),
        quality_category_id: String(ctx.qualities.premium._id),
        machine_id: String(narrowMachine._id),
        material_source_type: 'new_roll',
        source_roll_id: blackRoll.body.data.id,
        pricing_method: 'per_square_foot',
      });
    expect(matFailRes.status).toBe(400);
    expect(matFailRes.body.error.message).toBe(PRD_MESSAGES.MACHINE_UNSUPPORTED_MATERIAL);

    const whiteRoll = await request(app)
      .post('/api/v1/rolls')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        width: 4,
        total_length: 20,
        measurement_unit: 'feet',
        purchase_date: '2026-12-20',
        purchase_price: 1000,
      });

    const widthFailRes = await request(app)
      .post('/api/v1/printing-records')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        required_width: 6,
        required_length: 3,
        measurement_unit: 'feet',
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        machine_id: String(narrowMachine._id),
        material_source_type: 'new_roll',
        source_roll_id: whiteRoll.body.data.id,
        pricing_method: 'per_square_foot',
      });
    expect(widthFailRes.status).toBe(400);
    expect(widthFailRes.body.error.message).toBe(PRD_MESSAGES.MACHINE_UNSUPPORTED_WIDTH);
  });

  // ── Test 10: Edit a job ───────────────────────────────────────────────────
  test('Test 10: Editing a job reverses prior stock/leftovers and re-applies corrected cut', async () => {
    const rollRes = await request(app)
      .post('/api/v1/rolls')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        width: 10,
        total_length: 100,
        measurement_unit: 'feet',
        purchase_date: '2026-12-20',
        purchase_price: 2000,
      });
    const rollId = rollRes.body.data.id;

    const created = await request(app)
      .post('/api/v1/printing-records')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        required_width: 6,
        required_length: 4,
        measurement_unit: 'feet',
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        machine_id: String(ctx.sampleMachine._id),
        material_source_type: 'new_roll',
        source_roll_id: rollId,
        pricing_method: 'per_square_foot',
      });
    const jobId = created.body.data.printing_record.id;
    const oldLeftoverId = created.body.data.created_leftovers[0]._id;

    // Edit job from 6x4 to 8x5
    const editRes = await request(app)
      .patch(`/api/v1/printing-records/${jobId}`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        required_width: 8,
        required_length: 5,
        measurement_unit: 'feet',
        reason: 'Customer updated banner size',
      });

    expect(editRes.status).toBe(200);
    expect(editRes.body.data.printing_record.revision).toBe(2);

    // Remaining length should be 100 - 5 = 95 ft (1140 in), NOT 100 - 4 - 5 = 91 ft
    const rollAfter = await FlexRoll.findById(rollId).lean();
    expect(Number(rollAfter.remaining_length_in.toString())).toBe(1140);

    // Old 4x4 leftover should be marked Reversed (history preserved)
    const oldLeftover = await LeftoverPiece.findById(oldLeftoverId).lean();
    expect(oldLeftover.status).toBe('Reversed');

    // New leftover should be 2x5 ft (24 x 60 in)
    expect(editRes.body.data.created_leftovers).toHaveLength(1);
    expect(editRes.body.data.created_leftovers[0].width_in).toBe(24);
    expect(editRes.body.data.created_leftovers[0].length_in).toBe(60);
  });

  // ── Test 11: Cancel a job ─────────────────────────────────────────────────
  test('Test 11: Cancelling a job restores stock, reverses child leftovers, and preserves history', async () => {
    const rollRes = await request(app)
      .post('/api/v1/rolls')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        width: 10,
        total_length: 100,
        measurement_unit: 'feet',
        purchase_date: '2026-12-20',
        purchase_price: 2000,
      });
    const rollId = rollRes.body.data.id;

    const jobRes = await request(app)
      .post('/api/v1/printing-records')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        required_width: 6,
        required_length: 4,
        measurement_unit: 'feet',
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        machine_id: String(ctx.sampleMachine._id),
        material_source_type: 'new_roll',
        source_roll_id: rollId,
        pricing_method: 'per_square_foot',
      });
    const jobId = jobRes.body.data.printing_record.id;
    const childId = jobRes.body.data.created_leftovers[0]._id;

    const cancelRes = await request(app)
      .post(`/api/v1/printing-records/${jobId}/cancel`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ reason: 'Customer cancelled order' });

    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.status).toBe('Cancelled');

    const rollAfter = await FlexRoll.findById(rollId).lean();
    expect(Number(rollAfter.remaining_length_in.toString())).toBe(1200);

    const childAfter = await LeftoverPiece.findById(childId).lean();
    expect(childAfter.status).toBe('Reversed');

    // Audit record preserved
    const stillExists = await PrintingRecord.findById(jobId).lean();
    expect(stillExists).not.toBeNull();
    expect(stillExists.cancel_reason).toBe('Customer cancelled order');
  });

  // ── Test 12: Change pricing (old job keeps frozen rate) ───────────────────
  test('Test 12: Changing pricing rule affects only new jobs while old jobs retain saved snapshot', async () => {
    const rollRes = await request(app)
      .post('/api/v1/rolls')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        width: 10,
        total_length: 100,
        measurement_unit: 'feet',
        purchase_date: '2026-12-20',
        purchase_price: 2000,
      });

    const job1 = await request(app)
      .post('/api/v1/printing-records')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        required_width: 6,
        required_length: 4,
        measurement_unit: 'feet',
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        machine_id: String(ctx.sampleMachine._id),
        material_source_type: 'new_roll',
        source_roll_id: rollRes.body.data.id,
        pricing_method: 'per_square_foot',
      });
    expect(job1.body.data.printing_record.rate_snapshot).toBe(12);
    expect(job1.body.data.printing_record.total_amount).toBe(288);

    // Admin updates rate to ₹15/sqft
    const whiteRule = await PricingRule.findOne({
      material_type_id: ctx.materials.white._id,
      pricing_method: 'per_square_foot',
    });
    const rulePatch = await request(app)
      .patch(`/api/v1/pricing-rules/${whiteRule._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ rate: 15 });
    expect(rulePatch.status).toBe(200);

    const job2 = await request(app)
      .post('/api/v1/printing-records')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        required_width: 6,
        required_length: 4,
        measurement_unit: 'feet',
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        machine_id: String(ctx.sampleMachine._id),
        material_source_type: 'new_roll',
        source_roll_id: rollRes.body.data.id,
        pricing_method: 'per_square_foot',
      });
    expect(job2.body.data.printing_record.rate_snapshot).toBe(15);
    expect(job2.body.data.printing_record.total_amount).toBe(360);

    // Old job MUST still hold ₹12 & ₹288
    const oldJobCheck = await PrintingRecord.findById(job1.body.data.printing_record.id).lean();
    expect(Number(oldJobCheck.rate_snapshot.toString())).toBe(12);
    expect(Number(oldJobCheck.total_amount.toString())).toBe(288);
  });

  // ── Test 13: Permissions enforced on backend ──────────────────────────────
  test('Test 13: Backend rejects unauthorized employee pricing and stock changes with 403', async () => {
    const whiteRule = await PricingRule.findOne({
      material_type_id: ctx.materials.white._id,
      pricing_method: 'per_square_foot',
    });

    const priceRes = await request(app)
      .patch(`/api/v1/pricing-rules/${whiteRule._id}`)
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({ rate: 1 });
    expect(priceRes.status).toBe(403);
    expect(priceRes.body.error.message).toBe(PRD_MESSAGES.FORBIDDEN);

    const rollRes = await request(app)
      .post('/api/v1/rolls')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        width: 10,
        total_length: 100,
        measurement_unit: 'feet',
        purchase_date: '2026-12-20',
        purchase_price: 2000,
      });

    const stockRes = await request(app)
      .post(`/api/v1/rolls/${rollRes.body.data.id}/adjust-stock`)
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({ new_remaining_length: 10, measurement_unit: 'feet', reason: 'Unauthorized attempt' });
    expect(stockRes.status).toBe(403);
    expect(stockRes.body.error.message).toBe(PRD_MESSAGES.FORBIDDEN);
  });

  // ── Test 14: Prevent double reservation concurrently ──────────────────────
  test('Test 14: Concurrent reservations on the same leftover piece allow EXACTLY ONE to succeed', async () => {
    const rollRes = await request(app)
      .post('/api/v1/rolls')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        width: 10,
        total_length: 50,
        measurement_unit: 'feet',
        purchase_date: '2026-12-20',
        purchase_price: 2000,
      });
    const pieceRes = await request(app)
      .post('/api/v1/leftovers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        original_roll_id: rollRes.body.data.id,
        width: 5,
        length: 5,
        measurement_unit: 'feet',
      });
    const pieceId = pieceRes.body.data.id;

    // Fire two simultaneous reservation requests from two different employees/users
    const [r1, r2] = await Promise.all([
      request(app)
        .post(`/api/v1/leftovers/${pieceId}/reserve`)
        .set('Authorization', `Bearer ${employeeToken}`)
        .send({ reason: 'Job A' }),
      request(app)
        .post(`/api/v1/leftovers/${pieceId}/reserve`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ reason: 'Job B' }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 409]);

    const failed = r1.status === 409 ? r1 : r2;
    expect(failed.body.error.message).toBe(PRD_MESSAGES.PIECE_ALREADY_RESERVED);
  });

  // ── Test 15: Reports & multi-payments + CSV/Excel exports ─────────────────
  test('Test 15: Daily & monthly reports accurately reflect jobs, multi-payments, and exports', async () => {
    const rollRes = await request(app)
      .post('/api/v1/rolls')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        width: 10,
        total_length: 100,
        measurement_unit: 'feet',
        purchase_date: '2026-12-26',
        purchase_price: 2000,
      });

    const jobRes = await request(app)
      .post('/api/v1/printing-records')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        printing_date: '2026-12-26',
        required_width: 6,
        required_length: 4,
        measurement_unit: 'feet',
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        printing_mode: 'Colour',
        machine_id: String(ctx.sampleMachine._id),
        material_source_type: 'new_roll',
        source_roll_id: rollRes.body.data.id,
        pricing_method: 'per_square_foot', // 24 * 12 = 288
      });
    const jobId = jobRes.body.data.printing_record.id;

    // Two partial payments: ₹100 + ₹88 = ₹188 paid, ₹100 pending
    const p1 = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ printing_record_id: jobId, amount: 100, payment_date: '2026-12-26', payment_method: 'Cash' });
    expect(p1.status).toBe(201);
    expect(p1.body.data.job_payment_summary.payment_status).toBe('Partially Paid');

    const p2 = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ printing_record_id: jobId, amount: 88, payment_date: '2026-12-26', payment_method: 'UPI' });
    expect(p2.status).toBe(201);
    expect(p2.body.data.job_payment_summary.amount_paid).toBe(188);
    expect(p2.body.data.job_payment_summary.pending_amount).toBe(100);

    const dailyRes = await request(app)
      .get('/api/v1/reports/daily?date=2026-12-26')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(dailyRes.status).toBe(200);
    expect(dailyRes.body.data.totals.total_jobs).toBe(1);
    expect(dailyRes.body.data.totals.total_material_used_sqft).toBe(24);
    expect(dailyRes.body.data.financials.total_billed_amount).toBe(288);
    expect(dailyRes.body.data.financials.total_payments_collected).toBe(188);
    expect(dailyRes.body.data.financials.pending_payments_on_period_jobs).toBe(100);

    const monthlyRes = await request(app)
      .get('/api/v1/reports/monthly?date=2026-12-15')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(monthlyRes.status).toBe(200);
    expect(monthlyRes.body.data.financials.total_billed_amount).toBe(288);
    expect(monthlyRes.body.data.financials.material_purchase_expenses).toBe(2000);

    // CSV & XLSX export checks
    const csvRes = await request(app)
      .get('/api/v1/exports/printing_records?format=csv')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain('PRINT-001');

    const xlsxRes = await request(app)
      .get('/api/v1/exports/rolls?format=xlsx')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(xlsxRes.status).toBe(200);
    expect(xlsxRes.headers['content-type']).toContain('spreadsheetml.sheet');
  });

  // ── Extra PRD checks: Deactivated material history + deactivated user ─────
  test('Deactivated material remains visible in historical records and deactivated user is blocked', async () => {
    const rollRes = await request(app)
      .post('/api/v1/rolls')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        width: 10,
        total_length: 50,
        measurement_unit: 'feet',
        purchase_date: '2026-12-20',
        purchase_price: 2000,
      });
    const jobRes = await request(app)
      .post('/api/v1/printing-records')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        required_width: 4,
        required_length: 4,
        measurement_unit: 'feet',
        material_type_id: String(ctx.materials.white._id),
        quality_category_id: String(ctx.qualities.normal._id),
        machine_id: String(ctx.sampleMachine._id),
        material_source_type: 'new_roll',
        source_roll_id: rollRes.body.data.id,
        pricing_method: 'per_square_foot',
      });
    expect(jobRes.status).toBe(201);

    // Deactivate White material
    await FlexMaterialType.findByIdAndUpdate(ctx.materials.white._id, { active: false });
    const historyRes = await request(app)
      .get(`/api/v1/printing-records/${jobRes.body.data.printing_record.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(historyRes.status).toBe(200);
    expect(historyRes.body.data.printing_record.material_type_name_snapshot).toBe('White');

    // Deactivate employee account
    await request(app)
      .patch(`/api/v1/users/${ctx.users.employee._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ account_status: 'Inactive', reason: 'Left shop' });

    const blockedRes = await request(app)
      .get('/api/v1/dashboard')
      .set('Authorization', `Bearer ${employeeToken}`);
    expect(blockedRes.status).toBe(403);
    expect(blockedRes.body.error.message).toBe(PRD_MESSAGES.ACCOUNT_DEACTIVATED);
  });
});
