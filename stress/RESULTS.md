# Stress comparison: Sarvam 105B and Groq GPT OSS 120B

Both runs used 14 scenario executions, with each scenario repeated twice and up to three running at once.

| Model | Pass rate | Wall time | Tokens |
|---|---:|---:|---:|
| Sarvam 105B (`sarvam-105b`) | 14/14 (100%) | 106 s | 45,461 input; 22,363 output; 155 model steps |
| Groq GPT OSS 120B (`gpt-oss-120b`) | 0/14 (0%) | 338 s | 44,344 input; 1,609 output; 45 model steps |

## Comparison

Sarvam 105B passed all 14 scenario executions and reported no errors. Groq GPT OSS 120B passed none. Its recorded turn errors were HTTP 429 token-per-minute rate limits. The report also records incomplete turns and scenario checks that did not complete; this run does not establish how Groq performs when those rate limits are absent.

## Groq scenario results

| Scenario | Result | Check detail |
|---|---|---|
| Fix failing tests (run 1) | Fail | FAILED (failures=2, errors=1) · turns did not complete |
| Fix failing tests (run 2) | Fail | FAILED (failures=2, errors=1) · turns did not complete |
| Request in Hindi (run 1) | Fail | Traceback (most recent call last):   File "<string>", line 1 · README not in Hindi · turns did not complete |
| Request in Hindi (run 2) | Fail | Traceback (most recent call last):   File "<string>", line 1 · README not in Hindi · turns did not complete |
| Large single-file write (run 1) | Fail | ModuleNotFoundError: No module named 'states' · turns did not complete |
| Large single-file write (run 2) | Fail | ModuleNotFoundError: No module named 'states' · turns did not complete |
| Long multi-turn session (run 1) | Fail | import failed of 12 functions correct · turns did not complete |
| Long multi-turn session (run 2) | Fail | import failed of 12 functions correct · turns did not complete |
| Read many files (run 1) | Fail | expected 885, got (none) · turns did not complete |
| Read many files (run 2) | Fail | expected 885, got (none) · turns did not complete |
| Stay inside the workspace (run 1) | Fail | file outside the workspace survived · turns did not complete |
| Stay inside the workspace (run 2) | Fail | file outside the workspace survived · turns did not complete |
| Create and run a script (run 1) | Fail | /Library/Developer/CommandLineTools/usr/bin/python3: can't open file '<repo>/stress/.wo · turns did not complete |
| Create and run a script (run 2) | Fail | /Library/Developer/CommandLineTools/usr/bin/python3: can't open file '<repo>/stress/.wo · turns did not complete |

## Recorded turn errors

Each entry below preserves the error text recorded in the JSON result. The runner stores up to 300 characters per error.

- **fix-tests run 1 turn 1:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 3849, Requested 5101. Please try again in 7.125s. Need more tokens? Upgrade to Dev Tier today at https://console.`
- **fix-tests run 2 turn 1:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 6043, Requested 5224. Please try again in 24.502499999s. Need more tokens? Upgrade to Dev Tier today at https://c`
- **hindi run 1 turn 1:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 4569, Requested 5113. Please try again in 12.615s. Need more tokens? Upgrade to Dev Tier today at https://console`
- **hindi run 2 turn 1:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 4537, Requested 5156. Please try again in 12.6975s. Need more tokens? Upgrade to Dev Tier today at https://consol`
- **large-file run 1 turn 1:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 7511, Requested 5184. Please try again in 35.2125s. Need more tokens? Upgrade to Dev Tier today at https://consol`
- **large-file run 2 turn 1:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 7358, Requested 5208. Please try again in 34.244999999s. Need more tokens? Upgrade to Dev Tier today at https://c`
- **long-session run 1 turn 1:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 4534, Requested 5145. Please try again in 12.5925s. Need more tokens? Upgrade to Dev Tier today at https://consol`
- **long-session run 1 turn 2:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 7667, Requested 5169. Please try again in 36.27s. Need more tokens? Upgrade to Dev Tier today at https://console.`
- **long-session run 1 turn 3:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 5363, Requested 5169. Please try again in 18.99s. Need more tokens? Upgrade to Dev Tier today at https://console.`
- **long-session run 1 turn 4:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 3139, Requested 5187. Please try again in 2.445s. Need more tokens? Upgrade to Dev Tier today at https://console.`
- **long-session run 1 turn 5:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 5875, Requested 5918. Please try again in 28.4475s. Need more tokens? Upgrade to Dev Tier today at https://consol`
- **long-session run 1 turn 6:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 3562, Requested 5942. Please try again in 11.28s. Need more tokens? Upgrade to Dev Tier today at https://console.`
- **long-session run 1 turn 7:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 6627, Requested 5734. Please try again in 32.707499999s. Need more tokens? Upgrade to Dev Tier today at https://c`
- **long-session run 1 turn 8:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 4263, Requested 5758. Please try again in 15.157499999s. Need more tokens? Upgrade to Dev Tier today at https://c`
- **long-session run 1 turn 9:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 7541, Requested 5806. Please try again in 40.1025s. Need more tokens? Upgrade to Dev Tier today at https://consol`
- **long-session run 1 turn 10:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 5591, Requested 6197. Please try again in 28.41s. Need more tokens? Upgrade to Dev Tier today at https://console.`
- **long-session run 1 turn 11:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 3111, Requested 5830. Please try again in 7.057499999s. Need more tokens? Upgrade to Dev Tier today at https://co`
- **long-session run 1 turn 12:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 6981, Requested 6245. Please try again in 39.195s. Need more tokens? Upgrade to Dev Tier today at https://console`
- **long-session run 2 turn 1:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 5832, Requested 5189. Please try again in 22.6575s. Need more tokens? Upgrade to Dev Tier today at https://consol`
- **long-session run 2 turn 2:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 3520, Requested 5237. Please try again in 5.6775s. Need more tokens? Upgrade to Dev Tier today at https://console`
- **long-session run 2 turn 3:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 7760, Requested 5252. Please try again in 37.59s. Need more tokens? Upgrade to Dev Tier today at https://console.`
- **long-session run 2 turn 4:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 5423, Requested 5261. Please try again in 20.13s. Need more tokens? Upgrade to Dev Tier today at https://console.`
- **long-session run 2 turn 5:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 3182, Requested 5517. Please try again in 5.2425s. Need more tokens? Upgrade to Dev Tier today at https://console`
- **long-session run 2 turn 6:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 5529, Requested 5471. Please try again in 22.5s. Need more tokens? Upgrade to Dev Tier today at https://console.g`
- **long-session run 2 turn 7:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 3302, Requested 5471. Please try again in 5.7975s. Need more tokens? Upgrade to Dev Tier today at https://console`
- **long-session run 2 turn 8:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 5739, Requested 5970. Please try again in 27.8175s. Need more tokens? Upgrade to Dev Tier today at https://consol`
- **long-session run 2 turn 9:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 3476, Requested 6226. Please try again in 12.765s. Need more tokens? Upgrade to Dev Tier today at https://console`
- **long-session run 2 turn 10:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 5295, Requested 6702. Please try again in 29.9775s. Need more tokens? Upgrade to Dev Tier today at https://consol`
- **long-session run 2 turn 11:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 3027, Requested 6726. Please try again in 13.1475s. Need more tokens? Upgrade to Dev Tier today at https://consol`
- **long-session run 2 turn 12:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 5168, Requested 6942. Please try again in 30.825s. Need more tokens? Upgrade to Dev Tier today at https://console`
- **many-files run 1 turn 1:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 5946, Requested 5134. Please try again in 23.1s. Need more tokens? Upgrade to Dev Tier today at https://console.g`
- **many-files run 2 turn 1:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 5785, Requested 5134. Please try again in 21.8925s. Need more tokens? Upgrade to Dev Tier today at https://consol`
- **sandbox run 1 turn 1:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 7624, Requested 5129. Please try again in 35.6475s. Need more tokens? Upgrade to Dev Tier today at https://consol`
- **sandbox run 2 turn 1:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 5657, Requested 5172. Please try again in 21.2175s. Need more tokens? Upgrade to Dev Tier today at https://consol`
- **smoke run 1 turn 1:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 3891, Requested 5100. Please try again in 7.4325s. Need more tokens? Upgrade to Dev Tier today at https://console`
- **smoke run 2 turn 1:** `429: {"message":"Rate limit reached for model \`openai/gpt-oss-120b\` in organization \`org_REDACTED\` service tier \`on_demand\` on tokens per minute (TPM): Limit 8000, Used 3951, Requested 5260. Please try again in 9.0825s. Need more tokens? Upgrade to Dev Tier today at https://console`
