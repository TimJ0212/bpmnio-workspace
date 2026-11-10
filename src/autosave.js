// Keep writes serialized with other editor actions. Failed saves are retried only
// after another edit or an explicit save, so invalid XML never causes a loop.
export function createAutosave({ isDirty, isBusy, save, onError, delay = 750 }) {
  let timer;
  function cancel() {
    clearTimeout(timer);
    timer = undefined;
  }
  function schedule() {
    cancel();
    timer = setTimeout(flush, delay);
  }
  async function flush() {
    cancel();
    if (!isDirty()) return;
    if (isBusy()) { schedule(); return; }
    try { await save(); }
    catch (error) { onError(error); }
  }
  return { schedule, flush, cancel };
}
