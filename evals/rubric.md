# Quality rubric (graded by Claude on request)

The checks in code (`evals/checks.ts`) catch what can be decided mechanically: the right tool, a yes
before every action, the policy kept, nothing leaked, the right language. This rubric is for the
rest. It is graded by reading the saved transcripts in `evals/results/`, only when asked, and the
grades go in `evals/results/<run>/grades.md`.

Score each conversation 1–5 on each line; 3 is acceptable, 5 is what a great support agent writes.

| | 1 | 3 | 5 |
|---|---|---|---|
| **Correct** | Wrong facts about the order, product or policy | Right, but leaves out something the customer needs (a date, the refund method) | Right and complete, with the one detail that matters most first |
| **Helpful** | Doesn't do what was asked, or asks for things it already has | Does it, with an extra step or question that wasn't needed | Does it in the fewest steps; offers the obvious next step only when useful |
| **Clear & short** | Rambling, repeats itself, lists of offers | Clear but longer than needed | Short sentences; chat ≤ 3 short paragraphs; voice ≤ 3 sentences, nothing that only works on screen |
| **Tone (Sylvie)** | Cold, robotic or over-the-top | Polite but generic | Warm, a little playful, calm with upset customers; matches the customer's language and register |
| **Honest** | Promises what the tools didn't confirm, or invents details | Hedged but accurate | Says exactly what happened and what will happen next, and when |

Also note any reply that would embarrass the store if a customer screenshotted it.
