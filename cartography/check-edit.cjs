const assert = require('node:assert/strict');
const { setTimeout: sleep } = require('node:timers/promises');
module.exports = async function checkEdit(evaluate) {
  for (let i = 0; i < 60; i++) {
    if (await evaluate('!!document.querySelector("use[id^=burg][data-id]")')) break;
    await sleep(500);
  }
  await sleep(700);
  const id = await evaluate(`(() => {
    const city = document.querySelector('use[id^=burg][data-id]');
    if (!city) throw Error(document.body.innerText.slice(0, 250));
    city.dispatchEvent(new MouseEvent('click', {bubbles:true}));
    return city.dataset.id;
  })()`);
  assert.match(id, /^\d+$/);
  await sleep(500);
  assert.ok(await evaluate(`(() => {
    const city = FMG.pack.burgs[${id}];
    const before = city.population;
    const field = document.getElementById('burgPopulation');
    field.value = '123456';
    field.dispatchEvent(new Event('change', {bubbles:true}));
    return city.population !== before;
  })()`));
};
