import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PARSER_SELF_TEST_CASES,
  parseExpense,
  runParserSelfTest,
} from './parseExpense';

test('all built-in parser self-test cases pass', () => {
  assert.ok(PARSER_SELF_TEST_CASES.length >= 15);
  const results = runParserSelfTest();
  for (const result of results) {
    assert.equal(
      result.passed,
      true,
      `Self-test "${result.testCase.id}" failed for input "${result.testCase.input}": actual=${JSON.stringify(result.actual)}`
    );
  }
});

test('never crashes on extreme inputs (very long text, symbols, non-string)', () => {
  const veryLong = `${'x'.repeat(10000)} 50`;
  const longResult = parseExpense(veryLong);
  assert.equal(longResult.ok, false);
  if (!longResult.ok) {
    assert.equal(longResult.reason, 'item-too-long');
  }

  const emojiOnly = parseExpense('🍕🍔🍟');
  assert.equal(emojiOnly.ok, false);

  const exactLakh = parseExpense('fees 100000');
  assert.equal(exactLakh.ok, true);
  if (exactLakh.ok) {
    assert.equal(exactLakh.needsConfirmation, false);
  }

  const overLakh = parseExpense('fees 100000.01');
  assert.equal(overLakh.ok, true);
  if (overLakh.ok) {
    assert.equal(overLakh.needsConfirmation, true);
  }

  const nullish = parseExpense(undefined);
  assert.equal(nullish.ok, false);
});

test('forgiving parser handles currency variants, leading amounts, and preserves subtraction and hyphenated items', () => {
  const samosa = parseExpense('2 samosa 30');
  assert.equal(samosa.ok, true);
  if (samosa.ok) {
    assert.equal(samosa.item, '2 samosa');
    assert.equal(samosa.amountPaise, 3000);
  }

  const subtraction = parseExpense('milk 50 - 10');
  assert.equal(subtraction.ok, true);
  if (subtraction.ok) {
    assert.equal(subtraction.item, 'Milk');
    assert.equal(subtraction.amountPaise, 4000);
  }

  const hyphenated = parseExpense('auto-rickshaw 30');
  assert.equal(hyphenated.ok, true);
  if (hyphenated.ok) {
    assert.equal(hyphenated.item, 'Auto-rickshaw');
    assert.equal(hyphenated.amountPaise, 3000);
    assert.equal(hyphenated.category, 'Transport');
  }

  for (const variant of ['tea rs15', 'tea 15 rs', '15rs tea', 'rs. 15 tea']) {
    const parsed = parseExpense(variant);
    assert.equal(parsed.ok, true, `Expected "${variant}" to parse`);
    if (parsed.ok) {
      assert.equal(parsed.item, 'Tea');
      assert.equal(parsed.amountPaise, 1500);
      assert.equal(parsed.category, 'Snacks & Drinks');
    }
  }

  const noAmount = parseExpense('tea');
  assert.equal(noAmount.ok, false);
  if (!noAmount.ok) {
    assert.equal(noAmount.reason, 'no-amount');
  }

  const negative = parseExpense('tea -5');
  assert.equal(negative.ok, false);
  if (!negative.ok) {
    assert.equal(negative.reason, 'non-positive');
  }
});

