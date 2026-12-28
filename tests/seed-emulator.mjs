// Fills the LOCAL emulator with fake settings, staff and orders for testing.
// Run: npm run emulators   (in one window), then   npm run seed
// Everything here is made up; it never touches the real database.
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { readFileSync } from 'node:fs';

const env = await initializeTestEnvironment({
  projectId: 'st-anthony-koodarayogam',
  firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
});

const now = Date.now();
const day = 86400000;
const items = [
  { id: 'saree', name: 'Saree', desc: 'With unstitched blouse piece', who: 'Ladies', price: 25, maxQty: 5, active: true, sizes: [] },
  { id: 'kurta', name: 'Kurta', desc: 'Choose how many in each size', who: 'Men', price: 25, maxQty: 5, active: true,
    sizes: [{ id: 'S', label: 'Small (36)' }, { id: 'M', label: 'Medium (38)' }, { id: 'L', label: 'Large (40)' }, { id: 'XL', label: 'Extra Large (42)' }, { id: 'XXL', label: 'XXL (44)' }] },
  { id: 'shawl', name: 'Brown Shawl / Dhawani', desc: 'For teen girls (13+), worn with your own cream skirt and blouse', who: 'Teen girls', price: 7, maxQty: 5, active: true, sizes: [] },
];
const people = [
  ['Test Mary', 'Testhouse', 'USA', [['saree', '', 2], ['kurta', 'M', 1]], 'Paid', 75],
  ['Test Joseph', 'Sampleparambil', 'Kerala', [['kurta', 'L', 2], ['kurta', 'XL', 1]], 'Pending', 0],
  ['Test Anna', 'Demokudilil', 'USA', [['saree', '', 1], ['shawl', '', 2]], 'Partially paid', 10],
  ['Test Thomas', 'Exampleveettil', 'USA', [['kurta', 'XXL', 1]], 'Pending', 0],
];

await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  await db.doc('envs/dev/config/site').set({
    ordersOpen: true, deadline: new Date('2027-01-15T23:59:59'), announcement: 'TEST: outfit ordering is open!', shippingNote: '',
    keralaDisclaimer: 'Members choosing Kerala shipping are responsible for arranging and paying for onward shipment to the USA. The committee will not handle US delivery for Kerala orders.',
    items, payees: [{ name: 'Test Payee One', zelle: '555.010.0001' }, { name: 'Test Payee Two', zelle: '555.010.0002' }],
    contacts: [{ name: 'Test Payee One', role: 'Costume committee', phone: '555-010-0001' }],
  });
  await db.doc('allowedUsers/owner@example.com').set({ name: 'Test Owner', owner: true, access: {} });
  await db.doc('allowedUsers/treasurer@example.com').set({ name: 'Test Treasurer', access: { outfits: 'treasurer' } });
  let n = 0;
  for (const [fullName, familyName, shipping, lineSpec, paymentStatus, amountPaid] of people) {
    n++;
    const lines = lineSpec.map(([item, size, qty]) => ({ item, size, qty, price: item === 'shawl' ? 7 : 25 }));
    const total = lines.reduce((s, l) => s + (l.price || 0) * l.qty, 0);
    const unpricedQty = lines.filter((l) => l.price == null).reduce((s, l) => s + l.qty, 0);
    const code = 'TESTCODE000' + n;
    const createdAt = new Date(now - n * day);
    const order = {
      fullName, familyName, ordering: true, uid: 'seed' + n, createdAt, amountPaid, paymentStatus,
      distributionStatus: 'Ordered', emailStatus: 'sent', phone: '555-010-10' + n + n, email: `test${n}@example.com`,
      lines, shipping, total, unpricedQty, statusCode: code,
      ...(shipping === 'Kerala' ? { kerala: { firstName: 'Test', lastName: 'Recipient', address: 'Test House, Test Road, P.O.', apt: '', city: 'Kottayam', state: 'Kerala', pin: '686001', phone: '+91 90000 00000' } } : {}),
    };
    await db.doc(`envs/dev/orders/seed${n}`).set(order);
    await db.doc(`envs/dev/status/${code}`).set({
      orderId: `seed${n}`, fullName, familyName, lines, shipping, total, unpricedQty, paymentStatus, amountPaid,
      distributionStatus: 'Ordered', createdAt, updatedAt: createdAt,
    });
  }
  await db.doc('envs/dev/orders/seedNo').set({
    fullName: 'Test Peter', familyName: 'Notorderingil', ordering: false, uid: 'seedNo', createdAt: new Date(now - 2 * day),
    paymentStatus: 'N/A', distributionStatus: 'N/A', emailStatus: 'none', amountPaid: 0,
  });
});
await env.cleanup();
console.log('Seeded the emulator: settings, 2 staff, 4 orders + 1 "not ordering". Open http://localhost:5510/?emulator=1');
