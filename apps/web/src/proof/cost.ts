const rounded = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 });

export function calculator(doc: Document) {
  const form = doc.querySelector<HTMLElement>('#cost-form')!;
  const minutes = doc.querySelector<HTMLInputElement>('#minutes')!;
  const rate = doc.querySelector<HTMLInputElement>('#rate')!;
  const sleeps = doc.querySelector<HTMLInputElement>('#sleeps')!;
  const records = doc.querySelector<HTMLInputElement>('#records')!;
  const output = form.querySelector('output')!;

  function estimate() {
    const cost = minutes.valueAsNumber / 60 * rate.valueAsNumber + sleeps.valueAsNumber * Number(form.dataset.sleep);
    if (!minutes.validity.valid || !rate.validity.valid || !sleeps.validity.valid || !Number.isFinite(cost) || cost > Number.MAX_SAFE_INTEGER) {
      return 'Check the awake minutes, hourly rate and sleeps.';
    }
    const shop = 'About ' + rounded.format(cost) + ' cents per shop per day.';
    const count = records.valueAsNumber;
    if (!records.value && !records.validity.badInput) return shop;
    if (!records.validity.valid || !Number.isSafeInteger(count)) return shop + ' Enter a positive whole record count.';
    const time = Number(form.dataset.seconds) * count / 60;
    return shop + ' ' + rounded.format(cost / count) + ' cents per record. Practice takes about ' + rounded.format(time) + ' minutes of machine time.';
  }
  const update = () => { output.textContent = estimate(); };
  form.addEventListener('input', update);
  update();
}
