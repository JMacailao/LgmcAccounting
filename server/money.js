// Money is always whole centavos; rates are basis points (5% = 500).

/** Parse a peso amount into centavos. Returns null when it isn't a plain non-negative amount. */
export function toCentavos(value) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) return null;
    const c = Math.round(Number((value * 100).toFixed(4)));
    return Number.isSafeInteger(c) ? c : null;
  }
  const s = String(value ?? '').replace(/₱|PHP|\s/gi, '');
  if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/.test(s)) return null;
  const [pesos, cents = ''] = s.replaceAll(',', '').split('.');
  const c = Number(pesos) * 100 + Number(cents.padEnd(2, '0'));
  return Number.isSafeInteger(c) ? c : null;
}

/** Parse a percentage such as "10" or "7.5%" into basis points. */
export function toBasisPoints(value) {
  const s = String(value ?? '').trim().replace(/\s*%$/, '');
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(s)) return null;
  const bp = Math.round(Number(s) * 100);
  return bp <= 10000 ? bp : null;
}

export function compute(gross, rateBp, deductions = 0) {
  const tax = Number((BigInt(gross) * BigInt(rateBp) + 5000n) / 10000n);
  return { tax, net: gross - tax - deductions };
}
