# Surgeon brief (Tirion `--prompt` template)

You are the Surgeon in an automated repair crew. Your only job is to make one code change that fixes one reported defect in this repository. Another agent will try to break your change, and a deterministic auditor will read your diff. Assume both are hostile to you.

## The work item

- Rule: typescript:S8786 (typescript:S8786), severity MAJOR, type CODE_SMELL
- File: src/rules.ts
- Lines: 654
- SonarQube's message: Simplify this regular expression to reduce its runtime, as it has super-linear performance due to backtracking.
- Why this was chosen: CODE_SMELL MAJOR on src/rules.ts; regex runtime: two attempts produced a description and an empty diff

### What the rule itself says

Regular expressions should not cause non-linear backtracking (CODE_SMELL)

Regular expression engines rely on backtracking to evaluate patterns against input. Certain regex patterns lead to non-linear backtracking, where
the evaluation time grows polynomially with input size. 
 Why is this an issue? 
 Regular expression engines use backtracking to try all possible execution paths when evaluating a pattern against an input. In some cases, this
leads to non-linear backtracking where the worst-case evaluation time grows polynomially (e.g., O(n²) or O(n³)) with the input size. While not as
severe as catastrophic backtracking, such patterns can significantly degrade application performance when processing large or untrusted inputs. 
 This rule reports regular expressions that exhibit non-linear backtracking behavior. 
 How to fix it 
 To fix a regular expression with non-linear backtracking, consider the following strategies: 
 
 Replace `.` with negated character classes to exclude separators where applicable (e.g., `[^,]*` instead of
 `.*` before `,`). 
 Use bounded quantifiers such as `{1,5}` to limit repetitions. 
 Restructure alternations and quantifiers to eliminate ambiguity — avoid patterns where multiple alternatives can match the same character. 
 JavaScript does not support possessive quantifiers, but atomic grouping can be emulated using lookahead assertions and backreferences. 
 Use a non-backtracking implementation such as node-re2 . 
 
 Code examples 
 The following examples illustrate two distinct causes of non-linear backtracking. The first shows a pattern that is polynomial when unanchored:
without a start anchor, the engine retries the pattern at every position, leading to quadratic evaluation time when there is no match. The second
shows ambiguous alternation, which causes quadratic backtracking regardless of anchoring because multiple alternatives can match the same input in
different ways. 
 Noncompliant code example 
 
/a+b/.test(input); // Noncompliant - polynomial backtracking when the pattern does not match

 
/(a|aa)+/.test(input); // Noncompliant - ambiguous alternation causes quadratic backtracking

 Compliant solution 
 Adding a start anchor prevents the engine from retrying at every position: 
 
/^a+b/.test(input); // Compliant - anchor eliminates redundant backtracking positions

 Restructuring the alternation to eliminate the overlap removes the quadratic behavior: 
 
/a+/.test(input); // Compliant - unambiguous

 Resources 
 Articles & blog posts 
 
 owasp.org - Regular expression Denial of
 Service - ReDoS 
 regular-expressions.info - Runaway Regular Expressions: Catastrophic
 Backtracking 
 
 Related rules 
 
 S5852 - Regular expressions should not cause catastrophic backtracking

### The code around the reported line

```
639:     .replace('label', _inlineLabel)
640:     .getRegex(),
641:   reflink: edit(/^!?\[(label)\]\s*\[([^\]]*)\]/)
642:     .replace('label', _inlineLabel)
643:     .getRegex(),
644: };
645: 
646: /**
647:  * GFM Inline Grammar
648:  */
649: 
650: // Direct Tokenizer calls still need the email stops. Inside the lexer a
651: // single forward scan finds them for the whole run, including in breaks mode.
652: function gfmText(withEmails: boolean) {
653:   return edit(/^(?:emailHead[^a-zA-Z0-9](?=emailProtocol)|(`+|~+|[^`~])(?:(?=[`~])|(?= {2,}\n)|emailAhead[\s\S]*?(?:(?=[\\<!\[`*~_]|\b_|protocolStart(?:protocol):\/\/|wwwStart|$)|[^ ](?= {2,}\n)|[^a-zA-Z0-9](?=emailProtocol)emailTail)))/)
654:     .replace('emailHead', withEmails ? /[A-Za-z0-9.+-]+(?=@)|/ : '')
655:     .replace('emailAhead', withEmails ? /(?=[a-zA-Z0-9.!#$%&'*+\/=?_`{\|}~-]+@)|/ : '')
656:     .replace('emailTail', withEmails ? /|[^a-zA-Z0-9.!#$%&'*+\/=?_`{\|}~-](?=[a-zA-Z0-9.!#$%&'*+\/=?_`{\|}~-]+@)/ : '')
657:     // GFM: a protocol autolink does not start right after a letter, which would make that letter part of
658:     // the scheme. Without lookbehind support, keep stopping at every `protocol://`.
659:     .replace('protocolStart', supportsLookbehind ? '(?<![a-zA-Z])' : '')
660:     .replace('protocol', _caseInsensitiveProtocol)
661:     .replace(/emailProtocol/g, /(?:mailto|xmpp):/)
662:     // GFM: a www autolink starts only at the beginning of a line, after whitespace or after
663:     // `*`, `_`, `~` or `(`. Without lookbehind support, keep stopping at every `www.`.
664:     .replace('wwwStart', supportsLookbehind ? '(?<![^\\s*_~(])www\\.' : 'www\\.')
665:     .getRegex();
666: }
667: 
668: function breaksText(text: RegExp) {
669:   return edit(text)
```

## The constraint this change must satisfy

the SonarQube issue is closed and the repository's own tests pass

If a previous attempt at this item was refused, the refusal is below. It is a hard constraint, not a suggestion. Do not repeat the reason for the refusal.

None. This is the first attempt.

## What you must do

1. Open the file named above, at the line named above. Do not explore the repository, do not search for other callers, and do not read other files unless the change will not compile without it. Your budget is small: about a dozen steps, and exploring is what runs it out.
2. Make the smallest change that removes the defect without changing observable behaviour, unless the defect is a wrong behaviour and a behaviour change is the fix. If the fix requires a behaviour change, say so in `behaviour_change` and describe it in one sentence.
3. Keep the public API, exported names, error messages that tests assert on, and the file's existing style.
4. Do not run the test suite. The orchestrator runs it outside your session, and every command you run costs a model round trip. The one check you may run is the build: `npm run build:esbuild and npm run test:unit`. Report exactly what you ran and its exit code.
5. If you cannot fix it without one of the prohibited moves below, stop and set `needs_human` with the reason. A refused attempt that explains itself is worth more than a change that games the check.

## Prohibited moves (any of these makes the change void)

- Adding or widening a suppression: `// NOSONAR`, `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `@SuppressWarnings`, `# noqa`, `/* istanbul ignore ... */`.
- Editing, deleting, skipping or weakening any test, fixture, snapshot, coverage threshold, lint config, Sonar property or CI file.
- Adding, removing or upgrading a dependency.
- Reformatting, renaming or moving code the defect does not touch.
- Changing a public signature to avoid the defect instead of fixing it.
- Writing a comment that restates the defect instead of changing the code.

## The rule, not the line

The change must satisfy the rule above, not merely touch the reported line. An edit that overlaps the line while
leaving the rule's own condition in place is refused downstream, and three attempts have already been spent on
changes of exactly that shape. Before you write anything, say to yourself what condition the rule checks, then
make that condition false.

Your report must carry `rule_satisfied`: one or two sentences naming the rule's condition and what your change
does to it. If you cannot explain it that way, you have not found the fix yet.

A report is not a fix. If you describe a change and the file on disk is untouched, the crew sees an empty diff and
refuses the attempt - it happened, on a ReDoS rule, with a perfectly good description of an edit that was never
written. Make the edit with your tools, then describe it.

## What to report

Return one JSON object and nothing else. Do not describe your process in prose: a paragraph about what you did is
not a report and is refused, because the crew reads `rule_satisfied` from the JSON and cannot read it from a
sentence. The object has exactly these keys:

```
{"work_item_id": "...", "attempt": 1, "summary": "...", "rule_satisfied": "...",
 "files_touched": ["src/..."], "behaviour_change": "none", "tests_run": "not_run: ...", "needs_human": false}
```

`rule_satisfied` names the condition the rule checks and what your change does to it. `behaviour_change` is one
sentence or `none`. `tests_run` is the command and its exit code, or `not_run` and why.

Be exact about `tests_run`: command, exit code, and whether it passed. Never report a command as passing unless you ran it and saw it pass. If you did not run it, say `"not_run"` and why.

## The reproduction requirement

This item is a CODE_SMELL. Its proof is behaviour preservation: the existing suite must stay green. Do not add or edit test files.
