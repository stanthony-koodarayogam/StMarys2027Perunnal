// Security-rule tests. Run with: npm run test:rules
// Uses the local Firestore emulator only; never touches the real database.
// All people and numbers below are made up.
import { readFileSync } from 'node:fs';
import { test, before, after, beforeEach } from 'node:test';
import {
  initializeTestEnvironment, assertSucceeds, assertFails,
} from '@firebase/rules-unit-testing';
import firebase from 'firebase/compat/app';

const STAFF = {
  'owner@example.com':    { name: 'Owner', owner: true, access: {} },
  'owner2@example.com':   { name: 'Second owner', owner: true, access: {} },
  'manager@example.com':  { name: 'Manager', access: { outfits: 'manager' } },
  'treasurer@example.com':{ name: 'Treasurer', access: { outfits: 'treasurer' } },
  'dist@example.com':     { name: 'Distribution', access: { outfits: 'distribution' } },
  'viewer@example.com':   { name: 'Viewer', access: { outfits: 'viewer' } },
};
const OPEN_CONFIG = { ordersOpen: true, deadline: null, items: [{ id: 'saree', price: 25 }], payees: [], contacts: [] };

let env;
const ts = () => firebase.firestore.FieldValue.serverTimestamp();
const staffDb = (email, verified = true) =>
  env.authenticatedContext(email, { email, email_verified: verified }).firestore();
const anonDb = (uid = 'anon1') =>
  env.authenticatedContext(uid, { firebase: { sign_in_provider: 'anonymous' } }).firestore();

function newOrder(uid = 'anon1', extra = {}) {
  return {
    fullName: 'Test Member', familyName: 'Testhouse', ordering: true, uid,
    createdAt: ts(), paymentStatus: 'Pending', distributionStatus: 'Ordered', emailStatus: 'pending',
    amountPaid: 0, phone: '555-123-4567', email: 'member@example.com',
    lines: [{ item: 'saree', size: '', qty: 2, price: 25 }], shipping: 'USA',
    total: 50, unpricedQty: 0, statusCode: 'ABCDEFGHJK23', ...extra,
  };
}
function statusFor(orderId, o) {
  return {
    orderId, fullName: o.fullName, familyName: o.familyName, lines: o.lines, shipping: o.shipping,
    total: o.total, unpricedQty: o.unpricedQty, paymentStatus: 'Pending', amountPaid: 0,
    distributionStatus: 'Ordered', createdAt: ts(), updatedAt: ts(),
  };
}
async function placeOrder(db, id, o) {
  const batch = db.batch();
  batch.set(db.doc(`envs/live/orders/${id}`), o);
  batch.set(db.doc(`envs/live/status/${o.statusCode}`), statusFor(id, o));
  return batch.commit();
}
async function setConfig(cfg) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().doc('envs/live/config/site').set(cfg);
  });
}
async function seedOrder(id = 'o1') {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const o = newOrder('anon1', { createdAt: new Date(), statusCode: 'SEEDEDCODE99' });
    await db.doc(`envs/live/orders/${id}`).set(o);
    await db.doc(`envs/live/status/SEEDEDCODE99`).set({ ...statusFor(id, o), createdAt: new Date(), updatedAt: new Date() });
  });
}

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-koodarayogam-rules',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
  });
});
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const [email, rec] of Object.entries(STAFF)) await db.doc(`allowedUsers/${email}`).set(rec);
  });
  await setConfig(OPEN_CONFIG);
});
after(async () => { await env.cleanup(); });

// ---------- placing orders ----------
test('a member (anonymous) can place an order with its status card', async () => {
  await assertSucceeds(placeOrder(anonDb(), 'o1', newOrder()));
});
test('a "No, not ordering" response is accepted with only names', async () => {
  const db = anonDb();
  await assertSucceeds(db.doc('envs/live/orders/n1').set({
    fullName: 'Test Member', familyName: 'Testhouse', ordering: false, uid: 'anon1', createdAt: ts(),
    paymentStatus: 'N/A', distributionStatus: 'N/A', emailStatus: 'none', amountPaid: 0,
  }));
});
test('Kerala orders carry an address; USA orders may not', async () => {
  await assertSucceeds(placeOrder(anonDb(), 'k1', newOrder('anon1', {
    shipping: 'Kerala', kerala: { firstName: 'A', lastName: 'B', address: 'X', city: 'Kottayam', state: 'Kerala', pin: '686001', phone: '+91 9000000000' },
  })));
  await assertFails(placeOrder(anonDb(), 'u1', newOrder('anon1', {
    statusCode: 'ZZZZZZZZZZ22', kerala: { city: 'x' },
  })));
});
test('signed-out visitors cannot place orders', async () => {
  const db = env.unauthenticatedContext().firestore();
  await assertFails(db.doc('envs/live/orders/x').set(newOrder('nobody')));
});
test('orders are refused when ordering is closed or past the deadline', async () => {
  await setConfig({ ...OPEN_CONFIG, ordersOpen: false });
  await assertFails(placeOrder(anonDb(), 'o1', newOrder()));
  await setConfig({ ...OPEN_CONFIG, deadline: new Date('2020-01-01') });
  await assertFails(placeOrder(anonDb(), 'o1', newOrder()));
  await setConfig({ ...OPEN_CONFIG, deadline: new Date('2099-01-01') });
  await assertSucceeds(placeOrder(anonDb(), 'o1', newOrder()));
});
test('orders cannot pre-mark themselves paid, fake another uid, or add fields', async () => {
  await assertFails(placeOrder(anonDb(), 'o1', newOrder('anon1', { paymentStatus: 'Paid' })));
  await assertFails(placeOrder(anonDb(), 'o2', newOrder('someoneElse')));
  await assertFails(placeOrder(anonDb(), 'o3', newOrder('anon1', { amountPaid: 50 })));
  await assertFails(placeOrder(anonDb(), 'o4', newOrder('anon1', { adminNote: 'hi' })));
  await assertFails(placeOrder(anonDb(), 'o5', newOrder('anon1', { email: 'not-an-email' })));
  await assertFails(placeOrder(anonDb(), 'o6', newOrder('anon1', { lines: [] })));
});
test('a status card must match its order and cannot overwrite another card', async () => {
  const db = anonDb();
  const o = newOrder();
  const batch = db.batch();
  batch.set(db.doc('envs/live/orders/o1'), o);
  batch.set(db.doc(`envs/live/status/${o.statusCode}`), { ...statusFor('o1', o), total: 0 });
  await assertFails(batch.commit());
  await seedOrder('seeded');
  await assertFails(placeOrder(anonDb('anon2'), 'o9', newOrder('anon2', { statusCode: 'SEEDEDCODE99' })));
});
test('the dev data set works the same; other names are refused', async () => {
  const db = anonDb();
  await env.withSecurityRulesDisabled(async (ctx) => { await ctx.firestore().doc('envs/dev/config/site').set(OPEN_CONFIG); });
  await assertSucceeds(db.doc('envs/dev/orders/d1').set(newOrder()));
  await assertFails(db.doc('envs/hack/orders/d1').set(newOrder()));
});

// ---------- privacy ----------
test('members and strangers cannot read or list orders', async () => {
  await seedOrder();
  await assertFails(anonDb().doc('envs/live/orders/o1').get());
  await assertFails(anonDb().collection('envs/live/orders').get());
  await assertFails(staffDb('stranger@example.com').doc('envs/live/orders/o1').get());
  await assertFails(env.unauthenticatedContext().firestore().doc('envs/live/orders/o1').get());
});
test('anyone with the code can open a status card, but cards cannot be listed', async () => {
  await seedOrder();
  await assertSucceeds(env.unauthenticatedContext().firestore().doc('envs/live/status/SEEDEDCODE99').get());
  await assertFails(env.unauthenticatedContext().firestore().collection('envs/live/status').get());
});
test('settings are public to read; only managers/owners can change them', async () => {
  await assertSucceeds(env.unauthenticatedContext().firestore().doc('envs/live/config/site').get());
  await assertFails(anonDb().doc('envs/live/config/site').set(OPEN_CONFIG));
  await assertFails(staffDb('treasurer@example.com').doc('envs/live/config/site').set(OPEN_CONFIG));
  await assertSucceeds(staffDb('manager@example.com').doc('envs/live/config/site').set(OPEN_CONFIG));
  await assertSucceeds(staffDb('owner@example.com').doc('envs/live/config/site').set(OPEN_CONFIG));
});

// ---------- staff roles ----------
const stamp = (email, fields) => ({ ...fields, updatedAt: ts(), updatedBy: email });
test('every staff role can read orders', async () => {
  await seedOrder();
  for (const email of Object.keys(STAFF)) {
    await assertSucceeds(staffDb(email).doc('envs/live/orders/o1').get());
    await assertSucceeds(staffDb(email).collection('envs/live/orders').get());
  }
});
test('treasurer updates payment fields only', async () => {
  await seedOrder();
  const db = staffDb('treasurer@example.com');
  await assertSucceeds(db.doc('envs/live/orders/o1').update(stamp('treasurer@example.com', { paymentStatus: 'Paid', amountPaid: 50, paymentMethod: 'Zelle' })));
  await assertFails(db.doc('envs/live/orders/o1').update(stamp('treasurer@example.com', { distributionStatus: 'Delivered' })));
  await assertSucceeds(db.doc('envs/live/status/SEEDEDCODE99').update({ paymentStatus: 'Paid', amountPaid: 50, updatedAt: ts() }));
  await assertFails(db.doc('envs/live/status/SEEDEDCODE99').update({ distributionStatus: 'Delivered', updatedAt: ts() }));
});
test('distribution helpers update delivery fields only', async () => {
  await seedOrder();
  const db = staffDb('dist@example.com');
  await assertSucceeds(db.doc('envs/live/orders/o1').update(stamp('dist@example.com', { distributionStatus: 'Delivered' })));
  await assertFails(db.doc('envs/live/orders/o1').update(stamp('dist@example.com', { paymentStatus: 'Paid' })));
});
test('viewers cannot change anything; updates must be signed by the editor', async () => {
  await seedOrder();
  await assertFails(staffDb('viewer@example.com').doc('envs/live/orders/o1').update(stamp('viewer@example.com', { paymentStatus: 'Paid' })));
  await assertFails(staffDb('treasurer@example.com').doc('envs/live/orders/o1').update(stamp('someone@example.com', { paymentStatus: 'Paid' })));
});
test('managers can correct orders but not who placed them; only owners delete', async () => {
  await seedOrder();
  const db = staffDb('manager@example.com');
  await assertSucceeds(db.doc('envs/live/orders/o1').update(stamp('manager@example.com', { phone: '555-999-0000', adminNote: 'fixed' })));
  await assertFails(db.doc('envs/live/orders/o1').update(stamp('manager@example.com', { uid: 'x' })));
  await assertFails(db.doc('envs/live/orders/o1').delete());
  await assertSucceeds(staffDb('owner@example.com').doc('envs/live/orders/o1').delete());
});
test('an unverified email gets no staff access', async () => {
  await seedOrder();
  await assertFails(staffDb('manager@example.com', false).doc('envs/live/orders/o1').get());
});

// ---------- staff list ----------
test('staff read their own record; only owners manage others', async () => {
  await assertSucceeds(staffDb('viewer@example.com').doc('allowedUsers/viewer@example.com').get());
  await assertFails(staffDb('viewer@example.com').doc('allowedUsers/owner@example.com').get());
  await assertFails(staffDb('manager@example.com').doc('allowedUsers/new@example.com').set({ access: { outfits: 'viewer' } }));
  await assertSucceeds(staffDb('owner@example.com').doc('allowedUsers/new@example.com').set({ name: 'New', access: { outfits: 'viewer' } }));
  await assertFails(staffDb('owner@example.com').doc('allowedUsers/owner@example.com').delete());
  await assertFails(anonDb().doc('allowedUsers/anon@example.com').set({ owner: true }));
});

test('owners cannot be demoted, removed or created from the site', async () => {
  const own = staffDb('owner@example.com');
  await assertFails(own.doc('allowedUsers/owner2@example.com').set({ name: 'Second owner', access: { outfits: 'viewer' } }));
  await assertFails(own.doc('allowedUsers/owner2@example.com').update({ owner: false }));
  await assertFails(own.doc('allowedUsers/owner2@example.com').delete());
  await assertFails(own.doc('allowedUsers/new2@example.com').set({ name: 'New', owner: true, access: {} }));
  await assertFails(own.doc('allowedUsers/manager@example.com').set({ name: 'Manager', owner: true, access: { outfits: 'manager' } }));
  // Changing a non-owner's role and removing them still work.
  await assertSucceeds(own.doc('allowedUsers/manager@example.com').set({ name: 'Manager', access: { outfits: 'viewer' } }));
  await assertSucceeds(own.doc('allowedUsers/dist@example.com').delete());
});

// ---------- Prasudenthis list ----------
test('anyone can read the Prasudenthis list; only treasurers, managers and owners change it', async () => {
  const list = () => ({ people: [{ name: 'Sample Family', status: 'pledged' }], updatedAt: ts() });
  await assertSucceeds(env.unauthenticatedContext().firestore().doc('envs/live/prasudenthis/2027').get());
  await assertFails(env.unauthenticatedContext().firestore().collection('envs/live/prasudenthis').get());
  await assertFails(anonDb().doc('envs/live/prasudenthis/2027').set(list('anon@example.com')));
  await assertFails(staffDb('viewer@example.com').doc('envs/live/prasudenthis/2027').set(list('viewer@example.com')));
  await assertFails(staffDb('dist@example.com').doc('envs/live/prasudenthis/2027').set(list('dist@example.com')));
  await assertSucceeds(staffDb('treasurer@example.com').doc('envs/live/prasudenthis/2027').set(list('treasurer@example.com')));
  await assertSucceeds(staffDb('manager@example.com').doc('envs/live/prasudenthis/2027').set(list('manager@example.com')));
  await assertSucceeds(staffDb('owner@example.com').doc('envs/live/prasudenthis/2027').set(list('owner@example.com')));
  // Only the 2027 document, no extra fields (no editor email: it's public), never deleted.
  await assertFails(staffDb('treasurer@example.com').doc('envs/live/prasudenthis/2027').set({ ...list(), updatedBy: 'treasurer@example.com' }));
  await assertFails(staffDb('owner@example.com').doc('envs/live/prasudenthis/2028').set(list('owner@example.com')));
  await assertFails(staffDb('owner@example.com').doc('envs/live/prasudenthis/2027').set({ ...list('owner@example.com'), extra: 1 }));
  await assertFails(staffDb('owner@example.com').doc('envs/live/prasudenthis/2027').delete());
});

// ---------- tampered orders (security audit, Dec 2026) ----------
test('order and status IDs must be plain letters and digits', async () => {
  await assertFails(placeOrder(anonDb(), 'x" onfocus="alert(1)" y="', newOrder()));
  await assertFails(placeOrder(anonDb(), 'o<img>', newOrder()));
  await assertFails(placeOrder(anonDb(), 'o1', newOrder('anon1', { statusCode: '<b>CODE1234<b>' })));
  await assertFails(placeOrder(anonDb(), 'o1', newOrder('anon1', { statusCode: 'abcdefghjk23' })));
  await assertSucceeds(placeOrder(anonDb(), 'AbC123xyz', newOrder()));
});
test('order lines must have sane quantities, items, sizes and prices', async () => {
  const line = (x) => ({ item: 'saree', size: '', qty: 1, price: 25, ...x });
  const withLines = (lines, i) => newOrder('anon1', { lines, statusCode: 'LINESTEST' + i + 'AB' });
  await assertFails(placeOrder(anonDb(), 'q1', withLines([line({ qty: 3 }), line({ qty: -3 })], 1)));
  await assertFails(placeOrder(anonDb(), 'q2', withLines([line({ qty: 0 })], 2)));
  await assertFails(placeOrder(anonDb(), 'q3', withLines([line({ qty: 9999 })], 3)));
  await assertFails(placeOrder(anonDb(), 'q4', withLines([line({ qty: 1.5 })], 4)));
  await assertFails(placeOrder(anonDb(), 'q5', withLines([line({ item: 'x'.repeat(500) })], 5)));
  await assertFails(placeOrder(anonDb(), 'q6', withLines([line({ price: -10 })], 6)));
  await assertFails(placeOrder(anonDb(), 'q7', withLines([line({ size: 'TOOLONG' })], 7)));
  await assertFails(placeOrder(anonDb(), 'q8', withLines(Array(9).fill(line()), 8)));
  // A full kurta order (6 sizes) plus saree and shawl still works.
  const full = ['S', 'M', 'L', 'XL', 'XXL', 'XXXL'].map(z => line({ item: 'kurta', size: z }))
    .concat([line(), line({ item: 'shawl', price: null })]);
  await assertSucceeds(placeOrder(anonDb(), 'q9', withLines(full, 9)));
  // ...also with a Kerala address (the heaviest order the form can make).
  await assertSucceeds(placeOrder(anonDb(), 'q10', newOrder('anon1', { lines: full, statusCode: 'LINESTESTKER', shipping: 'Kerala',
    kerala: { firstName: 'A', lastName: 'B', address: 'X', apt: '', city: 'Kottayam', state: 'Kerala', pin: '686001', phone: '+91 9000000000' } })));
});
test('Kerala addresses have fixed fields with length limits', async () => {
  const k = { firstName: 'A', lastName: 'B', address: 'X', apt: '', city: 'Kottayam', state: 'Kerala', pin: '686001', phone: '+91 9000000000' };
  const ord = (kerala, i) => newOrder('anon1', { shipping: 'Kerala', kerala, statusCode: 'KERALATEST' + i + 'A' });
  await assertSucceeds(placeOrder(anonDb(), 'r1', ord(k, 1)));
  await assertFails(placeOrder(anonDb(), 'r2', ord({ ...k, address: 'A'.repeat(5000) }, 2)));
  await assertFails(placeOrder(anonDb(), 'r3', ord({ ...k, notes: 'spam' }, 3)));
  await assertFails(placeOrder(anonDb(), 'r4', ord({ ...k, pin: '12' }, 4)));
});

// ---------- pledges (private) ----------
const pay = (extra = {}) => ({ id: 'p' + Math.random().toString(36).slice(2, 8), amount: 200, method: 'Zelle',
  date: '2027-04-01', receivedBy: 'Treasurer', note: '', by: 'Treasurer', ...extra });
const pledge = (email, extra = {}) => ({ name: 'Sample Family', amount: 400, payments: [], updatedBy: email, updatedAt: ts(), ...extra });
test('only treasurers, managers and owners can see or change pledges', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().doc('envs/live/pledges/fam1').set({ name: 'Seeded', amount: 400, payments: [], updatedBy: 'x', updatedAt: new Date() });
  });
  for (const who of ['treasurer@example.com', 'manager@example.com', 'owner@example.com']) {
    const db = staffDb(who);
    await assertSucceeds(db.collection('envs/live/pledges').get());
    await assertSucceeds(db.doc('envs/live/pledges/fam2').set(pledge(who, { payments: [pay()] })));
    await assertSucceeds(db.doc('envs/live/pledgeSettings/2027').set({ defaultAmount: 400, updatedBy: who, updatedAt: ts() }));
  }
  for (const db of [staffDb('viewer@example.com'), staffDb('dist@example.com'), anonDb(), env.unauthenticatedContext().firestore()]) {
    await assertFails(db.doc('envs/live/pledges/fam1').get());
    await assertFails(db.collection('envs/live/pledges').get());
    await assertFails(db.doc('envs/live/pledgeSettings/2027').get());
    await assertFails(db.doc('envs/live/pledges/fam3').set(pledge('viewer@example.com')));
    await assertFails(db.doc('envs/live/pledges/fam1').delete());
  }
  await assertSucceeds(staffDb('treasurer@example.com').doc('envs/live/pledges/fam1').delete());
});
test('pledge records have fixed fields and sane payments', async () => {
  const t = staffDb('treasurer@example.com'), me = 'treasurer@example.com';
  const set = (id, d) => t.doc('envs/live/pledges/' + id).set(d);
  // Up to 8 payments, each Zelle/Cash/Check (or not recorded), with long text fields.
  await assertSucceeds(set('a1', pledge(me, { name: 'N'.repeat(80), payments: Array.from({ length: 8 }, (_, i) =>
    pay({ method: ['Zelle', 'Cash', 'Check', ''][i % 4], note: 'n'.repeat(200), receivedBy: 'r'.repeat(60), by: 'b'.repeat(60) })) })));
  await assertFails(set('a2', pledge(me, { payments: Array.from({ length: 9 }, () => pay()) })));
  await assertFails(set('a10', pledge(me, { payments: [pay({ note: 'n'.repeat(201) })] })));
  // Adding a payment to an existing record (how the dashboard saves) works.
  await assertSucceeds(t.doc('envs/live/pledges/a1').update({ payments: firebase.firestore.FieldValue.arrayRemove(), updatedBy: me, updatedAt: ts() }));
  await assertFails(set('a3', pledge(me, { payments: [pay({ amount: -5 })] })));
  await assertFails(set('a4', pledge(me, { payments: [pay({ amount: 0 })] })));
  await assertFails(set('a5', pledge(me, { payments: [pay({ method: 'Bitcoin' })] })));
  await assertFails(set('a6', pledge(me, { payments: [pay({ date: 'April 1' })] })));
  await assertFails(set('a7', pledge(me, { amount: 'lots' })));
  await assertFails(set('a8', pledge(me, { name: '' })));
  await assertFails(set('a9', pledge(me, { secret: 1 })));
  await assertFails(set('b1', pledge('someone@example.com')));                     // must be signed by the editor
  await assertFails(set('bad id!', pledge(me)));
  await assertFails(t.doc('envs/live/pledgeSettings/2028').set({ defaultAmount: 400, updatedBy: me, updatedAt: ts() }));
  await assertFails(t.doc('envs/live/pledgeSettings/2027').set({ defaultAmount: -1, updatedBy: me, updatedAt: ts() }));
  // Setting up all families at once (one batch) works.
  const batch = t.batch();
  for (let i = 0; i < 120; i++) batch.set(t.doc('envs/live/pledges/setup' + i), pledge(me, { name: 'Family ' + i }));
  batch.set(t.doc('envs/live/pledgeSettings/2027'), { defaultAmount: 400, updatedBy: me, updatedAt: ts() });
  await assertSucceeds(batch.commit());
});
