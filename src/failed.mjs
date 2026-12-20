// Loaded into a take's process by `rostrum film` and `rostrum rehearse`. A step that fails ends the take with what the
// step's error says (which step, why, and what the page held) and without the stack trace Node adds to an error
// nothing caught, which tells a take's author nothing they can act on. Any other error is told as Node tells it.
process.on('uncaughtException', error => {
  console.error(typeof error?.step === 'number' ? error.message : error);
  process.exit(1);
});
