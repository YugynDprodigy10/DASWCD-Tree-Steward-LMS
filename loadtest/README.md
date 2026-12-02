# Load test

The test plan's performance check: **40 students submit the same quiz at the same moment**, and responses must stay under half a second.

`quiz-submit.js` is a [k6](https://k6.io) script. Each of 40 virtual students opens the quiz, then submits answers once, all at the same time. It passes when:

- 95% of quiz loads and 95% of submissions answer in under 500 ms
- no request fails, and every submission is scored for all 10 questions
- the database ends up with exactly one attempt per student (quizzes can only be taken once)

`server.mjs` sets it up: it starts the real API, creates 40 students, an instructor and an admin, builds a module with a published 10-question quiz, and writes the students' sign-in tokens to `.scenario.json` for k6. It only runs against a throwaway database whose name contains `loadtest`, which it empties first.

## Run it

With Docker (also runs in CI):

```sh
./loadtest.sh
```

On your machine, with [k6 installed](https://grafana.com/docs/k6/latest/set-up/install-k6/) and a local Postgres:

```sh
createdb -h localhost -p 5434 -U appuser loadtest     # once
cd loadtest
DB_HOST=localhost DB_PORT=5434 POSTGRES_USER=appuser POSTGRES_PASSWORD=apppassword POSTGRES_DB=loadtest ./run.sh
```

Try more students with `LOADTEST_STUDENTS=200`.

## Results

On a development machine (Dec 2, 2026):

| Students at once | Quiz loads, 95th percentile | Submissions, 95th percentile | Failed requests |
| --- | --- | --- | --- |
| 40 (the test plan) | 95 ms | 134 ms | 0 |
| 200 | 482 ms | 435 ms | 0 |

These measure the API and database code on one machine. The deployed site runs on Netlify Functions and Netlify Database, which add network time and occasional cold starts, so its numbers will be different. Don't run this against the live site: it creates accounts and needs test sign-in, which is off in production.
