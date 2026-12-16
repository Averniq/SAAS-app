import assert from 'node:assert/strict';

// Runs on a synthetic QR menu in test-startup-shell-browser.mjs using trusted key events.
export async function verifyCustomerDialogKeyboard({ send, evaluate, waitFor }, width) {
  async function key(name, code, modifiers = 0) {
    const event = { key: name, code: name, windowsVirtualKeyCode: code, modifiers };
    if (name === 'Enter') await send('Input.dispatchKeyEvent', { type: 'keyDown', ...event, text: '\r' });
    else await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...event });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
  }
  const focus = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);
  const focused = selector => evaluate(`document.activeElement.matches(${JSON.stringify(selector)})`);
  const inside = id => evaluate(`document.getElementById(${JSON.stringify(id)}).contains(document.activeElement)`);

  const add = '[data-add="test-menu-item"]';
  await waitFor(`document.querySelector('${add}')`, 'synthetic item available');
  assert.equal(await evaluate('document.getElementById("submitOrder").disabled'), true, 'An empty cart cannot enter review');
  await focus(add);
  assert.equal(await focused(add), true, 'Menu option trigger accepts keyboard focus');
  await key('Enter', 13);
  assert.equal(await evaluate('document.getElementById("optionModal").getClientRects().length > 0'), true, 'Enter opens the option dialog');
  assert.equal(await inside('optionModal'), true, 'Opening item options moves keyboard focus into the dialog');
  // Attempt to focus the background programmatically as well as using the keyboard.
  await focus(add);
  assert.equal(await inside('optionModal'), true, 'Background menu remains inert');
  await key('Escape', 27);
  await waitFor('document.getElementById("optionModal").getClientRects().length === 0', 'Escape cancels item options');
  assert.equal(await focused(add), true, 'Closing options returns to the chosen item');
  assert.equal(await evaluate('document.getElementById("submitOrder").disabled'), true, 'Escape did not add an item');

  await key('Enter', 13);
  await focus('#optionGroups input:checked');
  await key('ArrowRight', 39);
  await key('Tab', 9);
  assert.equal(await focused('#confirmOptions'), true, 'Tab from the option group reaches Add to Cart');
  await key('Enter', 13);
  assert.equal(await focused(add), true, 'Adding the configured item restores menu focus');
  assert.equal(await evaluate('document.getElementById("submitOrder").disabled'), false);
  await focus('#submitOrder');
  await key('Enter', 13);
  assert.equal(await inside('reviewOrderModal'), true, 'Opening review moves focus into the dialog');
  assert.equal(await focused('#confirmReviewOrder'), false, 'Initial review focus does not select the irreversible action');
  assert.match(await evaluate('document.getElementById("reviewOrderItems").innerText'), /Large/);
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true, 'The dialog fits the viewport');
  assert.equal(await evaluate(`(() => {
    const panel = document.querySelector('#reviewOrderModal .option-modal').getBoundingClientRect();
    return panel.width > 0 && panel.left >= 0 && panel.right <= innerWidth && panel.top >= 0 && panel.bottom <= innerHeight;
  })()`), true, 'Review and its actions remain on screen');
  await focus('#submitOrder');
  assert.equal(await inside('reviewOrderModal'), true, 'Background review trigger remains inert');
  await focus('#cancelReviewOrder');
  await key('Tab', 9, 8); // Shift+Tab
  assert.equal(await focused('#confirmReviewOrder'), true);
  await key('Tab', 9);
  assert.equal(await focused('#cancelReviewOrder'), true);
  await key('Enter', 13);
  await waitFor('document.getElementById("reviewOrderModal").getClientRects().length === 0', 'Back to cart closes review');
  assert.equal(await focused('#submitOrder'), true, 'Back to cart restores the cart trigger');
  await key('Enter', 13);
  await key('Escape', 27);
  await waitFor('document.getElementById("reviewOrderModal").getClientRects().length === 0', 'Escape closes review');
  assert.equal(await focused('#submitOrder'), true, 'Escape restores cart focus');
  await key('Enter', 13);
  for (const type of ['mousePressed', 'mouseReleased']) {
    await send('Input.dispatchMouseEvent', { type, x: 2, y: 2, button: 'left', clickCount: 1 });
  }
  await waitFor('document.getElementById("reviewOrderModal").getClientRects().length === 0', 'Pointer on backdrop dismisses review');
  console.log('PASS customer option and review dialog keyboard lifecycle at '+width+'px');
}
