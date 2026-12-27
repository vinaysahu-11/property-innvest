import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateMaskedMobile,
  generateWithdrawalAmount,
  generateWithdrawalFeedRecords,
} from '../src/utils/withdrawalFeedGenerator.js';

test('withdrawal feed generates 1000 newest-first records matching all formatting rules', () => {
  const anchor = new Date('2026-12-26T23:30:00+05:30').getTime();
  const records = generateWithdrawalFeedRecords(1000, anchor);

  assert.equal(records.length, 1000);

  const validStatuses = new Set(['Processing', 'Approved', 'Paid']);
  const seenStatuses = new Set();
  const uniqueAmounts = new Set();

  for (let i = 0; i < records.length; i += 1) {
    const rec = records[i];
    assert.match(rec.maskedMobile, /^[6-9]\d{2}\*{5}\d{2}$/);
    assert.ok(rec.amount >= 250, `Expected amount >= 250, got ${rec.amount}`);
    assert.ok(rec.formattedAmount.startsWith('₹'));
    assert.ok(validStatuses.has(rec.status), `Invalid status: ${rec.status}`);
    assert.ok(rec.formattedDateTime.length > 8);

    seenStatuses.add(rec.status);
    uniqueAmounts.add(rec.amount);

    if (i > 0) {
      assert.ok(
        records[i - 1].timestampMs > rec.timestampMs,
        `Record ${i - 1} must be strictly newer than record ${i}`
      );
    }
  }

  assert.equal(seenStatuses.size, 3, 'All three statuses (Processing, Approved, Paid) must appear');
  assert.ok(uniqueAmounts.size > 20, 'Withdrawal amounts must be randomized');
  assert.match(generateMaskedMobile(), /^[6-9]\d{2}\*{5}\d{2}$/);
  assert.ok(generateWithdrawalAmount() >= 250);
});
