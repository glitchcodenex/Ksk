import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SOCIAL_LINK_LAUNCH_AT_ISO,
  SOCIAL_LINK_LAUNCH_AT_MS,
  splitCountdown,
  pad2,
  localDateTimeToIso,
  epochMsToLocalInputs,
  computeFirstKskState,
} from '../src/lib/timeUtils.ts';

test('SOCIAL//LINK launch timestamp matches 1 Jan 2027 00:00:00 IST exactly', () => {
  assert.equal(SOCIAL_LINK_LAUNCH_AT_ISO, '2027-01-01T00:00:00+05:30');
  assert.equal(SOCIAL_LINK_LAUNCH_AT_MS, 1798741800000);
  assert.equal(new Date(SOCIAL_LINK_LAUNCH_AT_MS).toISOString(), '2026-12-31T18:30:00.000Z');
});

test('splitCountdown decomposes milliseconds and clamps negative values to zero', () => {
  const oneDayTwoHrsThreeMinFourSec = ((1 * 86400) + (2 * 3600) + (3 * 60) + 4) * 1000 + 950;
  assert.deepEqual(splitCountdown(oneDayTwoHrsThreeMinFourSec), {
    days: 1,
    hours: 2,
    minutes: 3,
    seconds: 4,
    totalMs: oneDayTwoHrsThreeMinFourSec,
  });
  assert.deepEqual(splitCountdown(-5000), {
    days: 0,
    hours: 0,
    minutes: 0,
    seconds: 0,
    totalMs: 0,
  });
  assert.equal(pad2(4), '04');
  assert.equal(pad2(12), '12');
});

test('localDateTimeToIso handles Asia/Kolkata (+05:30) and UTC conversions', () => {
  const ist = localDateTimeToIso('2027-01-01', '00:00', 'Asia/Kolkata');
  assert.ok(ist);
  assert.equal(ist.iso, '2027-01-01T00:00:00+05:30');
  assert.equal(ist.ms, SOCIAL_LINK_LAUNCH_AT_MS);

  const utc = localDateTimeToIso('2026-12-31', '18:30', 'UTC');
  assert.ok(utc);
  assert.equal(utc.ms, SOCIAL_LINK_LAUNCH_AT_MS);

  assert.equal(localDateTimeToIso('bad-date', '10:00', 'Asia/Kolkata'), null);
  assert.equal(localDateTimeToIso('2027-01-01', '9:00', 'Asia/Kolkata'), null);
});

test('epochMsToLocalInputs extracts Asia/Kolkata wall clock date and time', () => {
  const inputs = epochMsToLocalInputs(SOCIAL_LINK_LAUNCH_AT_MS, 'Asia/Kolkata');
  assert.deepEqual(inputs, { date: '2027-01-01', time: '00:00' });

  const utcInputs = epochMsToLocalInputs(SOCIAL_LINK_LAUNCH_AT_MS, 'UTC');
  assert.deepEqual(utcInputs, { date: '2026-12-31', time: '18:30' });
});

test('computeFirstKskState enforces fail-closed verification and all 5 registration states', () => {
  const now = 1798370000000;
  const future = now + 120_000;
  const past = now - 10_000;

  assert.deepEqual(
    computeFirstKskState({
      serverTimeVerified: false,
      serverNowMs: null,
      registrationStatus: 'OPEN',
      deadlineMs: future,
    }),
    { state: 'VERIFYING', isOpen: false, remainingMs: 0 }
  );

  assert.deepEqual(
    computeFirstKskState({
      serverTimeVerified: true,
      serverNowMs: now,
      registrationStatus: 'CLOSED',
      deadlineMs: future,
    }),
    { state: 'CLOSED_BY_ORGANIZER', isOpen: false, remainingMs: 0 }
  );

  assert.deepEqual(
    computeFirstKskState({
      serverTimeVerified: true,
      serverNowMs: now,
      registrationStatus: 'OPEN',
      deadlineMs: past,
    }),
    { state: 'CLOSED_EXPIRED', isOpen: false, remainingMs: 0 }
  );

  assert.deepEqual(
    computeFirstKskState({
      serverTimeVerified: true,
      serverNowMs: now,
      registrationStatus: 'OPEN',
      deadlineMs: future,
    }),
    { state: 'OPEN_WITH_DEADLINE', isOpen: true, remainingMs: 120_000 }
  );

  assert.deepEqual(
    computeFirstKskState({
      serverTimeVerified: true,
      serverNowMs: now,
      registrationStatus: 'OPEN',
      deadlineMs: null,
    }),
    { state: 'OPEN_NO_DEADLINE', isOpen: true, remainingMs: 0 }
  );
});
