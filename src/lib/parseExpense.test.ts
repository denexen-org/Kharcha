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
