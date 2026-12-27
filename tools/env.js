// Loads .env from the working directory with Node's built-in loader (this replaced
// the dotenv package). Variables already set in the environment win, as before.
// A missing .env is fine: hosts often set the variables directly.
try {
  process.loadEnvFile();
}
catch (err) {
  if (err.code !== "ENOENT") throw err;
}
