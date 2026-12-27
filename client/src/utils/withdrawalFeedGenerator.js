const INDIAN_LEADING_DIGITS = ['6', '7', '8', '9'];
const POPULAR_AMOUNTS = [
  250, 299, 340, 399, 440, 499, 550, 560, 599, 750, 799, 890, 999, 1250, 1499, 1999, 2499, 3450,
];

const FEED_DATE_FORMATTER = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

function randomDigit(rng) {
  return Math.floor(rng() * 10);
}

export function generateMaskedMobile(rng = Math.random) {
  const lead = INDIAN_LEADING_DIGITS[Math.floor(rng() * INDIAN_LEADING_DIGITS.length)];
  const d2 = randomDigit(rng);
  const d3 = randomDigit(rng);
  const d9 = randomDigit(rng);
  const d10 = randomDigit(rng);
  return `${lead}${d2}${d3}*****${d9}${d10}`;
}

export function generateWithdrawalAmount(rng = Math.random) {
  const roll = rng();
  if (roll < 0.35) {
    return POPULAR_AMOUNTS[Math.floor(rng() * POPULAR_AMOUNTS.length)];
  }
  if (roll < 0.8) {
    return Math.max(250, 250 + Math.floor(rng() * 1550));
  }
  return Math.max(250, 1800 + Math.floor(rng() * 5200));
}

function pickWithdrawalStatus(index, rng = Math.random) {
  // Guarantee varied visible statuses near the top and realistic distribution overall
  if (index < 6) {
    return ['Processing', 'Approved', 'Paid'][index % 3];
  }
  const roll = rng();
  if (roll < 0.2) return 'Processing';
  if (roll < 0.48) return 'Approved';
  return 'Paid';
}

export function generateWithdrawalFeedRecords(
  count = 1000,
  anchorTimeMs = Date.now(),
  rng = Math.random
) {
  const records = new Array(count);
  let cursorMs = anchorTimeMs;

  for (let i = 0; i < count; i += 1) {
    if (i > 0) {
      // Step backwards 30s..180s so array remains strictly newest-first
      cursorMs -= 30_000 + Math.floor(rng() * 150_000);
    }
    const amount = generateWithdrawalAmount(rng);
    records[i] = {
      id: `wf_${i + 1}`,
      maskedMobile: generateMaskedMobile(rng),
      amount,
      formattedAmount: `₹${amount.toLocaleString('en-IN')}`,
      status: pickWithdrawalStatus(i, rng),
      timestampMs: cursorMs,
      formattedDateTime: FEED_DATE_FORMATTER.format(new Date(cursorMs)),
    };
  }

  return records;
}
