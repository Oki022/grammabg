// Waits until the live site shows the given commit, so that the tests do not run against the previous version.
const [commit, site = 'https://grammabg.com'] = process.argv.slice(2);
const LIMIT = 10 * 60_000;
const started = Date.now();
let seen;
while (Date.now() - started < LIMIT) {
  const answer = await fetch(`${site}/version.txt?${Date.now()}`).catch(() => null);
  seen = answer?.ok ? (await answer.text()).trim() : `status ${answer?.status ?? 'none'}`;
  if (seen === commit) {
    console.log(`The site shows ${commit}.`);
    process.exit(0);
  }
  if (seen === 'local') {
    console.warn('The site does not say which commit it shows. The tests run without waiting.');
    process.exit(0);
  }
  await new Promise((resolve) => setTimeout(resolve, 10_000));
}
console.error(`The site still shows ${seen} instead of ${commit}. Did the Vercel build fail?`);
process.exit(1);
